"use client";

// Upload step of the core pipeline, client-side only for now. Template-agnostic.
// 1. Show a real <label> + <input type="file"> limited to page image types.
// 2. On change, re-check the type ourselves: `accept` is only a hint.
// 3. Make an object URL for the chosen file and revoke it when it is replaced or removed.
// 4. Show the preview with the file name and size; fall back to a note if the
//    browser cannot render the format (HEIC outside Safari).
// 5. "Remove" clears everything and returns focus to the input.
// 6. Announce errors (role="alert") and selection changes (aria-live).
import { useEffect, useRef, useState } from "react";

const ACCEPTED_TYPES = ["image/jpeg", "image/png", "image/heic", "image/heif", "image/webp"];
const ACCEPTED_EXTENSIONS = [".jpg", ".jpeg", ".png", ".heic", ".heif", ".webp"];
const ACCEPT = [...ACCEPTED_TYPES, ...ACCEPTED_EXTENSIONS].join(",");

// HEIC files often report an empty MIME type, so fall back to the extension.
function isAcceptedPage(file: File): boolean {
  if (file.type) return ACCEPTED_TYPES.includes(file.type);
  const name = file.name.toLowerCase();
  return ACCEPTED_EXTENSIONS.some((extension) => name.endsWith(extension));
}

function readableSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function PagePicker() {
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewFailed, setPreviewFailed] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  useEffect(() => {
    if (!file) return;
    const url = URL.createObjectURL(file);
    setPreviewUrl(url);
    return () => {
      URL.revokeObjectURL(url);
      setPreviewUrl(null);
    };
  }, [file]);

  function clearInput() {
    if (inputRef.current) inputRef.current.value = "";
  }

  function handleChange(event: React.ChangeEvent<HTMLInputElement>) {
    const chosen = event.target.files?.[0];
    if (!chosen) return; // dialog cancelled: keep the current page

    setPreviewFailed(false);
    if (!isAcceptedPage(chosen)) {
      setFile(null);
      setStatus("");
      setError(`"${chosen.name}" isn't a supported image. Choose a JPG, PNG, HEIC or WebP file.`);
      clearInput();
      return;
    }
    setError(null);
    setFile(chosen);
    setStatus(`Selected: ${chosen.name}`);
  }

  function handleRemove() {
    setFile(null);
    setPreviewFailed(false);
    setError(null);
    setStatus("Page removed.");
    clearInput();
    inputRef.current?.focus();
  }

  return (
    <section className="picker" aria-labelledby="picker-heading">
      <h2 id="picker-heading">Upload a page</h2>

      <label htmlFor="page-file">Choose a handwritten page</label>
      <p id="page-file-hint" className="picker-hint">
        A photo or scan: JPG, PNG, HEIC or WebP. It stays on your device for now.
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
            <p className="preview-fallback">
              This browser can&apos;t preview this file type, but your page is selected.
            </p>
          ) : (
            previewUrl && (
              // A local object URL: next/image adds nothing here.
              <img src={previewUrl} alt={`Preview of ${file.name}`} onError={() => setPreviewFailed(true)} />
            )
          )}
          <figcaption>
            {file.name} · {readableSize(file.size)}
          </figcaption>
          <button type="button" className="cta" onClick={handleRemove}>
            Remove and choose another
          </button>
        </figure>
      )}
    </section>
  );
}
