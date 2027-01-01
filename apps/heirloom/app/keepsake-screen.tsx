"use client";

// Review, layout and export in one screen: the keepsake page, edited where it stands.
// Template-agnostic: the template's Layout says where each field goes; this screen
// supplies the editing, the frame with the original handwriting, the layouts and print.
// 1. Sidebar (screen only): the documents found on the page (when there are several), layout
//    picker, the [illegible] helper, print, choose another page.
// 1b. A wrong split is fixed on the page itself: the rule between two documents carries
//    "Merge with the ... above" (screen only). After a merge, "Merged. Undo" stands in
//    the same spot until the next edit. Not offered when either of the two is part of a
//    joined document (one written over several pages): a line says to separate it first.
// 2. The keepsake is the transcribed page: the original image (zoomable) once, or every
//    page of a document written over several (see page-gallery.tsx), and every
//    document found on it (e.g. each recipe) in reading order, each in its own section,
//    editable in place. Each document stays its own record; only the page shows them together.
// 3. Documents live in the caller, so switching layout never loses an edit.
// 4. Export is the browser's own Print / Save as PDF; print rules live in globals.css.
//    The whole keepsake prints by default; one document can be printed on its own.
// 5. While open, the browser's title is the keepsake's title, so a saved PDF is named after it.
import { Fragment, useEffect, useMemo, useRef, useState } from "react";
import { KEEPSAKE_STYLES, type KeepsakeStyleId } from "../lib/keepsake-styles";
import {
  countIllegible,
  documentTitle,
  fieldIsEmpty,
  asSections,
  ILLEGIBLE,
  mergeIntoPrevious,
  moveGroups,
  moveLine,
  type MoveGroup,
  type MoveTarget,
  type ReviewDocument,
  type Words,
  wordFor,
} from "../lib/review";
import type { FieldSpec, Layout } from "../lib/templates/types";
import { FieldList } from "./editable-list";
import { FieldSections } from "./editable-sections";
import { EditingContext, FieldHeading, FieldText, MergedNote, type Editing } from "./editable-text";
import { PageGallery } from "./page-gallery";

type KeepsakeScreenProps = {
  Layout: Layout;
  fields: FieldSpec[];
  documents: ReviewDocument[]; // everything found on the page, in reading order
  nouns: { one: string; many: string }; // what the template calls them, e.g. "recipe" / "recipes"
  words?: Words; // the template's printed words, per language
  onChange: (documents: ReviewDocument[]) => void;
  images: { url: string; name: string }[]; // the original page, or every page the document is written over, in order
  printImage?: number | null; // while one page is printed on its own: the only original to print
  styleId: KeepsakeStyleId;
  onStyleChange: (styleId: KeepsakeStyleId) => void;
  note?: string; // e.g. how many free pages are left
  save?: SaveControls; // set when the keepsake can be saved to the visitor's library
  onChooseAnother: () => void;
  leaveLabel?: string; // the button that leaves this screen; "Choose another page" by default
  focusDocumentId?: string; // the document to start on, when the page was opened for one of them
  aside?: React.ReactNode; // one more thing for the sidebar, under the save status: e.g. "2 pages, joined"
  joinedIds?: string[]; // documents that are parts of a joined document: these are not merged on the page
};

// Saving, as the caller runs it. This screen only shows the button and the status line.
export type SaveControls = {
  saved: boolean; // the page is in the library (later changes may still be unsaved)
  busy: boolean; // a save is running
  status: string; // the quiet status line, e.g. "Not saved yet."
  error: string | null;
  onSave: () => void;
  notice?: React.ReactNode; // something to decide before saving, e.g. "already saved": shown above the button
  onRetry?: () => void; // set when an auto-save failed and can be tried again
  onReload?: () => void; // set when the page was changed somewhere else: saving has stopped
};

