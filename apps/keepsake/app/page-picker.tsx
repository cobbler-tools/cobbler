"use client";

// Upload and transcribe steps of the core pipeline, as seen in the browser. Template-agnostic.
// 1. Show a real <label> + <input type="file"> limited to page image types.
// 2. On change, re-check the type and size ourselves: `accept` is only a hint.
// 3. Make an object URL for the chosen file and revoke it when it is replaced or removed.
// 4. Show the preview with the file name and size.
// 5. "Transcribe" posts the page to /api/transcribe and shows the returned JSON under the preview.
// 6. "Remove" cancels any request, clears everything and returns focus to the input.
// 7. Announce errors (role="alert") and progress (aria-live).
import { useEffect, useRef, useState } from "react";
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

// The server's error text, if the response carries one in the expected shape.
async function readError(response: Response): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    // not JSON: fall through to the generic message
  }
  return "The page couldn't be transcribed. Please try again.";
}

export function PagePicker({ templateId }: { templateId: string }) {
  const inputRef = useRef<HTMLInputElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [transcribing, setTranscribing] = useState(false);
  const [result, setResult] = useState<string | null>(null);
  const [freeLeft, setFreeLeft] = useState<number | null>(null);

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
    setResult(null);
    setFreeLeft(null);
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
    setResult(null);
    setStatus("Transcribing…");

    try {
      const body = new FormData();
      body.append("page", file);
      body.append("template", templateId);
      const response = await fetch("/api/transcribe", { method: "POST", body, signal: controller.signal });

      if (!response.ok) {
        setError(await readError(response));
        setStatus("");
        return;
      }
      const data: unknown = await response.json();
      const left =
        typeof data === "object" && data !== null && "freePagesLeft" in data && typeof data.freePagesLeft === "number"
          ? data.freePagesLeft
          : null;
      setResult(JSON.stringify(data, null, 2));
      setFreeLeft(left);
      setStatus(left === null ? "Transcription ready." : `Transcription ready. ${freePagesText(left)}`);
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

  return (
    <section className="picker" aria-labelledby="picker-heading">
      <h2 id="picker-heading">Upload a page</h2>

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

      {error && (
        <p className="picker-error" role="alert">
          {error}
        </p>
      )}

      <p className="visually-hidden" aria-live="polite">
        {status}
      </p>

      {file && (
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
            <button type="button" className="cta" onClick={handleTranscribe} aria-disabled={transcribing}>
              {transcribing ? "Transcribing…" : "Transcribe"}
            </button>
            <button type="button" className="cta cta-quiet" onClick={handleRemove}>
              Remove and choose another
            </button>
          </div>
        </figure>
      )}

      {result && (
        <section className="result" aria-labelledby="result-heading">
          <h3 id="result-heading">Transcription (raw)</h3>
          {freeLeft !== null && <p className="picker-hint">{freePagesText(freeLeft)}</p>}
          <pre tabIndex={0}>{result}</pre>
        </section>
      )}
    </section>
  );
}
