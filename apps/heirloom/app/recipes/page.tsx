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
// 5. Continued documents (lib/continuity.ts): worked out here, on the server, from what
//    each page's read found (or, for older pages, from the saved text; nothing is re-read
//    and no model is called). A document that looks like the rest of another gets a
//    question on its card; a joined one says so. The browser is sent only names and ids,
//    all the visitor's own. Nothing is joined here: the visitor decides (continuation.tsx).
import type { Metadata } from "next";
import { findEmail } from "../../lib/email-codes";
import {
  allMarkers,
  continuityFromText,
  continuityOf,
  NO_CONTINUITY,
  questionsFor,
  titleWithoutMarker,
  type Part,
} from "../../lib/continuity";
import { listSavedPages, type SavedPageCard } from "../../lib/library";
import { fromSavedFields } from "../../lib/review";
import { getSession } from "../../lib/session";
import { getTemplate, templates } from "../../lib/templates";
import { Library, type LibraryPage } from "./library";
import { SignIn } from "./sign-in";
import { SignOut } from "./sign-out";

export const metadata: Metadata = { title: "My recipes · Heirloom" };

// What one document is called in the list: its title as written, or the template's noun.
function nounOf(template: string): string {
  return getTemplate(template)?.multiple?.one ?? "page";
}

// The list as the browser gets it, with each document's question or joined line.
// 1. Every saved document becomes a Part: what the ranking needs, nothing more.
// 2. questionsFor decides which parts to ask about and which parts each could follow.
// 3. A joined document is named after its first part and counts its parts.
function toLibraryPages(cards: SavedPageCard[]): LibraryPage[] {
  const all = cards.flatMap((card) => card.recipes);
  const nameOf = new Map(all.map((recipe) => [recipe.id, recipe.title || `Untitled ${nounOf(recipe.template)}`]));
  const pageOf = new Map(cards.flatMap((card) => card.recipes.map((recipe) => [recipe.id, card.pageId] as const)));
  const partsIn = new Map<string, number>(); // a joined document's first part → how many parts it has
  for (const recipe of all) {
    if (recipe.partOf !== null) partsIn.set(recipe.partOf, (partsIn.get(recipe.partOf) ?? 0) + 1);
  }

  const parts: Part[] = cards.flatMap((card) =>
    card.recipes.map((recipe, index): Part => {
      const template = getTemplate(recipe.template);
      const markers = allMarkers(template?.continuation);
      return {
        id: recipe.id,
        template: recipe.template,
        pageId: card.pageId,
        title: titleWithoutMarker(recipe.title, markers),
        firstOnPage: index === 0,
        lastOnPage: index === card.recipes.length - 1,
        batchId: card.batchId,
        positionInBatch: card.positionInBatch,
        savedAt: card.savedAt.getTime(),
        document: recipe.partOf ?? recipe.id,
        hasEarlierPart: recipe.partOrder !== null && recipe.partOrder > 1,
        hasNextPart: recipe.partOf !== null && (recipe.partOrder ?? 0) < (partsIn.get(recipe.partOf) ?? 0),
        continuity: continuityOf(recipe.sourceEntry, () =>
          template
            ? continuityFromText(template.fields, fromSavedFields(template.fields, recipe.fields), markers)
            : NO_CONTINUITY,
        ),
      };
    }),
  );
  const questions = questionsFor(parts);

  return cards.map((card) => ({
    pageId: card.pageId,
    savedAt: card.savedAt.toISOString(),
    status: card.status,
    recipes: card.recipes.map((recipe) => {
      const question = recipe.partOf === null ? questions.get(recipe.id) : undefined;
      return {
        id: recipe.id,
        name: nameOf.get(recipe.id) ?? "",
        noun: nounOf(recipe.template),
        joined:
          recipe.partOf === null
            ? null
            : {
                title: nameOf.get(recipe.partOf) ?? "",
                parts: partsIn.get(recipe.partOf) ?? 1,
                first: recipe.partOf === recipe.id,
              },
        question: question
          ? {
              clear: question.clear !== null,
              candidates: (question.clear ? [question.clear] : question.candidates).map(({ part }) => ({
                id: part.id,
                pageId: pageOf.get(part.id) ?? part.pageId,
                name: nameOf.get(part.id) ?? "",
                documentName: nameOf.get(part.document) ?? "",
              })),
            }
          : null,
      };
    }),
  }));
}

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
        <Library templateId={templates[0].id} pages={toLibraryPages(pages)} />
      )}
    </main>
  );
}