// One document on the keepsake page: the template's content for it, editable in place.
function DocumentSection({
  Layout,
  fields,
  document,
  words,
  label,
  printSkipped,
  printAlone,
  merged,
  groups,
  onMoveLine,
  onDocument,
  announce,
}: {
  Layout: Layout;
  fields: FieldSpec[];
  document: ReviewDocument;
  words?: Words;
  label?: string; // set when the page holds several, to tell them apart
  printSkipped: boolean; // another document is being printed on its own
  printAlone: boolean; // this one is being printed on its own
  merged?: Editing["merged"]; // another document was just merged into this one
  groups: MoveGroup[]; // where a line can be moved to
  onMoveLine: (lineId: string, to: MoveTarget) => void;
  onDocument: (document: ReviewDocument) => void;
  announce: (message: string) => void;
}) {
  const { values } = document;
  const editing = useMemo<Editing>(
    () => ({
      values,
      fields,
      setField: (key, value) => onDocument({ ...document, values: { ...values, [key]: value } }),
      headings: document.headings,
      setHeading: (key, heading) => onDocument({ ...document, headings: { ...document.headings, [key]: heading } }),
      word: (key, fallback) => wordFor(words, document.language, key, fallback),
      unwritten: document.unwritten,
      blended: document.blended,
      setBlended: (key, blend) =>
        onDocument({
          ...document,
          blended: blend ? [...document.blended, key] : document.blended.filter((other) => other !== key),
        }),
      merged,
      moveGroups: groups,
      moveLine: onMoveLine,
      announce,
    }),
    [document, values, fields, words, merged, groups, onMoveLine, onDocument, announce],
  );
  const isEmpty = (field: string) => fieldIsEmpty(values, field);

  return (
    <section
      className="keepsake-document"
      lang={document.language || undefined}
      aria-label={label}
      tabIndex={-1}
      data-document={document.id}
      data-print-skip={printSkipped ? "true" : undefined}
      data-print-alone={printAlone ? "true" : undefined}
    >
      <EditingContext.Provider value={editing}>
        <Layout Text={FieldText} List={FieldList} Sections={FieldSections} Heading={FieldHeading} isEmpty={isEmpty} />
      </EditingContext.Provider>
      {/* The merged document brought no section to mark, so the note goes at the end. */}
      {merged && merged.sectionId === null && <MergedNote undo={merged.undo} />}
    </section>
  );
}

