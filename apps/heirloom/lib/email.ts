// Sending email, server-side only. One job for now: the sign-in email.
// 1. Build the sign-in link from APP_URL (lib/app-url.ts), never from the request. The
//    address and the token go after "#", which browsers and mail scanners never send to a
//    server, so opening the link shows only the confirm page (app/sign-in).
// 2. One email carries both ways in: the link first, the 6-digit code below it.
// 3. Without a usable APP_URL the email carries the code alone, so sign-in still works.
// 4. Send a plain-text part and an HTML part with the same words.
import { appOrigin } from "./app-url";
import { CODE_TTL_MINUTES, LINK_TTL_MINUTES } from "./limits";

const SUBJECT = "Sign in to Heirloom";
const IGNORE = "If you didn't ask for this, you can ignore this email.";

// The link in the email. The address is percent-encoded, so one with "+" in it survives.
function signInLink(email: string, token: string): string | null {
  const origin = appOrigin();
  if (!origin) return null;
  return `${origin}/sign-in#email=${encodeURIComponent(email)}&token=${encodeURIComponent(token)}`;
}

function escapeHtml(text: string): string {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function textBody(code: string, link: string | null): string {
  if (!link) {
    return `Your Heirloom code is ${code}. It works for ${CODE_TTL_MINUTES} minutes.\n\n${IGNORE}`;
  }
  return (
    `${SUBJECT}\n\n` +
    `Open this link to sign in. It works once, for ${LINK_TTL_MINUTES} minutes:\n${link}\n\n` +
    `Or type this code on the page where you asked for it: ${code}\n` +
    `The code works for ${CODE_TTL_MINUTES} minutes.\n\n` +
    IGNORE
  );
}

// Email cannot use the app's CSS variables, so the few sizes here are written out. No
// colour is set anywhere: the button takes the mail app's own link colour, in light and dark.
function htmlBody(code: string, link: string | null): string {
  const button = link
    ? `<p><a href="${escapeHtml(link)}" style="display:inline-block;padding:12px 24px;border:1px solid;border-radius:24px;font-weight:bold;text-decoration:none">${SUBJECT}</a></p>` +
      `<p>This link works once, for ${LINK_TTL_MINUTES} minutes.</p>` +
      "<p>Or type this code on the page where you asked for it:</p>"
    : "<p>Type this code on the page where you asked for it:</p>";
  return (
    '<div style="font-size:16px;line-height:1.5">' +
    `<h1 style="font-size:22px">${SUBJECT}</h1>` +
    button +
    `<p style="font-size:28px;font-weight:bold;letter-spacing:4px">${escapeHtml(code)}</p>` +
    `<p>The code works for ${CODE_TTL_MINUTES} minutes.</p>` +
    `<p>${escapeHtml(IGNORE)}</p>` +
    "</div>"
  );
}

// Returns true if the email was handed to the email service (or printed, in development).
export async function sendSignIn(email: string, code: string, token: string): Promise<boolean> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  const link = signInLink(email, token);

  if (!apiKey || !from) {
    if (process.env.NODE_ENV === "development") {
      // Development only: lets the sign-in flow be tested before the email service is set up.
      console.log(`[dev] sign-in code for ${email}: ${code}`);
      if (link) console.log(`[dev] sign-in link for ${email}: ${link}`);
      return true;
    }
    console.error("email: RESEND_API_KEY or EMAIL_FROM is not set");
    return false;
  }
  if (!link) console.error("email: APP_URL is not set to an address lib/app-url.ts accepts, so the email carries the code only");

  try {
    const response = await fetch("https://api.resend.com/emails", {
      method: "POST",
      headers: { Authorization: `Bearer ${apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        from,
        to: [email],
        subject: SUBJECT,
        text: textBody(code, link),
        html: htmlBody(code, link),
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
