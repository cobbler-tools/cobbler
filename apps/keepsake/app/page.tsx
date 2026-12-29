// Landing page: pick a page, preview it, sign in by email, and transcribe it with the chosen template.
import { findEmail } from "../lib/email-codes";
import { getSession } from "../lib/session";
import { templates } from "../lib/templates";
import { PagePicker } from "./page-picker";

export default async function Home() {
  // Read the session on the server; only the visitor's own email goes to the client.
  const session = await getSession();
  const signedInAs = session ? await findEmail(session.emailId) : null;

  return (
    <main>
      <h1>Take it to the cobbler.</h1>
      <p className="tagline">Precious handwritten pages in, book-worthy keepsakes out. Recipes first, letters and journals next.</p>

      <h2>How it works</h2>
      <ol className="steps">
        <li>Upload a photo or scan of the handwritten page.</li>
        <li>The cobbler reads the handwriting.</li>
        <li>You check it beside the original and fix anything it got wrong.</li>
        <li>Pick a layout and download it for the web or for print.</li>
      </ol>

      {/* Only one template exists so far; choosing between them comes later. */}
      <PagePicker templateId={templates[0].id} fields={templates[0].fields} signedInAs={signedInAs} />
    </main>
  );
}