export function KeepsakeScreen({
  Layout,
  fields,
  documents,
  nouns,
  words,
  onChange,
  images,
  printImage = null,
  styleId,
  onStyleChange,
  note,
  save,
  onChooseAnother,
  leaveLabel = "Choose another page",
  focusDocumentId,
  aside,
  joinedIds = [],
}: KeepsakeScreenProps) {
  // The Save button goes away once the page is saved: if it had focus, hand focus to the
  // status line that takes its place, so keyboard users are not left nowhere.
  const saveStatusRef = useRef<HTMLParagraphElement>(null);
  const isSaved = save?.saved ?? false;
  const wasSaved = useRef(isSaved);
  useEffect(() => {
    // Only when the page has just been saved here (not when it opens already saved). Focus
    // is on the page itself only when the element that had it was just removed.
    if (isSaved && !wasSaved.current && document.activeElement === document.body) saveStatusRef.current?.focus();
    wasSaved.current = isSaved;
  }, [isSaved]);

  const headingRef = useRef<HTMLHeadingElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const [announcement, setAnnouncement] = useState("");
  // The document being printed on its own, while the print dialog is open.
  const [printOnly, setPrintOnly] = useState<string | null>(null);
  // Looks only: whether added text is shown in lighter ink, on screen and in print.
  const [markAdditions, setMarkAdditions] = useState(true);
  const several = documents.length > 1;
  const illegibleCount = documents.reduce((count, document) => count + countIllegible(document.values), 0);

  // A document's name on screen: its title, or e.g. "Recipe 2" while it has none.
  const one = nouns.one.charAt(0).toUpperCase() + nouns.one.slice(1);
  const nameOf = (document: ReviewDocument) =>
    documentTitle(fields, document.values) || `${one} ${document.source.position}`;

  function goToDocument(id: string) {
    pageRef.current?.querySelector<HTMLElement>(`[data-document="${id}"]`)?.focus();
  }

  // The last merge, so it can be undone. It only counts while the documents are still
  // exactly as the merge left them: any edit after it makes `canUndo` false.
  const [lastMerge, setLastMerge] = useState<{
    before: ReviewDocument[];
    after: ReviewDocument[];
    intoId: string; // the document that took the other one in
    sectionId: string | null; // where the merged content now starts
  } | null>(null);
  const canUndo = lastMerge !== null && lastMerge.after === documents;
  // A selector for what takes focus once a merge, or its undo, has rendered:
  // the Undo button, or the restored Merge button, in the spot just used.
  const focusNext = useRef<string | null>(null);
  useEffect(() => {
    const selector = focusNext.current;
    if (!selector) return;
    focusNext.current = null;
    pageRef.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [documents]);

  function mergeDocument(index: number) {
    const into = documents[index - 1];
    if (!into) return;
    const after = mergeIntoPrevious(fields, documents, index);
    // The first section the earlier document did not have before is where the merged content starts.
    const sectionIds = (document: ReviewDocument | undefined) =>
      document ? Object.values(document.values).flatMap((value) => asSections(value).map((section) => section.id)) : [];
    const had = sectionIds(into);
    const sectionId = sectionIds(after[index - 1]).find((id) => !had.includes(id)) ?? null;
    setLastMerge({ before: documents, after, intoId: into.id, sectionId });
    focusNext.current = '[data-control="undo-merge"]';
    onChange(after);
    const left = `${after.length} ${after.length === 1 ? nouns.one : nouns.many} on this page.`;
    setAnnouncement(`Merged into ${nameOf(into)}. ${left}`);
  }

  function undoMerge() {
    if (!lastMerge || !canUndo) return;
    const restored = lastMerge.before.find((document) => !lastMerge.after.some((kept) => kept.id === document.id));
    focusNext.current = restored ? `[data-merge="${restored.id}"]` : null;
    onChange(lastMerge.before);
    setLastMerge(null);
    setAnnouncement(`Merge undone. ${lastMerge.before.length} ${nouns.many} on this page.`);
  }

  // Tell keyboard and screen-reader users that the screen has changed. A page opened for
  // one of several documents starts on that document; otherwise on the screen's heading.
  useEffect(() => {
    const chosen =
      focusDocumentId && several
        ? pageRef.current?.querySelector<HTMLElement>(`[data-document="${CSS.escape(focusDocumentId)}"]`)
        : null;
    (chosen ?? headingRef.current)?.focus();
    // Once, when the screen opens.
  }, []);

  // The keepsake is named after its first document, or after the one being printed alone.
  const named = documents.find((document) => document.id === printOnly) ?? documents[0];
  const title = named ? documentTitle(fields, named.values) : "";
  useEffect(() => {
    const previous = document.title;
    if (title) document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);

  // Printing one document alone: once the others are marked as skipped, open the
  // print dialog, and unmark them when it closes.
  useEffect(() => {
    if (printOnly === null) return;
    const done = () => setPrintOnly(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printOnly]);

  // Focus the next text that still contains [illegible], after the one in focus, wrapping round.
  function goToNextIllegible() {
    const flagged = Array.from(
      pageRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea[data-illegible="true"]') ?? [],
    );
    if (flagged.length === 0) return;
    const current = flagged.findIndex((element) => element === document.activeElement);
    const target = flagged[(current + 1) % flagged.length];
    target.focus();
    const match = ILLEGIBLE.exec(target.value);
    if (match) target.setSelectionRange(match.index, match.index + match[0].length);
  }

  return (
    <section className="keepsake-screen" aria-labelledby="keepsake-heading">
      <div className="keepsake-side screen-only">
        <h2 id="keepsake-heading" ref={headingRef} tabIndex={-1}>
          Your keepsake page
        </h2>
        <p className="picker-hint">
          Click any text on the page to fix it against the original.
          {!save && " Nothing is saved: your changes stay in this browser tab."}
        </p>

        {save && (
          <div className="save-panel">
            {save.notice}
            {!save.saved && (
              <button
                type="button"
                className="button button-filled"
                aria-disabled={save.busy}
                data-busy={save.busy || undefined}
                onClick={save.onSave}
              >
                {save.busy ? "Saving…" : "Save to my Heirloom"}
              </button>
            )}
            {/* Announced while saving is the visitor's own action. Once every edit saves by
                itself, "Saving…" and "Saved" stay quiet; only problems are announced. */}
            <p ref={saveStatusRef} className="picker-hint" role={save.saved ? undefined : "status"} tabIndex={-1}>
              {save.status}
            </p>
            {save.error && !save.onReload && (
              <p className="picker-error" role="alert">
                {save.error}{" "}
                {save.onRetry && (
                  <button type="button" className="button button-text" onClick={save.onRetry}>
                    Retry
                  </button>
                )}
              </p>
            )}
            {save.onReload && (
              <p className="picker-error" role="alert">
                This page changed somewhere else. Reload to see the latest.{" "}
                <button type="button" className="button button-text" onClick={save.onReload}>
                  Reload
                </button>
              </p>
            )}
          </div>
        )}

        {aside}

        {several && (
          <nav className="document-list" aria-labelledby="document-list-heading">
            <h3 id="document-list-heading">
              {documents.length} {nouns.many} found on this page
            </h3>
            <p className="picker-hint">
              They are all on this keepsake, in the order they appear on the page. Choose one to go to it.
            </p>
            <ol>
              {documents.map((document) => {
                const name = nameOf(document);
                const flagged = countIllegible(document.values);
                return (
                  <li key={document.id}>
                    <button type="button" className="button button-text" onClick={() => goToDocument(document.id)}>
                      {name}
                    </button>
                    {flagged > 0 && (
                      <span className="picker-hint">
                        {" "}
                        · {flagged} {flagged === 1 ? "place needs" : "places need"} a look
                      </span>
                    )}
                    <button
                      type="button"
                      className="button button-text document-list-print"
                      aria-label={`Print only ${name}`}
                      onClick={() => setPrintOnly(document.id)}
                    >
                      Print this {nouns.one} only
                    </button>

                  </li>
                );
              })}
            </ol>
          </nav>
        )}

        <fieldset className="layout-picker">
          <legend>Layout</legend>
          {KEEPSAKE_STYLES.map((style) => (
            <label key={style.id}>
              <input
                type="radio"
                name="keepsake-style"
                value={style.id}
                checked={style.id === styleId}
                onChange={() => onStyleChange(style.id)}
              />
              {/* A small drawing of the layout: where the original and the text sit. */}
              <span className={`layout-thumb layout-thumb-${style.id}`} aria-hidden="true">
                <span className="layout-thumb-image" />
                <span className="layout-thumb-text" />
              </span>
              <span>
                <strong>{style.label}</strong>
                {style.premium && <span className="chip layout-badge">Premium</span>}
                <span className="picker-hint">{style.description}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <p className={illegibleCount > 0 ? "illegible-helper illegible-helper-flagged" : "illegible-helper"}>
          {illegibleCount > 0 ? (
            <>
              {illegibleCount} {illegibleCount === 1 ? "place needs" : "places need"} a look: the cobbler couldn&apos;t
              read {illegibleCount === 1 ? "it" : "them"} and wrote [illegible].{" "}
              <button type="button" className="button button-text" onClick={goToNextIllegible}>
                Go to next
              </button>
            </>
          ) : (
            "Nothing marked illegible."
          )}
        </p>

        <p className="additions-option">
          <label>
            <input
              type="checkbox"
              checked={markAdditions}
              onChange={(event) => setMarkAdditions(event.target.checked)}
            />{" "}
            Show my additions differently
          </label>
          <span className="picker-hint">
            Anything that isn&apos;t the writer&apos;s own words, such as headings and lines you added, shows and prints
            in lighter ink. To blend a single one in, use its ◐ button.
          </span>
        </p>

        <div className="picker-actions">
          <button type="button" className="button button-tonal" onClick={() => window.print()}>
            {several ? "Print or save the whole page as PDF" : "Print or save as PDF"}
          </button>
          <button type="button" className="button button-text" onClick={onChooseAnother}>
            {leaveLabel}
          </button>
        </div>
        <p className="picker-hint">
          To keep a file, choose &quot;Save as PDF&quot; in the print dialog. For a clean page, turn off &quot;Headers
          and footers&quot; there. Letter and A4 both work.
        </p>
        {note && <p className="picker-hint">{note}</p>}
      </div>

      <article ref={pageRef} className={`keepsake keepsake-style-${styleId}${markAdditions ? " keepsake-additions-marked" : ""}`} aria-label="Keepsake page">
        {/* Always rendered: the original handwriting is part of every keepsake. */}
        <figure className="keepsake-original">
          {images.length > 0 ? (
            <PageGallery
              printOnly={printImage}
              pages={images.map((image, index) => ({
                src: image.url,
                alt:
                  images.length > 1
                    ? `The original handwritten page ${index + 1} of ${images.length}: ${image.name}`
                    : `The original handwritten page: ${image.name}`,
              }))}
            />
          ) : (
            <p className="preview-fallback">This browser can&apos;t show the original page.</p>
          )}
          <figcaption>{images.length > 1 && printImage === null ? "The originals" : "The original"}</figcaption>
        </figure>
        <div className="keepsake-typed">
          {documents.map((document, index) => (
            <Fragment key={document.id}>
            {/* The rule between two documents, with the way to undo a wrong split. Screen only. */}
            {index > 0 && (joinedIds.includes(document.id) || joinedIds.includes(documents[index - 1].id)) && (
              <p className="document-divider screen-only">
                <span>
                  One of these is part of a joined {nouns.one}. To merge them, separate it first.
                </span>
              </p>
            )}
            {index > 0 && !joinedIds.includes(document.id) && !joinedIds.includes(documents[index - 1].id) && (
              <div className="document-divider screen-only">
                <button
                  type="button"
                  className="document-divider-button"
                  data-merge={document.id}
                  aria-label={`Merge ${nameOf(document)} with the ${nouns.one} above, ${nameOf(documents[index - 1])}`}
                  onClick={() => mergeDocument(index)}
                >
                  Merge with the {nouns.one} above
                </button>
              </div>
            )}
            <DocumentSection
              Layout={Layout}
              fields={fields}
              document={document}
              words={words}
              label={several ? nameOf(document) : undefined}
              printSkipped={printOnly !== null && printOnly !== document.id}
              printAlone={printOnly === document.id}
              groups={moveGroups(fields, documents, document.id, (other, current) =>
                current ? `This ${nouns.one}` : nameOf(other),
              )}
              onMoveLine={(lineId, to) => onChange(moveLine(fields, documents, lineId, to, words))}
              merged={
                canUndo && lastMerge.intoId === document.id
                  ? { sectionId: lastMerge.sectionId, undo: undoMerge }
                  : undefined
              }
              onDocument={(changed) =>
                onChange(documents.map((other) => (other.id === changed.id ? changed : other)))
              }
              announce={setAnnouncement}
            />
            </Fragment>
          ))}
        </div>
      </article>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
