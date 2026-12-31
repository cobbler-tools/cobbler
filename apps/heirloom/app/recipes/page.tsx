// "My recipes": everything the signed-in visitor has saved, as one card per saved page.
// 1. Signed out: the email gate. Nothing is read from the library.
// 2. Signed in: the visitor's own pages only (the query names the owner), newest first.
// 3. Each card keeps a page's recipes together: a small picture of the original (from the
//    owner-only image route), the saved date in the visitor's time zone, and the recipes
//    in their order on the page. A recipe's link opens its page, starting on that recipe.
// 4. Each recipe has "Delete". Deleting a page's last recipe deletes the page and its
//    original image too; the confirmation says so.
import type { Metadata } from "next";
import Link from "next/link";
import { listSavedPages } from "../../lib/library";
import { getSession } from "../../lib/session";
import { getTemplate } from "../../lib/templates";
import { ThemePicker } from "../theme-picker";
import { DeleteRecipe } from "./delete-recipe";
import { LocalDate } from "./local-date";
import { SignIn } from "./sign-in";

export const metadata: Metadata = { title: "My recipes · Heirloom" };

export default async function Recipes() {
  const session = await getSession();
  const pages = session ? await listSavedPages(session.emailId) : null;

  return (
    <main>
      <ThemePicker />
      {/* Takes focus after a delete, when the button that had it is gone. */}
      <h1 id="recipes-heading" tabIndex={-1}>
        My recipes
      </h1>
      <p className="tagline">
        <Link href="/">Transcribe a new page</Link>
      </p>

      {!session && (
        <section className="picker">
          <p>Sign in with your email to see the recipes you have saved.</p>
          <SignIn />
        </section>
      )}

      {session && pages === null && (
        <p role="alert">Your recipes can&apos;t be shown right now. Please try again later.</p>
      )}

      {pages && pages.length === 0 && (
        <p>
          Nothing saved yet. Transcribe a page, then choose &quot;Save to my Heirloom&quot; on its keepsake.
        </p>
      )}

      {pages && pages.length > 0 && (
        <ul className="page-cards">
          {pages.map((page) => (
            <li key={page.pageId}>
              <article className="page-card">
                {/* Decorative: the recipes' names beside it say what the page is. The route
                    checks the owner, so next/image (which fetches without the cookie) can't be used. */}
                <img
                  className="page-card-thumb"
                  src={`/api/library/pages/${page.pageId}/image`}
                  alt=""
                  loading="lazy"
                  decoding="async"
                />
                <div className="page-card-body">
                  <p className="picker-hint">
                    Saved <LocalDate iso={page.savedAt.toISOString()} />
                  </p>
                  <ol>
                    {page.recipes.map((recipe) => {
                      const noun = getTemplate(recipe.template)?.multiple?.one ?? "page";
                      const name = recipe.title || `Untitled ${noun}`;
                      return (
                        <li key={recipe.id}>
                          <Link href={`/recipes/${recipe.id}`}>{name}</Link>
                          <DeleteRecipe
                            recipeId={recipe.id}
                            name={name}
                            noun={noun}
                            lastOnPage={page.recipes.length === 1}
                            focusAfter="recipes-heading"
                          />
                        </li>
                      );
                    })}
                  </ol>
                </div>
              </article>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
