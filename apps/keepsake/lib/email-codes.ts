// Sign-in codes, server-side only: request one by email, then verify it.
// Codes and not-yet-verified addresses are stored only as keyed hashes.
import { randomInt } from "node:crypto";
import { getDb } from "./db";
import { sendCode } from "./email";
import {
  CODE_EMAILS_GLOBAL_PER_DAY,
  CODE_MAX_ATTEMPTS,
  CODE_REQUESTS_PER_EMAIL_PER_HOUR,
  CODE_REQUESTS_PER_EMAIL_PER_MINUTE,
  CODE_REQUESTS_PER_IP_PER_HOUR,
  CODE_TTL_MINUTES,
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
    if (!codeHash) return { ok: false, reason: "unavailable" };

    // A new code replaces any earlier one for this address.
    await sql`
      insert into email_codes (email_hash, code_hash, expires_at, attempts)
      values (${emailHash}, ${codeHash}, now() + ${CODE_TTL_MINUTES} * interval '1 minute', 0)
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

    await sql`delete from email_codes where email_hash = ${emailHash}`;
    const [{ id }] = await sql<{ id: number }[]>`
      insert into emails (email) values (${email})
      on conflict (email) do update set email = excluded.email
      returning id::int as id
    `;
    return { ok: true, emailId: id };
  } catch {
    console.error("email-codes: could not reach the database to verify a code");
    return { ok: false, reason: "unavailable" };
  }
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
