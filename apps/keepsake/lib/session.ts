// The signed session cookie, server-side only.
// The cookie is "payload.signature": the payload names a verified email's id and
// an expiry; the signature is an HMAC with SESSION_SECRET, so it cannot be forged
// or altered. There is no session table: changing the secret signs everyone out.
import { createHmac, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { SESSION_DAYS } from "./limits";

const SESSION_COOKIE = "keepsake_session";
const SESSION_SECONDS = SESSION_DAYS * 24 * 60 * 60;

export type Session = { emailId: number };

// Null when the secret is missing or too short: callers must then refuse.
function getSecret(): string | null {
  const secret = process.env.SESSION_SECRET;
  return secret && secret.length >= 32 ? secret : null;
}

// A hash that only this server can compute, for values we must match but not keep
// in the clear (sign-in codes, unverified addresses). `purpose` keeps uses separate.
export function keyedHash(purpose: string, value: string): string | null {
  const secret = getSecret();
  if (!secret) return null;
  return createHmac("sha256", secret).update(`${purpose}:${value}`).digest("base64url");
}

// Compare two strings without leaking, through timing, how much of them matched.
export function sameText(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

function encodeSession(emailId: number): string | null {
  const payload = Buffer.from(
    JSON.stringify({ id: emailId, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS }),
  ).toString("base64url");
  const signature = keyedHash("session", payload);
  return signature ? `${payload}.${signature}` : null;
}

function decodeSession(value: string | undefined): Session | null {
  if (!value) return null;
  const [payload, signature, ...extra] = value.split(".");
  if (!payload || !signature || extra.length > 0) return null;

  const expected = keyedHash("session", payload);
  if (!expected || !sameText(signature, expected)) return null;

  try {
    const data: unknown = JSON.parse(Buffer.from(payload, "base64url").toString());
    if (typeof data !== "object" || data === null) return null;
    const { id, exp } = data as Record<string, unknown>;
    if (typeof id !== "number" || !Number.isInteger(id) || typeof exp !== "number") return null;
    if (exp <= Date.now() / 1000) return null;
    return { emailId: id };
  } catch {
    return null;
  }
}

// The current visitor's session, or null if they are not signed in.
export async function getSession(): Promise<Session | null> {
  return decodeSession((await cookies()).get(SESSION_COOKIE)?.value);
}

// Sign the visitor in. Returns false if the server has no usable secret.
export async function startSession(emailId: number): Promise<boolean> {
  const value = encodeSession(emailId);
  if (!value) return false;
  (await cookies()).set(SESSION_COOKIE, value, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: SESSION_SECONDS,
  });
  return true;
}

export async function endSession(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
}
