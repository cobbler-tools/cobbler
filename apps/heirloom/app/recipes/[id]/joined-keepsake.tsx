"use client";

// A joined document on the keepsake screen: one written over several pages, shown as one.
// Template-agnostic. Every part stays its own row; nothing is stored about this view.
// 1. Rebuild each page as a page opened alone does (saved-keepsake.tsx): every document
//    saved from it, with the page's version. Pages are kept by page id, each once, however
//    many parts of the document a page holds.
// 2. Compose the parts into the one document shown (lib/joined.ts): one title, one
//    continuous text, markers like "(suite)" left out.
// 3. On an edit, split it back into the parts and update the pages that changed. What is
//    shown is the edited document itself; it is not rebuilt from the parts.
// 4. Auto-save, one per page (use-auto-save.ts), each with its own version. A save still
//    sends every document of its page. The status line is the worst of them.
//    - When text moved from one page to another, the page that received it is saved
//      first. The page that gave it up waits until that has gone through, so a save that
//      doesn't leaves the text in both rows, never in neither.
//    - Once any page has changed somewhere else, nothing more is saved from this tab.
// 5. Layout: shown in the first part's stored layout. A page is only saved for its layout
//    once the visitor picks one; the pick is then saved to every page.
// 6. "Separate them" is in the sidebar, once nothing is unsaved. After it the screen is
//    read again from the server.
// 7. Every page's original is shown (page-gallery.tsx) and printed.
// 8. "Print page 2 only": while the print dialog is open, the screen shows that page's
//    original and only the text saved from it, under the document's title. That view is
//    for reading only: an edit made to it goes nowhere, and nothing is saved from it.
//    When the dialog closes the whole document is back.
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { allMarkers } from "../../../lib/continuity";
import { composeOnly, composeParts, splitParts, type Joined } from "../../../lib/joined";
import type { KeepsakeStyleId } from "../../../lib/keepsake-styles";
import type { JoinedDocumentData } from "../../../lib/library";
import { documentTitle, type ReviewDocument } from "../../../lib/review";
import { getTemplate } from "../../../lib/templates";
import { KeepsakeScreen } from "../../keepsake-screen";
import { savedPageControls, useAutoSave, useLeaveWarning, type AutoSave, type SavedPage } from "../../use-auto-save";
import { JoinedControls } from "../continuation";
import { toSavedPage } from "./saved-keepsake";

type Report = Pick<AutoSave, "state" | "error">;

// One page's auto-save. Renders nothing.
function PageSaver({
  saved,
  documents,
  styleId,
  hold,
  onSaved,
  onReport,
  retries,
}: {
  saved: SavedPage;
  documents: ReviewDocument[];
  styleId: KeepsakeStyleId;
  hold: boolean; // wait: show this page as it was last saved, so nothing is sent
  onSaved: (page: SavedPage) => void;
  onReport: (pageId: string, report: Report) => void;
  retries: React.RefObject<Record<string, () => void>>;
}) {
  const autoSave = useAutoSave(saved, hold ? saved.documents : documents, hold ? saved.styleId : styleId, onSaved);
  const { state, error, retry } = autoSave;
  const { pageId } = saved;
  useEffect(() => onReport(pageId, { state, error }), [pageId, state, error, onReport]);
  useEffect(() => {
    retries.current[pageId] = retry;
  });
  return null;
}

