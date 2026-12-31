"use client";

// Upload and transcribe steps of the core pipeline, as seen in the browser. Template-agnostic.
// 1. Show a real <label> + <input type="file"> limited to page image types.
// 2. On change, re-check the type and size ourselves: `accept` is only a hint.
// 3. Make an object URL for the chosen file and revoke it when it is replaced or removed.
// 4. Show the preview with the file name and size.
// 5. Signed-in visitors get "Transcribe", which posts the page to /api/transcribe and then
//    opens the keepsake screen, where the text is checked and fixed on the finished page.
//    Everyone else gets the email gate in its place.
// 5b. On the keepsake screen, "Save to my Heirloom" posts the page image, the layout and the
//     documents as edited to /api/library/pages. The answer carries the saved page's id and
//     version and each document's id in the library. A quiet status line says where things stand.
// 5c. From then on every change is saved by itself (see use-auto-save.ts). If the page was
//     changed in another tab or on another device, saving stops and the visitor is told to reload.
// 5d. Duplicate pages: both routes answer 409 when the visitor has already saved exactly this
//     image. The notice offers "Open the saved one", or to go ahead anyway.
// 6b. While a transcription runs or the keepsake holds anything unsaved, warn before the tab is
//     refreshed or closed.
// 6c. The edited documents (a page may hold several) and the chosen layout live here, so nothing
//     is lost when the layout changes. Each document records the page it came from.
// 6. "Remove" cancels any request, clears everything and returns focus to the input.
// 7. Announce errors (role="alert") and progress (aria-live).
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { DEFAULT_KEEPSAKE_STYLE, type KeepsakeStyleId } from "../lib/keepsake-styles";
import { isPlan, type Plan } from "../lib/limits";
import { toReviewDocuments, toSavedFields, type ReviewDocument } from "../lib/review";
import { getTemplate } from "../lib/templates";
import { EmailGate } from "./email-gate";
import { KeepsakeScreen } from "./keepsake-screen";
import { LocalDate } from "./recipes/local-date";
import { readRecipeIds, savedPageControls, useAutoSave, useLeaveWarning, type SavedPage } from "./use-auto-save";
import {
  ACCEPTED_PAGE_EXTENSIONS,
  ACCEPTED_PAGE_TYPES,
  MAX_PAGE_BYTES,
  MAX_PAGE_LABEL,
  PAGE_TYPES_LABEL,
} from "../lib/pages";

const ACCEPT = [...ACCEPTED_PAGE_TYPES, ...ACCEPTED_PAGE_EXTENSIONS].join(",");

// Some files report an empty MIME type, so fall back to the extension.
function isAcceptedPage(file: File): boolean {
  if (file.type) return (ACCEPTED_PAGE_TYPES as readonly string[]).includes(file.type);
  const name = file.name.toLowerCase();
  return ACCEPTED_PAGE_EXTENSIONS.some((extension) => name.endsWith(extension));
}

function readableSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

// What the visitor has left today, as the server reported it after a transcription.
// For display only: the server decides the plan and enforces its limit.
type Usage = { plan: Plan; left: number | null }; // left: null = no per-person limit

function usageText({ plan, left }: Usage): string {
  const name = plan.charAt(0).toUpperCase() + plan.slice(1); // "Comped", "Dev"
  if (left === null) return `${name}: unlimited.`;
  if (plan !== "free") return `${name}: ${left} left today.`;
  if (left === 0) return "That was your last free page for today.";
  return `${left} free ${left === 1 ? "page" : "pages"} left today.`;
}

// Read the usage from the server's answer. An unrecognised plan is shown as free.
function readUsage(data: unknown): Usage | null {
  if (typeof data !== "object" || data === null) return null;
  const { plan, freePagesLeft } = data as Record<string, unknown>;
  const shown: Plan = isPlan(plan) ? plan : "free";
  if (typeof freePagesLeft === "number") return { plan: shown, left: freePagesLeft };
  return freePagesLeft === null && isPlan(plan) ? { plan, left: null } : null;
}

// The server's word that this exact image is already in the visitor's library.
type Duplicate = { recipeId: string; savedAt: string };

function readDuplicate(data: unknown): Duplicate | null {
  if (typeof data !== "object" || data === null || !("duplicate" in data)) return null;
  const duplicate = data.duplicate;
  if (typeof duplicate !== "object" || duplicate === null) return null;
  const { recipeId, savedAt } = duplicate as Record<string, unknown>;
  if (typeof recipeId !== "string" || !/^[0-9a-f-]{36}$/.test(recipeId)) return null;
  if (typeof savedAt !== "string" || Number.isNaN(Date.parse(savedAt))) return null;
  return { recipeId, savedAt };
}

