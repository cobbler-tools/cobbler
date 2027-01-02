"use client";

// "Sign out", in the account menu of the top bar (app/account-menu.tsx).
// 1. POST /api/auth/sign-out, which clears the session cookie.
// 2. Go to Home, read again on the server: it now shows the way in.
// 3. If it didn't work, say so beside the button (role="alert").
import { useRouter } from "next/navigation";
import { useState } from "react";

export function SignOut() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<string | null>(null);

  async function handleSignOut() {
    if (busy) return; // ignore repeat presses while a request runs
    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch("/api/auth/sign-out", { method: "POST" });
      if (!response.ok) throw new Error("not signed out");
      router.push("/");
      router.refresh(); // re-read the session on the server
    } catch {
      setProblem("Signing out didn't work. Check your connection and try again.");
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="button button-text"
        aria-disabled={busy}
        data-busy={busy || undefined}
        onClick={handleSignOut}
      >
        {busy ? "Signing out…" : "Sign out"}
      </button>
      {problem && (
        <span className="picker-error" role="alert">
          {problem}
        </span>
      )}
    </>
  );
}
