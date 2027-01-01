// Sign-in codes and links, server-side only: request them by email, then verify one.
// Codes, link tokens and not-yet-verified addresses are stored only as keyed hashes.
// 1. A request makes a 6-digit code and a link token, and stores both in email_codes: the
//    code under the address's hash, the link under "link:" + that hash.
// 2. A new request replaces both, so an older code and link stop working together.
// 3. The link works once. Using it leaves the code alone, so someone signed in inside a
//    mail app's browser can still type the code in their own browser.
// 4. The code works once. Using it ends the link too.
import { randomBytes, randomInt } from "node:crypto";
import { getDb } from "./db";
import { sendCode } from "./email";
import {
  CODE_EMAILS_GLOBAL_PER_DAY,
  CODE_MAX_ATTEMPTS,
  CODE_REQUESTS_PER_EMAIL_PER_HOUR,
  CODE_REQUESTS_PER_EMAIL_PER_MINUTE,
  CODE_REQUESTS_PER_IP_PER_HOUR,
  CODE_TTL_MINUTES,
  LINK_TTL_MINUTES,
} from "./limits";
import { keyedHash, sameText } from "./session";

export type RequestResult = { ok: true } | { ok: false; reason: "rate" | "paused" | "send" | "unavailable" };
export type VerifyResult = { ok: true; emailId: number } | { ok: false; reason: "wrong" | "unavailable" };

// Trimmed and lower-cased, or null if it does not look like an email address.
export function normaliseEmail(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const email = input.trim().toLowerCase();
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return null;
  return email;
}

// The key of an address's link row in email_codes. A keyed hash is base64url, which has
// no ":", so this can never be mistaken for a code row's key.
function linkKeyFor(emailHash: string): string {
  return `link:${emailHash}`;
}

// A link token as we make them: 32 random bytes, in base64url.
const LINK_TOKEN = /^[A-Za-z0-9_-]{43}$/;

// Email a fresh code, unless this address, this network or the whole service
// has asked for too many.
export async function requestCode(email: string, ipHash: string): Promise<RequestResult> {
  const sql = getDb();
  const emailHash = keyedHash("email", email);
  if (!sql || !emailHash) {
    console.error("email-codes: DATABASE_URL or SESSION_SECRET is not set");
    return { ok: false, reason: "unavailable" };
  }
  const emailKey = `email:${emailHash}`;
  const ipKey = `ip:${ipHash}`;

  try {
    // One statement: record this request only if every limit still has room.
    const recorded = await sql`
      with counts as (
        select
          count(*) filter (where key = ${emailKey} and requested_at > now() - interval '1 minute') as email_minute,
          count(*) filter (where key = ${emailKey} and requested_at > now() - interval '1 hour') as email_hour,
          count(*) filter (where key = ${ipKey} and requested_at > now() - interval '1 hour') as ip_hour,
          count(*) filter (where key like 'email:%'
            and requested_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc') as day_total
        from code_requests
        where requested_at > now() - interval '1 day'
      )
      insert into code_requests (key)
      select keys.key from counts, (values (${emailKey}::text), (${ipKey}::text)) as keys(key)
      where counts.email_minute < ${CODE_REQUESTS_PER_EMAIL_PER_MINUTE}
        and counts.email_hour < ${CODE_REQUESTS_PER_EMAIL_PER_HOUR}
        and counts.ip_hour < ${CODE_REQUESTS_PER_IP_PER_HOUR}
        and counts.day_total < ${CODE_EMAILS_GLOBAL_PER_DAY}
      returning key
    `;
    if (recorded.length === 0) {
      const [{ total }] = await sql<{ total: number }[]>`
        select count(*)::int as total from code_requests
        where key like 'email:%'
          and requested_at >= date_trunc('day', now() at time zone 'utc') at time zone 'utc'
      `;
      return { ok: false, reason: total >= CODE_EMAILS_GLOBAL_PER_DAY ? "paused" : "rate" };
    }

    const code = randomInt(0, 1_000_000).toString().padStart(6, "0");
    const codeHash = keyedHash("code", `${email}:${code}`);
    // The link token: 32 random bytes. Its hash includes the address, so it works for no other.
    // It is stored now and goes out in the email from change C of docs/plans/magic-link.md.
    const token = randomBytes(32).toString("base64url");
    const linkHash = keyedHash("link", `${email}:${token}`);
    if (!codeHash || !linkHash) return { ok: false, reason: "unavailable" };

    // A new code and link replace any earlier ones for this address, in one statement.
    await sql`
      insert into email_codes (email_hash, code_hash, expires_at, attempts)
      values
        (${emailHash}, ${codeHash}, now() + ${CODE_TTL_MINUTES} * interval '1 minute', 0),
        (${linkKeyFor(emailHash)}, ${linkHash}, now() + ${LINK_TTL_MINUTES} * interval '1 minute', 0)
      on conflict (email_hash) do update
        set code_hash = excluded.code_hash, expires_at = excluded.expires_at, attempts = 0
    `;

    return (await sendCode(email, code)) ? { ok: true } : { ok: false, reason: "send" };
  } catch {
    console.error("email-codes: could not reach the database to issue a code");
    return { ok: false, reason: "unavailable" };
  }
}