// A failed response's JSON body, or null. Read once: the duplicate notice and the error
// text both come from it.
async function readBody(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return null;
  }
}

function errorText(data: unknown, fallback: string): string {
  return typeof data === "object" && data !== null && "error" in data && typeof data.error === "string"
    ? data.error
    : fallback;
}

// "You've already saved this page": takes focus when it appears, so it is read out and the
// two choices are next in the tab order.
function DuplicateNotice({
  duplicate,
  actionLabel,
  onAction,
  onOpen,
}: {
  duplicate: Duplicate;
  actionLabel: string; // going ahead anyway, e.g. "Transcribe again anyway"
  onAction: () => void;
  onOpen: (event: React.MouseEvent) => void; // may cancel the navigation
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => ref.current?.focus(), []);
  return (
    <div ref={ref} className="duplicate-notice screen-only" role="group" aria-label="Already saved" tabIndex={-1}>
      <p>
        You&apos;ve already saved this page on <LocalDate iso={duplicate.savedAt} />.
      </p>
      <div className="picker-actions">
        <Link className="button button-tonal" href={`/recipes/${duplicate.recipeId}`} onClick={onOpen}>
          Open the saved one
        </Link>
        <button type="button" className="button button-text" onClick={onAction}>
          {actionLabel}
        </button>
      </div>
    </div>
  );
}

type PagePickerProps = {
  templateId: string; // looked up in the template registry for its fields and layout
  signedInAs: string | null; // the visitor's verified email, if they are signed in
};

