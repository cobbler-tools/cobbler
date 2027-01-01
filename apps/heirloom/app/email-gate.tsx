"use client";

// The email gate, as seen in the browser: sign in with an emailed 6-digit code. The same
// email carries a sign-in link, which opens its own page (app/sign-in).
// 1. Step one: a labelled email field. Submitting asks the server to send a code.
// 2. Step two: a labelled code field. Submitting asks the server to verify it.
// 3. On success the server has set the session cookie; tell the parent to refresh.
// 4. "Send a new code" waits 60 seconds between sends; "Use a different email" goes back.
// 5. Errors are announced (role="alert"), progress too (aria-live), and focus follows the step.
import { useEffect, useRef, useState } from "react";
import { readError } from "../lib/read-error";

const RESEND_WAIT_SECONDS = 60;

async function postJson(url: string, body: Record<string, string>): Promise<Response> {
  return fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

// `noun` is what signing in lets the visitor keep, in the template's words: "recipes".
export function EmailGate({ noun, onSignedIn }: { noun: string; onSignedIn: () => void }) {
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  const [step, setStep] = useState<"email" | "code">("email");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [wait, setWait] = useState(0); // seconds until another code can be sent

  // Move focus to the field the visitor needs next.
  const firstRender = useRef(true);
  useEffect(() => {
    if (firstRender.current) {
      firstRender.current = false;
      return; // don't steal focus when the gate first appears
    }
    (step === "code" ? codeRef : emailRef).current?.focus();
  }, [step]);

  // Count the wait down, one second at a time.
  useEffect(() => {
    if (wait <= 0) return;
    const timer = setTimeout(() => setWait((seconds) => seconds - 1), 1000);
    return () => clearTimeout(timer);
  }, [wait]);

  async function sendCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus("Sending your email…");
    try {
      const response = await postJson("/api/auth/request-code", { email });
      if (!response.ok) {
        setError(await readError(response, "The code couldn't be sent. Please try again."));
        setStatus("");
        return;
      }
      setCode("");
      setStep("code");
      setWait(RESEND_WAIT_SECONDS);
      setStatus("Sent. Check your email.");
    } catch {
      setError("The request couldn't be sent. Check your connection and try again.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  async function verifyCode() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus("Checking your code…");
    try {
      const response = await postJson("/api/auth/verify-code", { email, code });
      if (!response.ok) {
        setError(await readError(response, "That code couldn't be checked. Please try again."));
        setStatus("");
        setCode("");
        codeRef.current?.focus();
        return;
      }
      setStatus("Signed in.");
      onSignedIn();
    } catch {
      setError("The request couldn't be sent. Check your connection and try again.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="gate" aria-labelledby="gate-heading">
      <h3 id="gate-heading">Sign in to keep your {noun}</h3>

      {step === "email" ? (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void sendCode();
          }}
        >
          <label htmlFor="gate-email">Your email</label>
          <p id="gate-email-hint" className="picker-hint">
            We&apos;ll email you a sign-in link and a 6-digit code. Your email address is all we keep.
          </p>
          <div className="gate-row">
            <input
              ref={emailRef}
              id="gate-email"
              className="text-field"
              type="email"
              name="email"
              autoComplete="email"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              aria-describedby="gate-email-hint"
            />
            <button type="submit" className="button button-filled" aria-disabled={busy} data-busy={busy || undefined}>
              {busy ? "Sending…" : "Email me a sign-in link"}
            </button>
          </div>
        </form>
      ) : (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void verifyCode();
          }}
        >
          <label htmlFor="gate-code">6-digit code</label>
          <p id="gate-code-hint" className="picker-hint">
            Sent to {email}. Open the link in that email, or type its code here. The code works for 10 minutes.
          </p>
          <div className="gate-row">
            <input
              ref={codeRef}
              id="gate-code"
              className="text-field gate-code"
              type="text"
              name="code"
              inputMode="numeric"
              autoComplete="one-time-code"
              pattern="[0-9]{6}"
              maxLength={6}
              required
              value={code}
              onChange={(event) => setCode(event.target.value.replace(/\D/g, ""))}
              aria-describedby="gate-code-hint"
            />
            <button type="submit" className="button button-filled" aria-disabled={busy} data-busy={busy || undefined}>
              {busy ? "Checking…" : "Sign in"}
            </button>
          </div>
          <div className="gate-row">
            <button
              type="button"
              className="button button-tonal"
              aria-disabled={busy || wait > 0}
              onClick={() => {
                if (wait <= 0) void sendCode();
              }}
            >
              {wait > 0 ? `Send a new code (in ${wait}s)` : "Send a new code"}
            </button>
            <button
              type="button"
              className="button button-tonal"
              onClick={() => {
                setError(null);
                setStatus("");
                setStep("email");
              }}
            >
              Use a different email
            </button>
          </div>
        </form>
      )}

      {error && (
        <p className="picker-error" role="alert">
          {error}
        </p>
      )}
      <p className="visually-hidden" aria-live="polite">
        {status}
      </p>
    </section>
  );
}
