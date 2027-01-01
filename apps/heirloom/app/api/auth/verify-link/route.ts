// Email gate, by link: check the token from the emailed link and sign the visitor in.
// Sign-in happens here, on POST, and nowhere on GET: mail scanners open links, and must not
// be able to use one up or sign anyone in. This file has no GET handler.
// 1. Refuse a request that does not come from one of our own pages.
// 2. Read the email address and the token.
// 3. Check the allow-list again, so a link sent before an address was removed cannot be used.
// 4. Verify the token (expiry and single use are enforced there).
// 5. On success, set the signed, httpOnly session cookie.
import { isAllowedEmail, NOT_ALLOWED_MESSAGE } from "../../../../lib/allowed-emails";
import { fromThisSite, NOT_FROM_THIS_SITE_MESSAGE } from "../../../../lib/app-url";
import { normaliseEmail, verifyLink } from "../../../../lib/email-codes";
import { fail, readJsonObject } from "../../../../lib/respond";
import { startSession } from "../../../../lib/session";

export const runtime = "nodejs";

const USED_MESSAGE = "That link has been used or has run out. Ask for a new one.";

export async function POST(request: Request) {
  if (!fromThisSite(request)) return fail(403, NOT_FROM_THIS_SITE_MESSAGE);

  const body = await readJsonObject(request);
  const email = normaliseEmail(body?.email);
  const token = typeof body?.token === "string" ? body.token : "";
  if (!email || !token) return fail(400, USED_MESSAGE);
  if (!isAllowedEmail(email)) return fail(403, NOT_ALLOWED_MESSAGE);

  const result = await verifyLink(email, token);
  if (!result.ok) {
    if (result.reason === "wrong") return fail(400, USED_MESSAGE);
    return fail(503, "Sign-in is unavailable right now. Please try again later.");
  }

  if (!(await startSession(result.emailId))) {
    return fail(503, "Sign-in is unavailable right now. Please try again later.");
  }
  return Response.json({ email });
}
