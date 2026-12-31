// A saved recipe, reopened: the keepsake of the whole page it came from (the original image
// and every recipe saved from that page), starting on the one chosen.
// 1. Signed out: the email gate. Nothing is read from the library.
// 2. Load the recipe's page and all its recipes, owner-checked on the server.
// 3. Not this visitor's, or not there: back to "My recipes", the same answer either way,
//    so ids cannot be probed.
// 4. Hand the stored data to the client component, which rebuilds it defensively,
//    shows the keepsake and auto-saves further edits.
import Link from "next/link";
import { redirect } from "next/navigation";
import { isUuid, loadRecipePage } from "../../../lib/library";
import { getSession } from "../../../lib/session";
import { ThemePicker } from "../../theme-picker";
import { SignIn } from "../sign-in";
import { SavedKeepsake } from "./saved-keepsake";

export default async function Recipe({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();

  if (!session) {
    return (
      <main>
        <ThemePicker />
        <h1>Heirloom</h1>
        <section className="picker">
          <p>Sign in with your email to open this recipe.</p>
          <SignIn />
        </section>
      </main>
    );
  }

  const page = isUuid(id) ? await loadRecipePage(session.emailId, id) : null;
  if (page === null) redirect("/recipes");

  return (
    <main>
      <ThemePicker />
      <p className="tagline screen-only">
        <Link href="/recipes">My recipes</Link>
      </p>
      {page === undefined ? (
        <p role="alert">This recipe can&apos;t be opened right now. Please try again later.</p>
      ) : (
        <SavedKeepsake page={page} focusRecipeId={id} />
      )}
    </main>
  );
}
