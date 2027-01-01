"use client";

// The email gate on the library pages: once signed in, re-read the page on the server.
import { useRouter } from "next/navigation";
import { EmailGate } from "../email-gate";

export function SignIn({ noun }: { noun: string }) {
  const router = useRouter();
  return <EmailGate noun={noun} onSignedIn={() => router.refresh()} />;
}
