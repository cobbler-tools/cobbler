"use client";

// Upload and transcribe steps of the core pipeline, as seen in the browser. Template-agnostic.
// 1. Show a real <label> + <input type="file"> limited to page image types.
// 2. On change, re-check the type and size ourselves: `accept` is only a hint.
// 3. Make an object URL for the chosen file and revoke it when it is replaced or removed.
// 4. Show the preview with the file name and size.
// 5. Signed-in visitors get "Transcribe", which posts the page to /api/transcribe and then
//    opens the review screen. Everyone else gets the email gate in its place.
// 6b. While a transcription runs or a review is open, warn before the tab is refreshed or closed.
// 6c. From review, "Make the keepsake page" opens the layout and export screen; "Back to review"
//     returns with the same edits, because the values live here.
// 6. "Remove" cancels any request, clears everything and returns focus to the input.
// 7. Announce errors (role="alert") and progress (aria-live).
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { readError } from "../lib/read-error";
import { DEFAULT_KEEPSAKE_STYLE, type KeepsakeStyleId } from "../lib/keepsake-styles";
import { fieldText, toReviewValues, type ReviewValues } from "../lib/review";
import { getTemplate } from "../lib/templates";
import { EmailGate } from "./email-gate";
import { KeepsakeScreen } from "./keepsake-screen";
import { ReviewScreen } from "./review-screen";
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

function freePagesText(left: number): string {
  if (left === 0) return "That was your last free page for today.";
  return `${left} free ${left === 1 ? "page" : "pages"} left today.`;
}

type PagePickerProps = {
  templateId: string; // looked up in the template registry for its fields and layout
  signedInAs: string | null; // the visitor's verified email, if they are signed in
};

export function PagePicker({ templateId, signedInAs }: PagePickerProps) {
  const template = getTemplate(templateId);
  const fields = template?.fields ?? [];
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  // The transcribed fields as the visitor edits them. Kept here, not in the review
  // screen, so the next pipeline step (layout) can read them.
  const [review, setReview] = useState<ReviewValues | null>(null);
  const [edited, setEdited] = useState(false);
  // Which screen shows the reviewed values, and the page style last chosen.
  const [stage, setStage] = useState<"review" | "keepsake">("review");
  const [returnedToReview, setReturnedToReview] = useState(false);
  const [styleId, setStyleId] = useState<KeepsakeStyleId>(DEFAULT_KEEPSAKE_STYLE);
  const [freeLeft, setFreeLeft] = useState<number | null>(null);
  const focusInputNext = useRef(false);

  // Nothing is saved yet, so warn before a refresh or tab close would lose
  // a running transcription or a review that is on screen.
  const hasUnsavedWork = transcribing || review !== null;
  useEffect(() => {
    if (!hasUnsavedWork) return;
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = ""; // older browsers need this to show the warning
    };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [hasUnsavedWork]);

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
  useEffect(() => () => requestRef.current?.abort(), []);

  function clearInput() {
    if (inputRef.current) inputRef.current.value = "";
  }

  // Drop any running request and its result: they belong to the previous page.
  function resetTranscription() {
    requestRef.current?.abort();
    requestRef.current = null;
    setTranscribing(false);
    setReview(null);
    setEdited(false);
    setStage("review");
    setReturnedToReview(false);
    setFreeLeft(null);
  }

  // Edits live only in this tab, so ask before throwing them away.
  function okToDiscard(): boolean {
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

  async function handleTranscribe() {
    if (!file || transcribing) return; // ignore repeat presses while a request runs

    const controller = new AbortController();
    requestRef.current = controller;
    setTranscribing(true);
    setError(null);
    setStatus("Transcribing…");

    try {
      const body = new FormData();
      body.append("page", file);
      body.append("template", templateId);
      const response = await fetch("/api/transcribe", { method: "POST", body, signal: controller.signal });

      if (!response.ok) {
        setError(await readError(response, "The page couldn't be transcribed. Please try again."));
        setStatus("");
        if (response.status === 401) router.refresh(); // the sign-in has ended: bring the gate back
        return;
      }
      const data: unknown = await response.json();
      const left =
        typeof data === "object" && data !== null && "freePagesLeft" in data && typeof data.freePagesLeft === "number"
          ? data.freePagesLeft
          : null;
      const transcribed = typeof data === "object" && data !== null && "fields" in data ? data.fields : null;
      setReview(toReviewValues(fields, transcribed));
      setEdited(false);
      setFreeLeft(left);
      setStatus(
        left === null
          ? "Transcription ready to check."
          : `Transcription ready to check. ${freePagesText(left)}`,
      );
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
          <button type="button" className="link-button" onClick={handleSignOut}>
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
              <button type="button" className="cta" onClick={handleTranscribe} aria-disabled={transcribing}>
                {transcribing ? "Transcribing…" : "Transcribe"}
              </button>
            )}
            <button type="button" className="cta cta-quiet" onClick={handleRemove}>
              Remove and choose another
            </button>
          </div>
        </figure>
      )}

      {/* Free transcription needs a verified email. The chosen page stays selected while signing in. */}
      {file && !review && !signedInAs && <EmailGate onSignedIn={() => router.refresh()} />}

      {file && review && stage === "review" && (
        <ReviewScreen
          fields={fields}
          values={review}
          onChange={(values) => {
            setReview(values);
            setEdited(true);
          }}
          imageUrl={previewFailed ? null : previewUrl}
          imageName={file.name}
          note={freeLeft === null ? undefined : freePagesText(freeLeft)}
          onChooseAnother={handleRemove}
          onMakeKeepsake={template ? () => setStage("keepsake") : undefined}
          focusOnOpen={returnedToReview}
        />
      )}

      {file && review && template && stage === "keepsake" && (
        <KeepsakeScreen
          Layout={template.Layout}
          values={review}
          // The first single-line field is the page's name (for a recipe, its title).
          title={fieldText(review, fields.find((spec) => spec.kind === "text")?.key ?? "")}
          imageUrl={previewFailed ? null : previewUrl}
          imageName={file.name}
          styleId={styleId}
          onStyleChange={setStyleId}
          onBack={() => {
            setReturnedToReview(true);
            setStage("review");
          }}
        />
      )}
    </section>
  );
}
