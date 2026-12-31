// "My recipes": the library. Everything the signed-in visitor has kept, one card per page.
// 1. Signed out: the email gate. Nothing is read from the library. Signed in: who is
//    signed in, and "Sign out".
// 2. Signed in: the visitor's own pages only (the query names the owner), newest first,
//    handed to the list (library.tsx), which also adds photos and follows their progress.
// 3. Each card keeps a page's recipes together: a small picture of the original (from the
//    owner-only image route), the saved date in the visitor's time zone, and either where
//    the page stands or its recipes in their order on the page. A recipe's link opens its
//    page, starting on that recipe.
// 4. Each recipe has "Delete". Deleting a page's last recipe deletes the page and its
//    images too; the confirmation says so.
import type { Metadata } from "next";
import { findEmail } from "../../lib/email-codes";
import { listSavedPages } from "../../lib/library";
import { getSession } from "../../lib/session";
import { getTemplate, templates } from "../../lib/templates";
import { Library } from "./library";
import { SignIn } from "./sign-in";
import { SignOut } from "./sign-out";

export const metadata: Metadata = { title: "My recipes · Heirloom" };

export default async function Recipes() {
  const session = await getSession();
  const pages = session ? await listSavedPages(session.emailId) : null;
  // Only the visitor's own email goes to the browser.
  const signedInAs = session ? await findEmail(session.emailId) : null;

  return (
    <main>
      {/* Takes focus after a delete, when the button that had it is gone. */}
      <h1 id="recipes-heading" tabIndex={-1}>
        My recipes
      </h1>
      {session && (
        <p className="picker-account">
          {signedInAs ? `Signed in as ${signedInAs}.` : "Signed in."} <SignOut />
        </p>
      )}

      {!session && (
        <section className="picker">
          <p>Sign in with your email to see the recipes you have saved.</p>
          <SignIn />
        </section>
      )}

      {session && pages === null && (
        <p role="alert">Your recipes can&apos;t be shown right now. Please try again later.</p>
      )}

      {pages && (
        <Library
          templateId={templates[0].id}
          pages={pages.map((page) => ({
            pageId: page.pageId,
            savedAt: page.savedAt.toISOString(),
            status: page.status,
            recipes: page.recipes.map((recipe) => {
              const noun = getTemplate(recipe.template)?.multiple?.one ?? "page";
              return { id: recipe.id, name: recipe.title || `Untitled ${noun}`, noun };
            }),
          }))}
        />
      )}
    </main>
  );
}
