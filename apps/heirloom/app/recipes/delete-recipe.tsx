"use client";

// "Delete" on one row of "My recipes".
// 1. Ask first, naming the recipe and saying when the original image will go too
//    (when it is the last one saved from its page), and that the pages it is joined with,
//    if any, are kept.
// 2. DELETE /api/library/recipes/<id>. The server checks the owner.
// 3. On success, move focus to the page heading (this button is about to disappear) and
//    re-read the list on the server. A 404 means it is already gone: treated the same.
// 4. On failure, say so beside the button (role="alert").
import { useRouter } from "next/navigation";
import { useState } from "react";
import { readError } from "../../lib/read-error";

type DeleteRecipeProps = {
  recipeId: string;
  name: string; // as shown in the list
  noun: string; // what the template calls one, e.g. "recipe"
  lastOnPage: boolean; // deleting it also deletes the page and its original image
  joined: boolean; // it is one part of a document joined over several pages
  focusAfter: string; // id of the element that takes focus once it is deleted
};

export function DeleteRecipe({ recipeId, name, noun, lastOnPage, joined, focusAfter }: DeleteRecipeProps) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleDelete() {
    if (busy) return; // ignore repeat presses while a request runs
    const consequence = lastOnPage
      ? ` It is the last ${noun} saved from its page, so the original image will be deleted too.`
      : " The original image stays, with the page's other saved items.";
    // Only this part goes: the server takes it out of the joined document first.
    const others = joined ? " The pages it is joined with are kept." : "";
    if (!window.confirm(`Delete "${name}"?${consequence}${others} This can't be undone.`)) return;

    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/library/recipes/${recipeId}`, { method: "DELETE" });
      if (!response.ok && response.status !== 404) {
        setError(await readError(response, "It couldn't be deleted. Please try again."));
        if (response.status === 401) router.refresh(); // the sign-in has ended: bring the gate back
        return;
      }
      document.getElementById(focusAfter)?.focus();
      router.refresh();
    } catch {
      setError("It couldn't be deleted. Check your connection and try again.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      <button
        type="button"
        className="button button-text button-danger page-card-delete"
        aria-label={`Delete ${name}`}
        aria-disabled={busy}
        data-busy={busy || undefined}
        onClick={handleDelete}
      >
        {busy ? "Deleting…" : "Delete"}
      </button>
      {error && (
        <span className="picker-error" role="alert">
          {" "}
          {error}
        </span>
      )}
    </>
  );
}
