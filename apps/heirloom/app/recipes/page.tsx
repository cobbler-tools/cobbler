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
//    question on its card. The browser is sent only names and ids, all the visitor's own.
//    Nothing is joined here: the visitor decides (continuation.tsx).
// 6. A joined document is one document: it gets one card of its own, with its pages'
//    pictures, and its parts are not listed on their pages' cards. Every part is still its
//    own row; only the list shows them as one.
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
import { readingLeftToday } from "../../lib/free-pages";
import { listSavedPages, type SavedPageCard } from "../../lib/library";
import { fromSavedFields } from "../../lib/review";
import { getSession } from "../../lib/session";
import { getTemplate, keptNoun, templates } from "../../lib/templates";
import { Library, type JoinedDocument, type LibraryPage } from "./library";
import { SignIn } from "./sign-in";
import { SignOut } from "./sign-out";

export const metadata: Metadata = { title: "My recipes · Heirloom" };

// What one document is called in the list: its title as written, or the template's noun.
function nounOf(template: string): string {
  return getTemplate(template)?.multiple?.one ?? "page";
}

// The list as the browser gets it: the pages, each with its documents that are not joined
// (and their questions), and the joined documents.
// 1. Every saved document becomes a Part: what the ranking needs, nothing more.
// 2. questionsFor decides which parts to ask about and which parts each could follow.
// 3. A joined document is named after its first part. Its pages are the pages its parts
//    are on, in part order, each once (two parts can be on one page).
function toLibrary(cards: SavedPageCard[]): { pages: LibraryPage[]; joined: JoinedDocument[] } {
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

  // Joined documents, by their first part's id, with their parts in order.
  const partsOf = new Map<string, { id: string; order: number; pageId: string; savedAt: Date }[]>();
  for (const card of cards) {
    for (const recipe of card.recipes) {
      if (recipe.partOf === null) continue;
      const list = partsOf.get(recipe.partOf) ?? [];
      list.push({ id: recipe.id, order: recipe.partOrder ?? 0, pageId: card.pageId, savedAt: card.savedAt });
      partsOf.set(recipe.partOf, list);
    }
  }
  const joined: JoinedDocument[] = [];
  for (const [firstId, list] of partsOf) {
    list.sort((a, b) => a.order - b.order);
    const first = list[0];
    joined.push({
      firstId,
      partIds: list.map((part) => part.id),
      title: nameOf.get(firstId) ?? nameOf.get(first.id) ?? "",
      atPageId: first.pageId,
      savedAt: first.savedAt.toISOString(),
      pageIds: [...new Set(list.map((part) => part.pageId))],
    });
  }

  const pages = cards.map((card) => ({
    pageId: card.pageId,
    savedAt: card.savedAt.toISOString(),
    status: card.status,
    looksLike: card.looksLike,
    waitingLong: card.waitingLong,
    // Every document on it is part of a joined document: the page has no card of its own.
    onlyParts: card.recipes.length > 0 && card.recipes.every((recipe) => recipe.partOf !== null),
    documents: card.recipes.length,
    recipes: card.recipes.filter((recipe) => recipe.partOf === null).map((recipe) => {
      const question = questions.get(recipe.id);
      return {
        id: recipe.id,
        name: nameOf.get(recipe.id) ?? "",
        noun: nounOf(recipe.template),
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
  return { pages, joined };
}

export default async function Recipes() {
  const session = await getSession();
  const pages = session ? await listSavedPages(session.emailId) : null;
  // Pages are read in the background, so the browser no longer hears when the day's
  // reading runs out. Worked out here instead, read-only, and only when a page is waiting.
  const readingUsedUp =
    session && pages?.some((page) => page.status === "waiting")
      ? (await readingLeftToday(session.emailId)) === false
      : false;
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
          <SignIn noun={keptNoun} />
        </section>
      )}

      {session && pages === null && (
        <p role="alert">Your recipes can&apos;t be shown right now. Please try again later.</p>
      )}

      {pages && (
        <Library templateId={templates[0].id} readingUsedUp={readingUsedUp} {...toLibrary(pages)} />
      )}
    </main>
  );
}