// Check a code. On success the address becomes a verified email and its id is returned.
export async function verifyCode(email: string, code: string): Promise<VerifyResult> {
  const sql = getDb();
  const emailHash = keyedHash("email", email);
  const codeHash = keyedHash("code", `${email}:${code}`);
  if (!sql || !emailHash || !codeHash) {
    console.error("email-codes: DATABASE_URL or SESSION_SECRET is not set");
    return { ok: false, reason: "unavailable" };
  }
  if (!/^\d{6}$/.test(code)) return { ok: false, reason: "wrong" };

  try {
    // Count the attempt first, in one statement, so guesses cannot race past the limit.
    const pending = await sql<{ code_hash: string }[]>`
      update email_codes set attempts = attempts + 1
      where email_hash = ${emailHash} and expires_at > now() and attempts < ${CODE_MAX_ATTEMPTS}
      returning code_hash
    `;
    if (pending.length === 0) {
      // No live code: clear out an expired or used-up one, if any.
      await sql`delete from email_codes where email_hash = ${emailHash}`;
      return { ok: false, reason: "wrong" };
    }
    if (!sameText(pending[0].code_hash, codeHash)) return { ok: false, reason: "wrong" };

    // Use the code up, and end the link with it. Both rows go only while the code row
    // still holds this code: if a new request replaced them a moment ago, nothing is
    // deleted and nobody is signed in. The code row must come back, so a code is used once.
    const linkKey = linkKeyFor(emailHash);
    const used = await sql<{ email_hash: string }[]>`
      delete from email_codes
      where email_hash in (${emailHash}, ${linkKey})
        and (email_hash <> ${emailHash} or code_hash = ${codeHash})
        and exists (select 1 from email_codes where email_hash = ${emailHash} and code_hash = ${codeHash})
      returning email_hash
    `;
    if (!used.some((row) => row.email_hash === emailHash)) return { ok: false, reason: "wrong" };

    return { ok: true, emailId: await keepEmail(sql, email) };
  } catch {
    console.error("email-codes: could not reach the database to verify a code");
    return { ok: false, reason: "unavailable" };
  }
}

// Check a link's token. On success the address becomes a verified email and its id is returned.
export async function verifyLink(email: string, token: string): Promise<VerifyResult> {
  const sql = getDb();
  const emailHash = keyedHash("email", email);
  const linkHash = keyedHash("link", `${email}:${token}`);
  if (!sql || !emailHash || !linkHash) {
    console.error("email-codes: DATABASE_URL or SESSION_SECRET is not set");
    return { ok: false, reason: "unavailable" };
  }
  if (!LINK_TOKEN.test(token)) return { ok: false, reason: "wrong" };

  try {
    // One statement: the link row goes only if it holds this token and has not run out,
    // and only the request that gets the row back signs in. The code row is left alone.
    const used = await sql`
      delete from email_codes
      where email_hash = ${linkKeyFor(emailHash)} and code_hash = ${linkHash} and expires_at > now()
      returning email_hash
    `;
    if (used.length === 0) return { ok: false, reason: "wrong" };

    return { ok: true, emailId: await keepEmail(sql, email) };
  } catch {
    console.error("email-codes: could not reach the database to verify a link");
    return { ok: false, reason: "unavailable" };
  }
}

// Record a verified address (or find it again) and return its id.
async function keepEmail(sql: NonNullable<ReturnType<typeof getDb>>, email: string): Promise<number> {
  const [{ id }] = await sql<{ id: number }[]>`
    insert into emails (email) values (${email})
    on conflict (email) do update set email = excluded.email
    returning id::int as id
  `;
  return id;
}

// The address behind a session, or null if it is gone or the database is unreachable.
export async function findEmail(emailId: number): Promise<string | null> {
  try {
    const sql = getDb();
    if (!sql) return null;
    const rows = await sql<{ email: string }[]>`select email from emails where id = ${emailId}`;
    return rows[0]?.email ?? null;
  } catch {
    return null;
  }
}
