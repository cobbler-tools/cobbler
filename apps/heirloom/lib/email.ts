// Sending email, server-side only. One job for now: the sign-in code.
import { CODE_TTL_MINUTES } from "./limits";

// Returns true if the code was handed to the email service (or printed, in development).
export async function sendCode(email: string, code: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "development") {
      // Development only: lets the sign-in flow be tested before the email service is set up.
      console.log(`[dev] sign-in code for ${email}: ${code}`);
      return true;
    }
    console.error("email: RESEND_API_KEY or EMAIL_FROM is not set");
    return false;
  }

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: "Your Heirloom sign-in code",
        text:
          `Your Heirloom code is ${code}. It expires in ${CODE_TTL_MINUTES} minutes.\n\n` +
          "If you didn't ask for this, you can ignore this email.",
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!response.ok) {
      console.error(`email: the email service answered ${response.status}`);
      return false;
    }
    return true;
  } catch {
    console.error("email: the email service could not be reached");
    return false;
  }
}
