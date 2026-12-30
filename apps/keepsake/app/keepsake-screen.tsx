"use client";

// Review, layout and export in one screen: the keepsake page, edited where it stands.
// Template-agnostic: the template's Layout says where each field goes; this screen
// supplies the editing, the frame with the original handwriting, the layouts and print.
// 1. Sidebar (screen only): layout picker, the [illegible] helper, print, choose another page.
// 2. The page: the original image (zoomable) and the template's content, editable in place.
// 3. Values live in the caller, so switching layout never loses an edit.
// 4. Export is the browser's own Print / Save as PDF; print rules live in globals.css.
// 5. While open, the document title is the keepsake's title, so a saved PDF is named after it.
import { useEffect, useMemo, useRef, useState } from "react";
import { KEEPSAKE_STYLES, type KeepsakeStyleId } from "../lib/keepsake-styles";
import { countIllegible, fieldLines, fieldText, ILLEGIBLE, type ReviewValues } from "../lib/review";
import type { FieldSpec, Layout } from "../lib/templates/types";
import { FieldList } from "./editable-list";
import { EditingContext, FieldText, type Editing } from "./editable-text";
import { PageZoom } from "./page-zoom";

type KeepsakeScreenProps = {
  Layout: Layout;
  fields: FieldSpec[];
  values: ReviewValues;
  onChange: (values: ReviewValues) => void;
  imageUrl: string | null;
  imageName: string;
  styleId: KeepsakeStyleId;
  onStyleChange: (styleId: KeepsakeStyleId) => void;
  note?: string; // e.g. how many free pages are left
  onChooseAnother: () => void;
};

export function KeepsakeScreen({
  Layout,
  fields,
  values,
  onChange,
  imageUrl,
  imageName,
  styleId,
  onStyleChange,
  note,
  onChooseAnother,
}: KeepsakeScreenProps) {
  const headingRef = useRef<HTMLHeadingElement>(null);
  const pageRef = useRef<HTMLElement>(null);
  const [announcement, setAnnouncement] = useState("");
  const illegibleCount = countIllegible(values);

  const editing = useMemo<Editing>(
    () => ({
      values,
      fields,
      setField: (key, value) => onChange({ ...values, [key]: value }),
      announce: setAnnouncement,
    }),
    [values, fields, onChange],
  );

  const isEmpty = (field: string) => fieldText(values, field) === "" && fieldLines(values, field).length === 0;

  // Tell keyboard and screen-reader users that the screen has changed.
  useEffect(() => headingRef.current?.focus(), []);

  // The first single-line field is the page's name (for a recipe, its title).
  const title = fieldText(values, fields.find((spec) => spec.kind === "text")?.key ?? "");
  useEffect(() => {
    const previous = document.title;
    if (title) document.title = title;
    return () => {
      document.title = previous;
    };
  }, [title]);

  // Focus the next text that still contains [illegible], after the one in focus, wrapping round.
  function goToNextIllegible() {
    const flagged = Array.from(
      pageRef.current?.querySelectorAll<HTMLTextAreaElement>('textarea[data-illegible="true"]') ?? [],
    );
    if (flagged.length === 0) return;
    const current = flagged.findIndex((element) => element === document.activeElement);
    const target = flagged[(current + 1) % flagged.length];
    target.focus();
    const match = ILLEGIBLE.exec(target.value);
    if (match) target.setSelectionRange(match.index, match.index + match[0].length);
  }

  return (
    <section className="keepsake-screen" aria-labelledby="keepsake-heading">
      <div className="keepsake-side screen-only">
        <h2 id="keepsake-heading" ref={headingRef} tabIndex={-1}>
          Your keepsake page
        </h2>
        <p className="picker-hint">
          Click any text on the page to fix it against the original. Nothing is saved yet: your changes stay in this
          browser tab.
        </p>

        <fieldset className="layout-picker">
          <legend>Layout</legend>
          {KEEPSAKE_STYLES.map((style) => (
            <label key={style.id}>
              <input
                type="radio"
                name="keepsake-style"
                value={style.id}
                checked={style.id === styleId}
                onChange={() => onStyleChange(style.id)}
              />
              {/* A small drawing of the layout: where the original and the text sit. */}
              <span className={`layout-thumb layout-thumb-${style.id}`} aria-hidden="true">
                <span className="layout-thumb-image" />
                <span className="layout-thumb-text" />
              </span>
              <span>
                <strong>{style.label}</strong>
                {style.premium && <span className="layout-badge">Premium</span>}
                <span className="picker-hint">{style.description}</span>
              </span>
            </label>
          ))}
        </fieldset>

        <p className={illegibleCount > 0 ? "illegible-helper illegible-helper-flagged" : "illegible-helper"}>
          {illegibleCount > 0 ? (
            <>
              {illegibleCount} {illegibleCount === 1 ? "place needs" : "places need"} a look: the cobbler couldn&apos;t
              read {illegibleCount === 1 ? "it" : "them"} and wrote [illegible].{" "}
              <button type="button" className="link-button" onClick={goToNextIllegible}>
                Go to next
              </button>
            </>
          ) : (
            "Nothing marked illegible."
          )}
        </p>

        <div className="picker-actions">
          <button type="button" className="cta" onClick={() => window.print()}>
            Print or save as PDF
          </button>
          <button type="button" className="cta cta-quiet" onClick={onChooseAnother}>
            Choose another page
          </button>
        </div>
        <p className="picker-hint">
          To keep a file, choose &quot;Save as PDF&quot; in the print dialog. For a clean page, turn off &quot;Headers
          and footers&quot; there. Letter and A4 both work.
        </p>
        {note && <p className="picker-hint">{note}</p>}
      </div>

      <article ref={pageRef} className={`keepsake keepsake-style-${styleId}`} aria-label="Keepsake page">
        {/* Always rendered: the original handwriting is part of every keepsake. */}
        <figure className="keepsake-original">
          {imageUrl ? (
            <PageZoom src={imageUrl} alt={`The original handwritten page: ${imageName}`} />
          ) : (
            <p className="preview-fallback">This browser can&apos;t show the original page.</p>
          )}
          <figcaption>The original</figcaption>
        </figure>
        <div className="keepsake-typed">
          <EditingContext.Provider value={editing}>
            <Layout Text={FieldText} List={FieldList} isEmpty={isEmpty} />
          </EditingContext.Provider>
        </div>
      </article>

      <p className="visually-hidden" aria-live="polite">
        {announcement}
      </p>
    </section>
  );
}