export function JoinedKeepsake({ data }: { data: JoinedDocumentData }) {
  const router = useRouter();
  const template = getTemplate(data.pages[0]?.template ?? "");
  const fields = template?.fields ?? [];
  const pageIds = data.pages.map((page) => page.pageId);

  // What the library holds for each page, as far as this tab knows; then what is on screen.
  const [saved, setSaved] = useState<Record<string, SavedPage>>(() =>
    Object.fromEntries(data.pages.map((page) => [page.pageId, toSavedPage(page)])),
  );
  const [current, setCurrent] = useState<Record<string, ReviewDocument[]>>(() =>
    Object.fromEntries(Object.entries(saved).map(([pageId, page]) => [pageId, page.documents])),
  );
  // The layout the visitor picked here, if any.
  const [picked, setPicked] = useState<KeepsakeStyleId | null>(null);
  const styleOf = (pageId: string) => picked ?? saved[pageId].styleId;

  // The parts as they are now, in order. Null if one is not where it should be.
  const partsIn = (pages: Record<string, ReviewDocument[]>): ReviewDocument[] | null => {
    const parts = data.parts.map((part) => pages[part.pageId]?.find((document) => document.id === part.recipeId));
    return parts.every((part) => part !== undefined) ? (parts as ReviewDocument[]) : null;
  };
  const [joined, setJoined] = useState<Joined | null>(() => {
    const parts = partsIn(current);
    return parts && template ? composeParts(fields, parts, allMarkers(template.continuation)) : null;
  });

  // Pages that gave text to another page: each waits for the pages listed to be saved.
  const [waits, setWaits] = useState<Record<string, string[]>>({});
  const [reports, setReports] = useState<Record<string, Report>>({});
  const retries = useRef<Record<string, () => void>>({});
  const onReport = useCallback(
    (pageId: string, report: Report) => setReports((known) => ({ ...known, [pageId]: report })),
    [],
  );
  const onSaved = useCallback((page: SavedPage) => setSaved((known) => ({ ...known, [page.pageId]: page })), []);

  const textUnsaved = (pageId: string) => saved[pageId].documents !== current[pageId];
  const states = pageIds.map((pageId) => reports[pageId]?.state ?? "idle");
  const stopped = states.includes("conflict");
  const autoSave: AutoSave = {
    unsaved: pageIds.some((pageId) => textUnsaved(pageId) || saved[pageId].styleId !== styleOf(pageId)),
    state: stopped ? "conflict" : states.includes("failed") ? "failed" : "idle",
    error: pageIds.map((pageId) => (reports[pageId]?.state === "failed" ? reports[pageId].error : null)).find(Boolean) ?? null,
    retry: () => {
      for (const pageId of pageIds) if (reports[pageId]?.state === "failed") retries.current[pageId]?.();
    },
  };
  const losing = autoSave.unsaved && !stopped;
  useLeaveWarning(losing);

  // The page being printed on its own (its place among the pages), while the print dialog is open.
  const [printing, setPrinting] = useState<number | null>(null);
  useEffect(() => {
    if (printing === null) return;
    const done = () => setPrinting(null);
    window.addEventListener("afterprint", done);
    window.print();
    return () => window.removeEventListener("afterprint", done);
  }, [printing]);

  if (!template || !joined) {
    return (
      <section className="picker" aria-label="Saved keepsake">
        <p role="alert">
          These pages can&apos;t be shown as one just now. You can separate them from My recipes and open each page.
        </p>
      </section>
    );
  }

  function change([edited]: ReviewDocument[]) {
    const parts = partsIn(current);
    if (!joined || !parts || !edited) return;
    const result = splitParts(fields, parts, joined, edited);
    setJoined({ document: edited, plan: result.plan });

    const next = { ...current };
    data.parts.forEach((part, at) => {
      if (result.parts[at] === parts[at]) return;
      next[part.pageId] = next[part.pageId].map((document) => (document.id === part.recipeId ? result.parts[at] : document));
    });
    setCurrent(next);

    if (result.moved.length === 0) return;
    // Keep only the waits that still mattered before this edit (their receiver was not
    // yet saved), then add the new ones. If the page that now
    // receives is itself waiting for the page that gives, neither order is safe for both
    // moves: the earlier wait stands.
    const still: Record<string, string[]> = {};
    for (const [giver, receivers] of Object.entries(waits)) {
      const unsaved = receivers.filter((pageId) => saved[pageId].documents !== current[pageId]);
      if (unsaved.length > 0) still[giver] = unsaved;
    }
    for (const move of result.moved) {
      const giver = data.parts[move.from].pageId;
      const receiver = data.parts[move.to].pageId;
      if (giver === receiver || still[receiver]?.includes(giver) || still[giver]?.includes(receiver)) continue;
      still[giver] = [...(still[giver] ?? []), receiver];
    }
    setWaits(still);
  }

  function leave() {
    if (losing && !window.confirm("Your latest changes aren't saved yet and will be lost. Leave anyway?")) return;
    router.push("/recipes");
  }

  const nouns = template.multiple ?? { one: "document", many: "documents" };
  const firstPage = data.pages[0];
  const title = documentTitle(fields, joined.document.values) || `Untitled ${nouns.one}`;

  // Only that page's text, as it is on screen now. If it can't be put together, the whole document prints.
  const printParts = printing === null ? null : partsIn(current);
  const printed =
    printing !== null && printParts
      ? composeOnly(fields, printParts, allMarkers(template.continuation), (at) => data.parts[at].pageId === pageIds[printing])
      : null;

  return (
    <section className="picker" aria-label="Saved keepsake">
      {pageIds.map((pageId) => (
        <PageSaver
          key={pageId}
          saved={saved[pageId]}
          documents={current[pageId]}
          styleId={styleOf(pageId)}
          hold={stopped || (waits[pageId] ?? []).some(textUnsaved)}
          onSaved={onSaved}
          onReport={onReport}
          retries={retries}
        />
      ))}
      <KeepsakeScreen
        Layout={template.Layout}
        fields={fields}
        documents={[printed ?? joined.document]}
        nouns={nouns}
        words={template.words}
        onChange={printed ? () => {} : change}
        printImage={printed ? printing : null}
        images={data.pages.map((page) => ({
          url: `/api/library/pages/${page.pageId}/image`,
          name: page.imageName || "saved page",
        }))}
        styleId={picked ?? saved[firstPage.pageId].styleId}
        onStyleChange={setPicked}
        save={{
          saved: true,
          busy: false,
          onSave: () => {},
          ...savedPageControls(autoSave, () => window.location.reload()),
        }}
        aside={
          <div className="save-panel">
            <p className="picker-hint">
              {pageIds.length} pages, joined. {losing && "They can be separated once your changes are saved."}
            </p>
            <JoinedControls
              joined={{
                firstId: data.parts[0].recipeId,
                partIds: data.parts.map((part) => part.recipeId),
                title,
                atPageId: firstPage.pageId,
                savedAt: "",
                pageIds,
              }}
              undoId={null}
              focusAfter="keepsake-heading"
              announce={() => {}}
              wait={losing}
            />
            <div className="picker-actions" role="group" aria-label="Print one page on its own">
              {pageIds.map((pageId, at) => (
                <button key={pageId} type="button" className="button button-text" onClick={() => setPrinting(at)}>
                  Print page {at + 1} only
                </button>
              ))}
            </div>
          </div>
        }
        onChooseAnother={leave}
        leaveLabel="Back to my recipes"
      />
    </section>
  );
}
