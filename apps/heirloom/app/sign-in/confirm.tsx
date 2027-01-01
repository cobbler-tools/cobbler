"use client";

// The confirm step of an emailed sign-in link, as seen in the browser.
// 1. Read the address and token from after "#" in the link, keep them in memory only, and
//    take them out of the address bar at once.
// 2. Show "Sign in as {email}" and one button. Nothing is sent until it is pressed.
// 3. The button POSTs to the server, which checks the token and sets the session cookie.
// 4. Signed in: say so, then load the library afresh so the server sees the new cookie.
// 5. A link that is used, has run out or is incomplete: say so gently, with the way back
//    to ask for a new one. If sign-in is only unavailable for now, the button stays.
// 6. Messages are announced (role="alert"), progress too (aria-live).
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { readError } from "../../lib/read-error";

const GONE_MESSAGE = "That link has been used or has run out.";

type Step =
  | { kind: "reading" } // before the browser has read the link
  | { kind: "ready"; email: string; token: string }
  | { kind: "gone"; message: string }
  | { kind: "done"; email: string };

export function Confirm() {
  const [step, setStep] = useState<Step>({ kind: "reading" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  // Read the link once. (In development React runs effects twice; the second run would
  // find the address bar already cleared.)
  const read = useRef(false);
  useEffect(() => {
    if (read.current) return;
    read.current = true;

    const values = new URLSearchParams(window.location.hash.slice(1));
    const email = values.get("email")?.trim() ?? "";
    const token = values.get("token") ?? "";
    // Out of the address bar, and out of this tab's history entry, before anything else.
    window.history.replaceState(null, "", window.location.pathname + window.location.search);

    // Reading the browser's address is what effects are for; this runs once.
    setStep(email && token ? { kind: "ready", email, token } : { kind: "gone", message: GONE_MESSAGE });
  }, []);

  async function signIn(email: string, token: string) {
    if (busy) return;
    setBusy(true);
    setError(null);
    setStatus("Signing you in…");
    try {
      const response = await fetch("/api/auth/verify-link", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, token }),
      });
      if (response.status === 400) {
        setStep({ kind: "gone", message: GONE_MESSAGE });
        setStatus("");
        return;
      }
      if (!response.ok) {
        setError(await readError(response, "Sign-in is unavailable right now. Please try again later."));
        setStatus("");
        return;
      }
      setStep({ kind: "done", email });
      setStatus(`Signed in as ${email}.`);
      // A full load, so the library is read on the server with the new cookie.
      window.location.assign("/recipes");
    } catch {
      setError("The request couldn't be sent. Check your connection and try again.");
      setStatus("");
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="picker" aria-label="Sign in">
      {step.kind === "ready" && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void signIn(step.email, step.token);
          }}
        >
          <p className="picker-account">Sign in as {step.email}</p>
          <button type="submit" className="button button-filled" aria-disabled={busy} data-busy={busy || undefined}>
            {busy ? "Signing in…" : "Sign in"}
          </button>
        </form>
      )}

      {step.kind === "gone" && (
        <>
          <p role="alert">{step.message}</p>
          <p>
            <Link href="/">Ask for a new one</Link>
          </p>
        </>
      )}

      {step.kind === "done" && <p className="picker-account">Signed in as {step.email}.</p>}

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
