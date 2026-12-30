"use client";

// Review step of the core pipeline: check the transcription against the original page.
// Template-agnostic: the fields are rendered from the template's FieldSpec list.
// 1. Original page on one side (zoomable), editable fields on the other; stacked on narrow screens.
// 2. Single fields are labelled inputs; list fields are fieldsets of reorderable lines.
// 3. Anything still containing [illegible] is tagged, counted in a summary, and
//    reachable with "Go to next", which selects the marker so typing replaces it.
// 4. Changes to lists are announced through one polite live region.
import { useEffect, useRef, useState } from "react";
import { countIllegible, ILLEGIBLE, type ReviewValue, type ReviewValues } from "../lib/review";
import type { FieldSpec } from "../lib/templates/types";
import { PageZoom } from "./page-zoom";
import { ReviewInput } from "./review-input";
import { ReviewList } from "./review-list";

type ReviewScreenProps = {
  fields: FieldSpec[];
  values: ReviewValues;
  onChange: (values: ReviewValues) => void;
  imageUrl: string | null;
  imageName: string;
  note?: string; // e.g. how many free pages are left
  onChooseAnother: () => void;
  onMakeKeepsake?: () => void; // on to the layout and export step
  focusOnOpen?: boolean; // coming back from the keepsake page: move focus to this screen's heading
};

export function ReviewScreen({
  fields,
  values,
  onChange,
  imageUrl,
  imageName,
  note,
  onChooseAnother,
  onMakeKeepsake,
  focusOnOpen,
}: ReviewScreenProps) {
  const formRef = useRef<HTMLFormElement>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    if (focusOnOpen) headingRef.current?.focus();
  }, [focusOnOpen]);
  const [announcement, setAnnouncement] = useState("");
  const illegibleCount = countIllegible(values);

  function setField(key: string, value: ReviewValue) {
    onChange({ ...values, [key]: value });
  }

  // Focus the next input that still contains [illegible], after the one in focus, wrapping round.
  function goToNextIllegible() {
    const flagged = Array.from(
      formRef.current?.querySelectorAll<HTMLInputElement | HTMLTextAreaElement>('[data-illegible="true"]') ?? [],
    );
    if (flagged.length === 0) return;
    const current = flagged.findIndex((element) => element === document.activeElement);
    const target = flagged[(current + 1) % flagged.length];
    target.focus();
    const match = ILLEGIBLE.exec(target.value);
    if (match) target.setSelectionRange(match.index, match.index + match[0].length);
  }

  return (
    <section className="review" aria-labelledby="review-heading">
      <h2 id="review-heading" ref={headingRef} tabIndex={-1}>Check the transcription</h2>
      <p className="picker-hint">
        Compare each field with the original page and fix anything the cobbler got wrong. Nothing is saved yet: your
        changes stay in this browser tab.
      </p>
      {note && <p className="picker-hint">{note}</p>}

      <div className="review-columns">
        <div className="review-page">
          <h3>Original page</h3>
          {imageUrl ? (
            <PageZoom src={imageUrl} alt={`Original page: ${imageName}`} />
          ) : (
            <p className="preview-fallback">The original page can&apos;t be shown.</p>
          )}
        </div>

        <form ref={formRef} className="review-fields" onSubmit={(event) => event.preventDefault()}>
          <h3>Transcription</h3>

          <p className={illegibleCount > 0 ? "review-summary review-summary-flagged" : "review-summary"}>
            {illegibleCount > 0 ? (
              <>
                {illegibleCount} {illegibleCount === 1 ? "place needs" : "places need"} a look: the cobbler
                couldn&apos;t read {illegibleCount === 1 ? "it" : "them"} and wrote [illegible].{" "}
                <button type="button" className="link-button" onClick={goToNextIllegible}>
                  Go to next
                </button>
              </>
            ) : (
              "Nothing marked illegible."
            )}
          </p>

          {fields.map((spec) => {
            const value = values[spec.key];
            if (spec.kind === "list") {
              const lines = Array.isArray(value) ? value : [];
              return (
                <fieldset key={spec.key}>
                  <legend>{spec.label}</legend>
                  <ReviewList
                    spec={spec}
                    lines={lines}
                    onChange={(next) => setField(spec.key, next)}
                    announce={setAnnouncement}
                  />
                </fieldset>
              );
            }
            return (
              <ReviewInput
                key={spec.key}
                id={`review-${spec.key}`}
                label={spec.optional ? `${spec.label} (optional)` : spec.label}
                value={typeof value === "string" ? value : ""}
                multiline={spec.kind === "longText"}
                onChange={(text) => setField(spec.key, text)}
              />
            );
          })}

          <div className="picker-actions">
            {onMakeKeepsake && (
              <button type="button" className="cta" onClick={onMakeKeepsake}>
                Make the keepsake page
              </button>
            )}
            <button type="button" className="cta cta-quiet" onClick={onChooseAnother}>
              Choose another page
            </button>
          </div>
        </form>
      </div>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
