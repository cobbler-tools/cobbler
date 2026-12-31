// "My recipes": everything the signed-in visitor has saved, newest first.
// 1. Signed out: the email gate. Nothing is read from the library.
// 2. Signed in: the visitor's own recipes only (the query names the owner), each a link
//    that opens the keepsake of the page it was saved from.
import type { Metadata } from "next";
import Link from "next/link";
import { listRecipes } from "../../lib/library";
import { getSession } from "../../lib/session";
import { getTemplate } from "../../lib/templates";
import { ThemePicker } from "../theme-picker";
import { SignIn } from "./sign-in";

export const metadata: Metadata = { title: "My recipes · Heirloom" };

// Shown the same way for everyone; UTC so the server and the saved date agree.
const dateFormat = new Intl.DateTimeFormat("en", { dateStyle: "medium", timeZone: "UTC" });

export default async function Recipes() {
  const session = await getSession();
  const recipes = session ? await listRecipes(session.emailId) : null;

  return (
    <main>
      <ThemePicker />
      <h1>My recipes</h1>
      <p className="tagline">
        <Link href="/">Transcribe a new page</Link>
      </p>

      {!session && (
        <section className="picker">
          <p>Sign in with your email to see the recipes you have saved.</p>
          <SignIn />
        </section>
      )}

      {session && recipes === null && (
        <p role="alert">Your recipes can&apos;t be shown right now. Please try again later.</p>
      )}

      {recipes && recipes.length === 0 && (
        <p>
          Nothing saved yet. Transcribe a page, then choose &quot;Save to my Heirloom&quot; on its keepsake.
        </p>
      )}

      {recipes && recipes.length > 0 && (
        <ul className="recipe-list">
          {recipes.map((recipe) => (
            <li key={recipe.id}>
              <Link href={`/recipes/${recipe.id}`}>
                {recipe.title || `Untitled ${getTemplate(recipe.template)?.multiple?.one ?? "page"}`}
              </Link>
              <span className="picker-hint">
                {" "}
                · saved <time dateTime={recipe.createdAt.toISOString()}>{dateFormat.format(recipe.createdAt)}</time>
              </span>
            </li>
          ))}
        </ul>
      )}
    </main>
  );
}
