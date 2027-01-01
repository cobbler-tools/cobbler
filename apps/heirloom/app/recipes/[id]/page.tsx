// A saved recipe, reopened: the keepsake of the whole page it came from (the original image
// and every recipe saved from that page), starting on the one chosen.
// 1. Signed out: the email gate. Nothing is read from the library.
// 2. Load the recipe's page and all its recipes, owner-checked on the server. A recipe that
//    is part of a joined document (one written over several pages) opens that document
//    instead, whichever part was asked for: every page it is on, shown as one.
// 3. Not this visitor's, or not there: back to "My recipes", the same answer either way,
//    so ids cannot be probed.
// 4. Hand the stored data to the client component, which rebuilds it defensively,
//    shows the keepsake and auto-saves further edits.
import Link from "next/link";
import { redirect } from "next/navigation";
import { isUuid, loadJoinedDocument, loadRecipePage } from "../../../lib/library";
import { getSession } from "../../../lib/session";
import { keptNoun } from "../../../lib/templates";
import { SignIn } from "../sign-in";
import { JoinedKeepsake } from "./joined-keepsake";
import { SavedKeepsake } from "./saved-keepsake";

export default async function Recipe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();

  if (!session) {
    return (
      <main>
        <h1>Heirloom</h1>
        <section className="picker">
          <p>Sign in with your email to open this recipe.</p>
          <SignIn noun={keptNoun} />
        </section>
      </main>
    );
  }

  const joined = isUuid(id) ? await loadJoinedDocument(session.emailId, id) : null;
  // Not joined (or not this visitor's: the page load below answers that).
  const page = joined === null && isUuid(id) ? await loadRecipePage(session.emailId, id) : joined === null ? null : undefined;
  if (page === null) redirect("/recipes");

  return (
    <main>
      <p className="tagline screen-only">
        <Link href="/recipes">
          <span aria-hidden="true">← </span>My recipes
        </Link>
      </p>
      {joined ? (
        // A new screen whenever the parts change (after "Separate them" with pages left).
        <JoinedKeepsake key={joined.parts.map((part) => part.recipeId).join(" ")} data={joined} />
      ) : page === undefined ? (
        <p role="alert">This recipe can&apos;t be opened right now. Please try again later.</p>
      ) : (
        <SavedKeepsake page={page} focusRecipeId={id} />
      )}
    </main>
  );
}