export function PagePicker({ templateId, signedInAs }: PagePickerProps) {
  const template = getTemplate(templateId);
  const fields = template?.fields ?? [];
  // What the template calls its documents, for a page that holds several.
  const nouns = template?.multiple ?? { one: "document", many: "documents" };
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const saveRequestRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  // The documents found on the page, as the visitor edits them on the keepsake page.
  const [review, setReview] = useState<ReviewDocument[] | null>(null);
  const [edited, setEdited] = useState(false);
  // The page layout last chosen.
  const [styleId, setStyleId] = useState<KeepsakeStyleId>(DEFAULT_KEEPSAKE_STYLE);
  const [usage, setUsage] = useState<Usage | null>(null);
  const focusInputNext = useRef(false);
  // Saving to the library.
  const [saved, setSaved] = useState<SavedPage | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  // Set when the server says this image is already saved, and at which step it said so.
  const [duplicate, setDuplicate] = useState<(Duplicate & { at: "transcribe" | "save" }) | null>(null);
  // Once the page is saved, later changes are sent by themselves.
  const autoSave = useAutoSave(saved, review, styleId, setSaved);
  // Something on the keepsake is not in the library: it was never saved, or has changed since.
  const unsaved = review !== null && (saved === null || autoSave.unsaved);

  // Warn before a refresh or tab close would lose a running transcription or unsaved work.
  // Not after a conflict: nothing more can be saved from this tab, and the visitor has been
  // told to reload.
  useLeaveWarning(transcribing || (unsaved && autoSave.state !== "conflict"));

  // The file input is hidden during review; focus it once it is back.
  useEffect(() => {
    if (review === null && focusInputNext.current) {
      focusInputNext.current = false;
      inputRef.current?.focus();
    }
  }, [review]);

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
    };
  }, [file]);

  // Cancel a request that is still running if the picker goes away.
  useEffect(
    () => () => {
      requestRef.current?.abort();
      saveRequestRef.current?.abort();
    },
    [],
  );

  function clearInput() {
    if (inputRef.current) inputRef.current.value = "";
  }

  // Drop any running request and its result: they belong to the previous page.
  function resetTranscription() {
    requestRef.current?.abort();
    requestRef.current = null;
    saveRequestRef.current?.abort();
    saveRequestRef.current = null;
    setTranscribing(false);
    setReview(null);
    setEdited(false);
    setUsage(null);
    setSaved(null);
    setSaving(false);
    setSaveError(null);
    setDuplicate(null);
  }

  // Unsaved edits live only in this tab, so ask before throwing them away.
  function okToDiscard(): boolean {
    if (saved) {
      return !unsaved || window.confirm("Your latest changes aren't saved and will be lost. Continue?");
    }
    if (!review || !edited) return true;
    return window.confirm("Your changes to this transcription aren't saved and will be lost. Continue?");
  }

  function reject(message: string) {
    resetTranscription();
    setFile(null);
    setStatus("");
    setError(message);
    clearInput();
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    if (!chosen) return; // dialog cancelled: keep the current page

    setPreviewFailed(false);
    if (!isAcceptedPage(chosen)) {
      reject(`"${chosen.name}" isn't a supported image. Choose a ${PAGE_TYPES_LABEL} file.`);
      return;
    }
    if (chosen.size > MAX_PAGE_BYTES) {
      reject(`"${chosen.name}" is too large (${readableSize(chosen.size)}). The limit is ${MAX_PAGE_LABEL}.`);
      return;
    }
    resetTranscription();
    setError(null);
    setFile(chosen);
    setStatus(`Selected: ${chosen.name}`);
  }

  function handleRemove() {
    if (!okToDiscard()) return;
    focusInputNext.current = review !== null; // hidden during review: focus it after it reappears
    resetTranscription();
    setFile(null);
    setPreviewFailed(false);
    setError(null);
    setStatus("Page removed.");
    clearInput();
    inputRef.current?.focus();
  }

  // `again`: the visitor chose "Transcribe again anyway", so the server skips its duplicate check.
  async function handleTranscribe(again: boolean) {
    if (!file || transcribing) return; // ignore repeat presses while a request runs
    setDuplicate(null);

    const controller = new AbortController();
    requestRef.current = controller;
    setTranscribing(true);
    setError(null);
    setStatus("Transcribing…");

    try {
      const body = new FormData();
      body.append("page", file);
      body.append("template", templateId);
      if (again) body.append("again", "1");
      const response = await fetch("/api/transcribe", { method: "POST", body, signal: controller.signal });

      if (!response.ok) {
        const failure = await readBody(response);
        const already = response.status === 409 ? readDuplicate(failure) : null;
        setStatus("");
        if (already) {
          setDuplicate({ ...already, at: "transcribe" }); // nothing was transcribed and no free page used
          return;
        }
        setError(errorText(failure, "The page couldn't be transcribed. Please try again."));
        if (response.status === 401) router.refresh(); // the sign-in has ended: bring the gate back
        return;
      }
      const data: unknown = await response.json();
      const left = readUsage(data);
      const found =
        typeof data === "object" && data !== null && "documents" in data && Array.isArray(data.documents)
          ? (data.documents as unknown[])
          : [];
      // Nothing is stored yet, so the page gets its id here; every document found on it carries it.
      const documents = toReviewDocuments(
        fields,
        found.length > 0 ? found : [null],
        crypto.randomUUID(),
        template?.words,
      );
      setReview(documents);
      setEdited(false);
      setUsage(left);
      const foundText =
        documents.length > 1 ? ` ${documents.length} ${nouns.many} found on this page.` : "";
      setStatus(`Transcription ready to check.${foundText}${left === null ? "" : ` ${usageText(left)}`}`);
    } catch {
      if (controller.signal.aborted) return; // removed or replaced: nothing to report
      setError("The page couldn't be sent. Check your connection and try again.");
      setStatus("");
    } finally {
      if (requestRef.current === controller) {
        requestRef.current = null;
        setTranscribing(false);
      }
    }
  }

  // `copy`: the visitor chose "Save as a new copy", so the server skips its duplicate check.
  async function handleSave(copy: boolean) {
    if (!file || !review || saved || saving) return; // ignore repeat presses while a save runs
    setDuplicate(null);

    // Exactly what is sent, so later edits made while the request runs still count as unsaved.
    const sentDocuments = review;
    const sentStyle = styleId;
    const controller = new AbortController();
    saveRequestRef.current = controller;
    setSaving(true);
    setSaveError(null);

    try {
      const body = new FormData();
      body.append("page", file);
      body.append("template", templateId);
      body.append("layout", sentStyle);
      body.append(
        "recipes",
        JSON.stringify(
          sentDocuments.map((document) => ({ language: document.language, fields: toSavedFields(document) })),
        ),
      );
      if (copy) body.append("copy", "1");
      const response = await fetch("/api/library/pages", { method: "POST", body, signal: controller.signal });

      if (!response.ok) {
        const failure = await readBody(response);
        const already = response.status === 409 ? readDuplicate(failure) : null;
        if (already) {
          setDuplicate({ ...already, at: "save" }); // nothing was saved
          return;
        }
        setSaveError(errorText(failure, "The page couldn't be saved. Please try again."));
        if (response.status === 401) router.refresh(); // the sign-in has ended: bring the gate back
        return;
      }
      const data: unknown = await response.json();
      const answer = typeof data === "object" && data !== null ? (data as Record<string, unknown>) : {};
      const recipeIds = readRecipeIds(answer.recipeIds, sentDocuments);
      if (typeof answer.pageId !== "string" || typeof answer.version !== "number" || !recipeIds) {
        setSaveError("The page may not have been saved: the answer couldn't be read. Please try again later.");
        return;
      }
      setSaved({
        pageId: answer.pageId,
        version: answer.version,
        recipeIds,
        documents: sentDocuments,
        styleId: sentStyle,
      });
    } catch {
      if (controller.signal.aborted) return; // removed or replaced: nothing to report
      setSaveError("The page couldn't be sent. Check your connection and try again.");
    } finally {
      if (saveRequestRef.current === controller) {
        saveRequestRef.current = null;
        setSaving(false);
      }
    }
  }

  // After a conflict, "Reload" opens the page as it now is in the library.
  function openSavedPage() {
    const recipeId = saved && review ? review.map((document) => saved.recipeIds[document.id]).find(Boolean) : undefined;
    window.location.assign(recipeId ? `/recipes/${recipeId}` : "/recipes");
  }

  async function handleSignOut() {
    if (!okToDiscard()) return;
    resetTranscription();
    setError(null);
    try {
      await fetch("/api/auth/sign-out", { method: "POST" });
      setStatus("Signed out.");
    } catch {
      setError("Signing out didn't work. Check your connection and try again.");
    }
    router.refresh(); // re-read the session on the server
  }

  return (
    <section className="picker" aria-labelledby="picker-heading">
      <h2 id="picker-heading" className="screen-only">
        Upload a page
      </h2>

      {signedInAs && (
        <p className="picker-account screen-only">
          Signed in as {signedInAs}.{" "}
          <button type="button" className="button button-text" onClick={handleSignOut}>
            Sign out
          </button>
        </p>
      )}

      {/* Hidden while a transcription is being reviewed, so a new file can't silently replace it. */}
      <div hidden={review !== null}>
        <label htmlFor="page-file">Choose a handwritten page</label>
        <p id="page-file-hint" className="picker-hint">
          A photo or scan: {PAGE_TYPES_LABEL}, up to {MAX_PAGE_LABEL}.
        </p>
        <input
          ref={inputRef}
          id="page-file"
          type="file"
          accept={ACCEPT}
          aria-describedby="page-file-hint"
          onChange={handleChange}
        />
      </div>

      {error && (
        <p className="picker-error screen-only" role="alert">
          {error}
        </p>
      )}

      <p className="visually-hidden" aria-live="polite">
        {status}
      </p>

      {file && !review && (
        <figure className="preview">
          {previewFailed ? (
            <p className="preview-fallback">This browser can&apos;t preview this image, but your page is selected.</p>
          ) : (
            previewUrl && (
              // A local object URL: next/image adds nothing here.
              <img src={previewUrl} alt={`Preview of ${file.name}`} onError={() => setPreviewFailed(true)} />
            )
          )}
          <figcaption>
            {file.name} · {readableSize(file.size)}
          </figcaption>
          <div className="picker-actions">
            {signedInAs && (
              <button type="button" className="button button-filled" onClick={() => handleTranscribe(false)} aria-disabled={transcribing} data-busy={transcribing || undefined}>
                {transcribing ? "Transcribing…" : "Transcribe"}
              </button>
            )}
            <button type="button" className="button button-tonal" onClick={handleRemove}>
              Remove and choose another
            </button>
          </div>
        </figure>
      )}

      {file && !review && duplicate?.at === "transcribe" && (
        <DuplicateNotice
          duplicate={duplicate}
          actionLabel="Transcribe again anyway"
          onAction={() => handleTranscribe(true)}
          onOpen={() => {}}
        />
      )}

      {/* Free transcription needs a verified email. The chosen page stays selected while signing in. */}
      {file && !review && !signedInAs && <EmailGate onSignedIn={() => router.refresh()} />}

      {file && review && template && (
        <KeepsakeScreen
          Layout={template.Layout}
          fields={fields}
          documents={review}
          nouns={nouns}
          words={template.words}
          onChange={(documents) => {
            setReview(documents);
            setEdited(true);
          }}
          imageUrl={previewFailed ? null : previewUrl}
          imageName={file.name}
          styleId={styleId}
          onStyleChange={setStyleId}
          note={usage === null ? undefined : usageText(usage)}
          save={
            signedInAs
              ? saved
                ? { saved: true, busy: false, onSave: () => {}, ...savedPageControls(autoSave, openSavedPage) }
                : {
                    saved: false,
                    busy: saving,
                    status: saving ? "Saving…" : "Not saved yet.",
                    error: saveError,
                    onSave: () => handleSave(false),
                    notice: duplicate?.at === "save" && (
                      <DuplicateNotice
                        duplicate={duplicate}
                        actionLabel="Save as a new copy"
                        onAction={() => handleSave(true)}
                        // Opening the saved one leaves this transcription behind: ask first if it was edited.
                        onOpen={(event) => {
                          if (!okToDiscard()) event.preventDefault();
                        }}
                      />
                    ),
                  }
              : undefined
          }
          onChooseAnother={handleRemove}
        />
      )}
    </section>
  );
}
