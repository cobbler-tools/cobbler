"use client";

// Layout and export step of the core pipeline: the keepsake page.
// Template-agnostic: the template supplies the typed content (Layout); this screen
// supplies the frame, so the original handwriting is always part of the page.
// 1. Controls (screen only): choose a style, print or save as PDF, go back to review.
// 2. The page: the original image and the template's typed content, in the chosen style.
// 3. Export is the browser's own Print / Save as PDF; print rules live in globals.css.
// 4. While open, the document title is the keepsake's title, so a saved PDF is named after it.
import { useEffect, useRef } from "react";
import { KEEPSAKE_STYLES, type KeepsakeStyleId } from "../lib/keepsake-styles";
import { countIllegible, type ReviewValues } from "../lib/review";
import type { Layout } from "../lib/templates/types";

type KeepsakeScreenProps = {
  Layout: Layout;
  values: ReviewValues;
  title: string; // used for the document title while this screen is open
  imageUrl: string | null;
  imageName: string;
  styleId: KeepsakeStyleId;
  onStyleChange: (styleId: KeepsakeStyleId) => void;
  onBack: () => void;
};

export function KeepsakeScreen({
  Layout,
  values,
  title,
  imageUrl,
  imageName,
  styleId,
  onStyleChange,
  onBack,
}: KeepsakeScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const illegibleCount = countIllegible(values);

  // Tell keyboard and screen-reader users that the screen has changed.
  useEffect(() => headingRef.current?.focus(), []);

  useEffect(() => {
    const previous = document.title;
    if (title) document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);

  return (
    <section className="keepsake-screen" aria-labelledby="keepsake-heading">
      <div className="screen-only">
        <h2 id="keepsake-heading" ref={headingRef} tabIndex={-1}>
          Your keepsake page
        </h2>

        <fieldset className="keepsake-styles">
          <legend>Style</legend>
          {KEEPSAKE_STYLES.map((style) => (
            <label key={style.id}>
              <input
                type="radio"
                name="keepsake-style"
                value={style.id}
                checked={style.id === styleId}
                onChange={() => onStyleChange(style.id)}
              />
              <span>
                <strong>{style.label}</strong>
                <span className="picker-hint">{style.description}</span>
              </span>
            </label>
          ))}
        </fieldset>

        {illegibleCount > 0 && (
          <p className="review-summary review-summary-flagged">
            {illegibleCount} {illegibleCount === 1 ? "place still says" : "places still say"} [illegible]. It will show
            on the page, lightly marked. Go back to review to fix {illegibleCount === 1 ? "it" : "them"}.
          </p>
        )}

        <div className="picker-actions">
          <button type="button" className="cta" onClick={() => window.print()}>
            Print or save as PDF
          </button>
          <button type="button" className="cta cta-quiet" onClick={onBack}>
            Back to review
          </button>
        </div>
        <p className="picker-hint">
          To keep a file, choose &quot;Save as PDF&quot; in the print dialog. For a clean page, turn off &quot;Headers
          and footers&quot; there. Letter and A4 both work.
        </p>
      </div>

      <article className={`keepsake keepsake-style-${styleId}`}>
        {/* Always rendered: the original handwriting is part of every keepsake. */}
        <figure className="keepsake-original">
          {imageUrl ? (
            // A local object URL: next/image adds nothing here.
            <img src={imageUrl} alt={`The original handwritten page: ${imageName}`} />
          ) : (
            <p className="preview-fallback">This browser can&apos;t show the original page.</p>
          )}
          <figcaption>The original</figcaption>
        </figure>
        <div className="keepsake-typed">
          <Layout values={values} />
        </div>
      </article>
    </section>
  );
}
