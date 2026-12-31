"use client";

// Auto-save for a page that is already in the library.
// 1. Once a page is saved, any change to its documents or layout is sent 1.5 s after the
//    last change, to PUT /api/library/pages/<id>/recipes.
// 2. One request at a time. Each carries the page version from the previous answer, and the
//    answer carries the next one.
// 3. A failed save stops there and offers Retry; a further edit also tries again.
// 4. 409 (or the page is gone): a newer version was saved somewhere else. Auto-save stops
//    for good in this tab: nothing more is sent.
import { useEffect, useRef, useState } from "react";
import type { KeepsakeStyleId } from "../lib/keepsake-styles";
import { readError } from "../lib/read-error";
import { toSavedFields, type ReviewDocument } from "../lib/review";

const DELAY_MS = 1500;

// A page as it is in the library. `documents` and `styleId` are exactly what was last
// saved: while the screen still shows those same values, nothing is unsaved.
export type SavedPage = {
  pageId: string;
  version: number; // goes up with every save, so two tabs can't silently overwrite each other
  recipeIds: Record<string, string>; // a document's id in this tab → its id in the library
  documents: ReviewDocument[];
  styleId: KeepsakeStyleId;
};

// The ids in the server's answer, matched to the documents sent: null if the shape is wrong.
export function readRecipeIds(recipeIds: unknown, sent: ReviewDocument[]): Record<string, string> | null {
  if (!Array.isArray(recipeIds) || recipeIds.length !== sent.length) return null;
  if (recipeIds.some((id) => typeof id !== "string")) return null;
  return Object.fromEntries(sent.map((document, index) => [document.id, recipeIds[index] as string]));
}

// Warn before a refresh or tab close while `active` (something would be lost).
export function useLeaveWarning(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ""; // older browsers need this to show the warning
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [active]);
}

export type AutoSave = {
  unsaved: boolean; // the screen shows something the library does not have
  state: "idle" | "saving" | "failed" | "conflict";
  error: string | null; // why the last save failed
  retry: () => void;
};

export function useAutoSave(
  saved: SavedPage | null,
  documents: ReviewDocument[] | null,
  styleId: KeepsakeStyleId,
  onSaved: (page: SavedPage) => void,
): AutoSave {
  const [state, setState] = useState<AutoSave["state"]>("idle");
  const [error, setError] = useState<string | null>(null);
  // What the last failed save tried to send, so the same content is not sent again by
  // itself: only Retry or a further edit tries again.
  const [failed, setFailed] = useState<{ documents: ReviewDocument[]; styleId: KeepsakeStyleId } | null>(null);
  const requestRef = useRef<AbortController | null>(null);
  const pageId = saved?.pageId ?? null;

  const unsaved =
    saved !== null && documents !== null && (saved.documents !== documents || saved.styleId !== styleId);

  // A different page (or none): drop any running request and start clean.
  useEffect(() => {
    setState("idle");
    setError(null);
    setFailed(null);
    return () => {
      requestRef.current?.abort();
      requestRef.current = null;
    };
  }, [pageId]);

  async function send(page: SavedPage, sentDocuments: ReviewDocument[], sentStyle: KeepsakeStyleId) {
    if (requestRef.current) return; // one request at a time
    const controller = new AbortController();
    requestRef.current = controller;
    setState("saving");
    setError(null);
    setFailed(null);

    const fail = (message: string) => {
      setState("failed");
      setError(message);
      setFailed({ documents: sentDocuments, styleId: sentStyle });
    };

    try {
      const response = await fetch(`/api/library/pages/${page.pageId}/recipes`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        signal: controller.signal,
        body: JSON.stringify({
          version: page.version,
          layout: sentStyle,
          recipes: sentDocuments.map((document) => ({
            id: page.recipeIds[document.id] ?? null, // null: not in the library yet
            language: document.language,
            fields: toSavedFields(document),
          })),
        }),
      });

      if (response.status === 409 || response.status === 404) {
        setState("conflict");
        return;
      }
      if (!response.ok) {
        fail(await readError(response, "Couldn't save."));
        return;
      }
      const data: unknown = await response.json();
      const answer = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
      const recipeIds = readRecipeIds(answer.recipeIds, sentDocuments);
      if (typeof answer.version !== "number" || !recipeIds) {
        // The save may have gone through, so this tab no longer knows the page's version.
        setState("conflict");
        return;
      }
      setState("idle");
      onSaved({ pageId: page.pageId, version: answer.version, recipeIds, documents: sentDocuments, styleId: sentStyle });
    } catch {
      if (controller.signal.aborted) return; // the page was closed or replaced
      fail("Couldn't save. Check your connection.");
    } finally {
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  // Send 1.5 s after the last change. Runs again after each save (`saved` changes), so
  // edits made while a request was running go out next.
  const alreadyFailed = failed !== null && failed.documents === documents && failed.styleId === styleId;
  useEffect(() => {
    if (!saved || !documents || !unsaved || alreadyFailed) return;
    if (state === "saving" || state === "conflict") return;
    const timer = window.setTimeout(() => void send(saved, documents, styleId), DELAY_MS);
    return () => window.clearTimeout(timer);
    // `send` is recreated on every render; the values it uses are all listed here.
  }, [saved, documents, styleId, unsaved, alreadyFailed, state]);

  return {
    unsaved,
    state,
    error,
    retry: () => {
      if (saved && documents && state === "failed") void send(saved, documents, styleId);
    },
  };
}

// What the keepsake screen shows for a page that is in the library: the quiet status line,
// Retry after a failed save, and the reload notice after a conflict.
export function savedPageControls(autoSave: AutoSave, onReload: () => void) {
  const status =
    autoSave.state === "conflict"
      ? "Changes are no longer being saved from this tab."
      : autoSave.state === "failed"
        ? "Couldn't save."
        : autoSave.unsaved
          ? "Saving…"
          : "Saved to your Heirloom.";
  return {
    status,
    error: autoSave.error,
    onRetry: autoSave.state === "failed" ? autoSave.retry : undefined,
    onReload: autoSave.state === "conflict" ? onReload : undefined,
  };
}
