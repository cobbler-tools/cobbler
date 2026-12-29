// Email gate, step two: check the code and sign the visitor in.
// 1. Read the email address and the code.
// 2. Verify the code (expiry and attempt limits are enforced there).
// 3. On success, set the signed, httpOnly session cookie.
import { normaliseEmail, verifyCode } from "../../../../lib/email-codes";
import { fail, readJsonObject } from "../../../../lib/respond";
import { startSession } from "../../../../lib/session";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const body = await readJsonObject(request);
  const email = normaliseEmail(body?.email);
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  if (!email || !code) return fail(400, "Enter the email address and the code we sent.");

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
