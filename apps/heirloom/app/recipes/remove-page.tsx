"use client";

// "Remove" on a kept page that has no recipes yet (waiting, needs a look, or set aside).
// 1. Ask first, saying the photo goes too.
// 2. DELETE /api/library/pages/<id>. The server checks the owner.
// 3. On success, move focus to the page heading (this button is about to disappear) and
//    re-read the list on the server. A 404 means it is already gone: treated the same.
// 4. If it didn't work, say so (role="alert"): beside the button, or, when the button sits
//    in a row's "More" menu, through `onProblem`, so the row itself can show the line and
//    it stays once the menu is closed.
import { useRouter } from "next/navigation";
import { useState } from "react";
import { readError } from "../../lib/read-error";

type RemovePageProps = {
  pageId: string;
  focusAfter: string; // id of the element that takes focus once the page is removed
  // Given: the caller shows the line (null clears it) and none is shown here.
  onProblem?: (message: string | null) => void;
};

const NOT_REMOVED = "It couldn't be removed just now. Please try again.";

export function RemovePage({ pageId, focusAfter, onProblem }: RemovePageProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [ownProblem, setOwnProblem] = useState<string | null>(null);
  const setProblem = onProblem ?? setOwnProblem;
  const problem = onProblem ? null : ownProblem;

  async function handleRemove() {
    if (busy) return; // ignore repeat presses while a request runs
    if (!window.confirm("Remove this page? Its photo will be removed too. This can't be undone.")) return;

    setBusy(true);
    setProblem(null);
    try {
      const response = await fetch(`/api/library/pages/${pageId}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        setProblem(await readError(response, NOT_REMOVED));
        if (response.status === 401 || response.status === 409) router.refresh(); // signed out, or read meanwhile
        return;
      }
      document.getElementById(focusAfter)?.focus();
      router.refresh();
    } catch {
      setProblem(NOT_REMOVED);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="button button-text button-danger"
        aria-disabled={busy}
        data-busy={busy || undefined}
        onClick={handleRemove}
      >
        {busy ? "Removing…" : "Remove"}
      </button>
      {problem && (
        <span className="picker-error" role="alert">
          {problem}
        </span>
      )}
    </>
  );
}
