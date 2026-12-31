// Landing page: pick a page, preview it, sign in by email, and transcribe it with the chosen template.
import { findEmail } from "../lib/email-codes";
import { getSession } from "../lib/session";
import Link from "next/link";
import { templates } from "../lib/templates";
import { PagePicker } from "./page-picker";
import { ThemePicker } from "./theme-picker";

export default async function Home() {
  // Read the session on the server; only the visitor's own email goes to the client.
  const session = await getSession();
  const signedInAs = session ? await findEmail(session.emailId) : null;

  return (
    <main>
      <ThemePicker />
      {/* screen-only: left out when a keepsake page is printed */}
      <h1 className="screen-only">Heirloom</h1>
      <p className="tagline screen-only">Make a keepsake out of your family&apos;s heirlooms.</p>

      {/* The library: what this visitor has saved. */}
      {session && (
        <p className="screen-only">
          <Link href="/recipes">My recipes</Link>
        </p>
      )}

      <h2 className="screen-only">How it works</h2>
      <ol className="steps screen-only">
        <li>Upload a photo or scan of the handwritten page.</li>
        <li>The cobbler reads the handwriting.</li>
        <li>Look it over beside the original and make any adjustments you&apos;d like.</li>
        <li>Save it to your Heirloom, or pick a layout and print it as a keepsake.</li>
      </ol>

      {/* Only one template exists so far; choosing between them comes later. */}
      <PagePicker templateId={templates[0].id} signedInAs={signedInAs} />
    </main>
  );
}
