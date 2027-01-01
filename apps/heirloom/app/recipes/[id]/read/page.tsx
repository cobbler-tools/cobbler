// A kept page, opened to be read: what a phone shows when a page is tapped. No editing
// here; editing lives on the keepsake screen (app/recipes/[id]), on a bigger screen.
// Template-agnostic: the words for a document come from its template.
// 1. Signed out: the email gate. Nothing is read from the library.
// 2. Load what the keepsake screen loads, owner-checked on the server: the joined document
//    this one is part of (every page it is on, shown as one), or else its page with every
//    document saved from it.
// 3. Not this visitor's, or not there: back to the library, the same answer either way,
//    so ids cannot be probed.
// 4. Rebuild each stored document against the template's fields (stored data is
//    untrusted here too: see `fromSavedFields`), and hand them to the read view.
// 5. Under it: on a phone, where editing is; on a wider screen, the link to edit.
import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { allMarkers } from "../../../../lib/continuity";
import { composeParts } from "../../../../lib/joined";
import { DEFAULT_KEEPSAKE_STYLE, KEEPSAKE_STYLES, type KeepsakeStyleId } from "../../../../lib/keepsake-styles";
import { isUuid, loadJoinedDocument, loadRecipePage, type SavedPageData } from "../../../../lib/library";
import { documentTitle, fromSavedFields, savedLanguage, type ReviewDocument } from "../../../../lib/review";
import { getSession } from "../../../../lib/session";
import { getTemplate, keptNoun, templates } from "../../../../lib/templates";
import type { FieldSpec } from "../../../../lib/templates/types";
import { ReadView } from "../../../read-view";
import { SignIn } from "../../sign-in";

export const metadata: Metadata = { title: "Kept page · Heirloom" };

// A page's documents as stored, rebuilt. The same rebuilding as `toSavedPage`
// (saved-keepsake.tsx), which lives in a browser file and cannot be called from here.
function documentsOf(page: SavedPageData, fields: FieldSpec[]): ReviewDocument[] {
  return page.recipes.map((recipe) => ({
    id: recipe.id,
    source: { pageId: page.pageId, position: recipe.position },
    language: savedLanguage(recipe.language),
    ...fromSavedFields(fields, recipe.fields),
  }));
}

function styleOf(page: SavedPageData): KeepsakeStyleId {
  return KEEPSAKE_STYLES.find((candidate) => candidate.id === page.layout)?.id ?? DEFAULT_KEEPSAKE_STYLE;
}

// The smaller copy kept for reading (1600px), not the print copy: lighter on a phone.
const imageOf = (page: SavedPageData) => ({
  url: `/api/library/pages/${page.pageId}/image?size=read`,
  name: page.imageName || "saved page",
});

export default async function ReadDocument({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const session = await getSession();
  // Before a document is loaded, the first template's word for one.
  const anyNoun = templates[0].multiple?.one ?? "page";

  if (!session) {
    return (
      <main>
        <h1>Heirloom</h1>
        <section className="picker">
          <p>Sign in with your email to open this {anyNoun}.</p>
          <SignIn noun={keptNoun} />
        </section>
      </main>
    );
  }

  const joined = isUuid(id) ? await loadJoinedDocument(session.emailId, id) : null;
  // Not joined (or not this visitor's: the page load below answers that).
  const page = joined === null && isUuid(id) ? await loadRecipePage(session.emailId, id) : joined === null ? null : undefined;
  if (page === null) redirect("/recipes");

  // What to show: one joined document over its pages, or one page's documents.
  const pages = joined ? joined.pages : page ? [page] : [];
  const template = getTemplate(pages[0]?.template ?? "");
  const noun = template?.multiple?.one ?? "page";
  const fields = template?.fields ?? [];

  let documents: ReviewDocument[] | null = null;
  if (template && joined) {
    const parts = joined.parts.map((part) =>
      documentsOf(joined.pages.find((candidate) => candidate.pageId === part.pageId) ?? joined.pages[0], fields).find(
        (document) => document.id === part.recipeId,
      ),
    );
    const whole = parts.every((part) => part !== undefined)
      ? composeParts(fields, parts as ReviewDocument[], allMarkers(template.continuation))
      : null;
    documents = whole ? [whole.document] : null;
  } else if (template && page) {
    documents = documentsOf(page, fields);
  }

  const nameOf = (document: ReviewDocument) => documentTitle(fields, document.values) || `Untitled ${noun}`;
  const opened = documents?.find((document) => document.id === id) ?? documents?.[0];

  return (
    <main>
      <p className="tagline screen-only">
        <Link href="/recipes">
          <span aria-hidden="true">← </span>My {keptNoun}
        </Link>
      </p>
      {!template || !documents || !opened ? (
        <>
          <h1>Heirloom</h1>
          <p role="alert">This {noun} can&apos;t be opened right now. Please try again later.</p>
        </>
      ) : (
        <>
          <h1 className="visually-hidden">{nameOf(opened)}</h1>
          <ReadView
            Layout={template.Layout}
            fields={fields}
            words={template.words}
            documents={documents}
            names={documents.map(nameOf)}
            images={pages.map(imageOf)}
            styleId={styleOf(pages[0])}
          />
          <p className="read-view-note phone-only screen-only">
            To fix anything or print a keepsake, open Heirloom on a computer.
          </p>
          <p className="read-view-note desktop-only screen-only">
            <Link href={`/recipes/${id}`}>Edit this page</Link>
          </p>
        </>
      )}
    </main>
  );
}
