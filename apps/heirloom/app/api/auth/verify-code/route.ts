// Email gate, step two: check the code and sign the visitor in.
// 1. Refuse a request that does not come from one of our own pages.
// 2. Read the email address and the code.
// 3. Check the allow-list again, so a code sent before an address was removed cannot be used.
// 4. Verify the code (expiry and attempt limits are enforced there).
// 5. On success, set the signed, httpOnly session cookie.
import { isAllowedEmail, NOT_ALLOWED_MESSAGE } from "../../../../lib/allowed-emails";
import { fromThisSite, NOT_FROM_THIS_SITE_MESSAGE } from "../../../../lib/app-url";
import { normaliseEmail, verifyCode } from "../../../../lib/email-codes";
import { fail, readJsonObject } from "../../../../lib/respond";
import { startSession } from "../../../../lib/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  // Only our own pages may sign a visitor in: another site must not be able to post a
  // code for an account of its choosing.
  if (!fromThisSite(request)) return fail(403, NOT_FROM_THIS_SITE_MESSAGE);

  const body = await readJsonObject(request);
  const email = normaliseEmail(body?.email);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!email || !code) return fail(400, "Enter the email address and the code we sent.");
  if (!isAllowedEmail(email)) return fail(403, NOT_ALLOWED_MESSAGE);

  const result = await verifyCode(email, code);
  if (!result.ok) {
    if (result.reason === "wrong") return fail(400, "That code isn't right or has expired. Ask for a new one.");
    return fail(503, "Sign-in is unavailable right now. Please try again later.");
  }

  if (!(await startSession(result.emailId))) {
    return fail(503, "Sign-in is unavailable right now. Please try again later.");
  }
  return Response.json({ email });
}
