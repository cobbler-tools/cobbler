// Email gate, step one: ask for a sign-in code.
// 1. Read and normalise the email address.
// 2. Refuse addresses that are not on the private-test allow-list, before any database or email work.
// 3. Rate-limit per address, per network and in total, then email a fresh code.
// 4. Answer the same way for every allowed address, so the route reveals nothing about who has signed in before.
import { isAllowedEmail, NOT_ALLOWED_MESSAGE } from "../../../../lib/allowed-emails";
import { normaliseEmail, requestCode } from "../../../../lib/email-codes";
import { visitorId } from "../../../../lib/free-pages";
import { fail, readJsonObject } from "../../../../lib/respond";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await readJsonObject(request);
  const email = normaliseEmail(body?.email);
  if (!email) return fail(400, "Enter a valid email address.");
  if (!isAllowedEmail(email)) return fail(403, NOT_ALLOWED_MESSAGE);

  const result = await requestCode(email, visitorId(request));
  if (!result.ok) {
    if (result.reason === "rate") {
      return fail(429, "Too many codes requested. Please wait a few minutes and try again.");
    }
    if (result.reason === "paused") return fail(429, "Sign-in is paused for today. Please come back tomorrow.");
    if (result.reason === "send") return fail(502, "The code couldn't be sent. Please try again.");
    return fail(503, "Sign-in is unavailable right now. Please try again later.");
  }

  return Response.json({ message: "If that address can receive mail, a code is on its way." });
}
