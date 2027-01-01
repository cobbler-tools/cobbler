// The page an emailed sign-in link opens. Opening it signs nobody in: mail scanners open
// links too. It shows who the link is for and a "Sign in" button; only that button, with a
// POST, signs the visitor in (app/api/auth/verify-link).
// The address and token are after "#" in the link, which is never sent to the server, so
// this server page knows nothing about them: the client component reads them.
import type { Metadata } from "next";
import { Confirm } from "./confirm";

export const metadata: Metadata = {
  title: "Sign in · Heirloom",
  referrer: "no-referrer",
};

export default function SignInByLink() {
  return (
    <main>
      <h1>Sign in to Heirloom</h1>
      <Confirm />
    </main>
  );
}
