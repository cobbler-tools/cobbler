"use client";

// Text on the keepsake page that is edited where it stands. Template-agnostic.
// 1. Two layers share one box:
//    - a display layer: the text as it prints, with [illegible] highlighted. It sets
//      the box's size, so the box grows with the text.
//    - a native <textarea> underneath, same font and wrapping, with transparent text
//      but a visible caret and selection. Clicks pass through the display layer to it.
// 2. When printing, the textarea is hidden and the display layer prints as ordinary text.
// 3. INLINE_HIGHLIGHT = false is the fallback if the layers don't line up in some
//    browser: the textarea's own text is shown, the display layer only sizes the box,
//    and [illegible] is flagged beside the text instead of inside it.
// 4. FieldText is what a template's layout places: it reads the field's value and
//    label from the editing context the keepsake screen provides.
// 6. Added text (the visitor's, or a heading the template supplied) is marked data-added,
//    which the keepsake shows in lighter ink. Its "blend in" toggle shows it like the
//    writer's text instead; that changes the look only, never the record of who wrote it.
// 7. An empty text can carry a suggestion, shown in it as faint ghost text (screen only).
//    Enter or the ✓ button uses it, typing replaces it, Escape dismisses it. Tab is left
//    alone, so moving through the page by keyboard never accepts one by accident.
// 8. A heading (a title, a section label) is shown without a single full stop at its
//    end. The full stop stays in the text and comes back while the text is being edited,
//    so what is typed is always what is stored. It is never printed.
// 5. FieldHeading is the heading a layout puts above a field (e.g. "Notes"). It is the
//    template's word, not the writer's, so the visitor can change it or clear it.
import { createContext, useContext, useId } from "react";
import { IllegibleText } from "../lib/illegible-text";
import {
  hasIllegible,
  splitTrailingPeriod,
  type MoveGroup,
  type MoveTarget,
  type ReviewLabel,
  type ReviewValue,
  type ReviewValues,
} from "../lib/review";
import type { FieldSpec } from "../lib/templates/types";

export const INLINE_HIGHLIGHT = true;

export type Editing = {
  values: ReviewValues;
  fields: FieldSpec[];
  setField: (key: string, value: ReviewValue) => void;
  headings: Record<string, ReviewLabel>; // field headings the visitor has changed, by field key
  setHeading: (key: string, heading: ReviewLabel) => void;
  word: (key: string, fallback: string) => string; // the template's printed word, in the document's language
  unwritten: string[]; // single text fields the writer left blank: text in them is added
  blended: string[]; // of those, the ones shown like the writer's text
  setBlended: (key: string, blend: boolean) => void;
  // Moving a line to another section, which may be in another document on the page.
  moveGroups: MoveGroup[]; // every section on the page, grouped by document, this one first
  moveLine: (lineId: string, to: MoveTarget) => void;
  // Set just after another document was merged into this one: where its content now
  // starts (a section's id, or null if it brought no section), and how to undo the merge.
  merged?: { sectionId: string | null; undo: () => void };
  announce: (message: string) => void;
};

export const EditingContext = createContext<Editing | null>(null);

export function useEditing(): Editing {
  const editing = useContext(EditingContext);
  if (!editing) throw new Error("Editable fields must be rendered inside the keepsake screen.");
  return editing;
}

type EditableTextProps = {
  label: string; // the accessible name, e.g. "Title" or "Ingredient 3"
  value: string;
  onChange: (value: string) => void;
  multiline?: boolean; // Enter makes a new line; otherwise Enter is left to onKeyDown
  placeholder?: string; // shown on screen only, while empty
  onKeyDown?: (event: React.KeyboardEvent<HTMLTextAreaElement>) => void;
  added?: boolean; // not the writer's words: shown in lighter ink unless blended
  blend?: boolean; // an added text shown like the writer's
  onBlend?: (blend: boolean) => void; // if given, the blend toggle sits beside the text
  heading?: boolean; // a single full stop at the end is hidden, except while editing
  suggestion?: string; // offered while the text is empty
  onUseSuggestion?: () => void;
  onDismissSuggestion?: () => void;
};

// Shown where two documents were just merged, on the rule that used to divide them. Screen only.
export function MergedNote({ undo }: { undo: () => void }) {
  return (
    <p className="document-divider screen-only">
      <span>
        Merged.{" "}
        <button type="button" className="link-button" data-control="undo-merge" onClick={undo}>
          Undo
        </button>
      </span>
    </p>
  );
}

// Shows an added text like the writer's, or differently again. Looks only.
export function BlendToggle({ name, blend, onBlend }: { name: string; blend: boolean; onBlend: (blend: boolean) => void }) {
  return (
    <button
      type="button"
      className="edit-blend screen-only"
      data-control="blend"
      aria-pressed={blend}
      aria-label={`Blend ${name} in with the writer's text`}
      title={blend ? "Blended in. Press to show it as added again." : "Blend in with the writer's text"}
      onClick={() => onBlend(!blend)}
    >
      ◐
    </button>
  );
}

export function EditableText({
  label,
  value,
  onChange,
  multiline,
  placeholder,
  onKeyDown,
  added,
  blend,
  onBlend,
  heading,
  suggestion,
  onUseSuggestion,
  onDismissSuggestion,
}: EditableTextProps) {
  const hintId = useId();
  const flagged = hasIllegible(value);
  const empty = value === "";
  const offered = empty && suggestion ? suggestion : null;
  const showsAdded = added === true && !empty;
  const closing = heading ? splitTrailingPeriod(value) : null;

  return (
    <span
      className={INLINE_HIGHLIGHT ? "edit" : "edit edit-plain"}
      data-empty={empty ? "true" : undefined}
      data-added={showsAdded && !blend ? "true" : undefined}
    >
      <span className="edit-display" aria-hidden="true">
        {offered ? (
          <span className="edit-ghost screen-only">{offered}</span>
        ) : empty ? (
          <span className="edit-placeholder screen-only">{placeholder ?? ""}</span>
        ) : closing ? (
          <>
            <IllegibleText text={closing.before} />
            <span className="edit-closing-period">.</span>
            {closing.after}
          </>
        ) : (
          <IllegibleText text={value} />
        )}
        {/* Keeps the box one line tall when empty, and gives a trailing new line its height. */}
        {(empty || value.endsWith("\n")) && "\u200b"}
      </span>
      <textarea
        className="edit-input"
        rows={1}
        aria-label={label}
        aria-describedby={offered ? hintId : undefined}
        value={value}
        data-control="input"
        data-illegible={flagged ? "true" : undefined}
        spellCheck
        onChange={(event) => onChange(multiline ? event.target.value : event.target.value.replace(/\n/g, " "))}
        onKeyDown={(event) => {
          if (offered && event.key === "Enter") {
            event.preventDefault();
            onUseSuggestion?.();
            return;
          }
          if (offered && event.key === "Escape") {
            event.preventDefault();
            onDismissSuggestion?.();
            return;
          }
          onKeyDown?.(event);
          // A single-line field: Enter does nothing unless the caller used it (lists add a line).
          if (!multiline && event.key === "Enter" && !event.defaultPrevented) event.preventDefault();
        }}
      />
      {offered && (
        <span className="edit-extra screen-only">
          <span id={hintId} className="visually-hidden">
            Suggested: {offered}. Press Enter to use it, or Escape to dismiss it.
          </span>
          <button
            type="button"
            className="edit-accept"
            aria-label={`Use the suggestion: ${offered}`}
            title="Use this suggestion (Enter)"
            onClick={onUseSuggestion}
          >
            ✓
          </button>
        </span>
      )}
      {showsAdded && onBlend && (
        <span className="edit-extra screen-only">
          <BlendToggle name={label.toLowerCase()} blend={blend === true} onBlend={onBlend} />
        </span>
      )}
      {!INLINE_HIGHLIGHT && flagged && <span className="edit-flag screen-only">Needs a look</span>}
    </span>
  );
}

// A single text field of the template, placed by its layout: <Text field="title" />.
export function FieldText({ field }: { field: string }) {
  const { values, fields, setField, unwritten, blended, setBlended } = useEditing();
  const spec = fields.find((candidate) => candidate.key === field);
  const value = values[field];
  if (!spec || (spec.kind !== "text" && spec.kind !== "longText")) return null; // not a text field of the template
  const added = unwritten.includes(field); // the writer left it blank, so this text is the visitor's

  return (
    <EditableText
      label={spec.label}
      value={typeof value === "string" ? value : ""}
      multiline={spec.kind === "longText"}
      heading={spec.heading}
      placeholder={`Add ${spec.label.toLowerCase()}`}
      onChange={(text) => setField(field, text)}
      added={added}
      blend={blended.includes(field)}
      onBlend={(blend) => setBlended(field, blend)}
    />
  );
}

// The heading above a field, placed by the layout: <h4><Heading field="notes" /></h4>.
// Cleared, it is not printed.
export function FieldHeading({ field }: { field: string }) {
  const { fields, headings, setHeading, word } = useEditing();
  const spec = fields.find((candidate) => candidate.key === field);
  if (!spec) return null; // the layout named a field the template doesn't have
  // The template's word, in the document's language, until the visitor changes it.
  const heading: ReviewLabel = headings[field] ?? { text: word(field, spec.label), origin: "added" };

  return (
    <EditableText
      label={`Heading for ${spec.label.toLowerCase()}`}
      value={heading.text}
      placeholder="Add a heading"
      onChange={(text) => setHeading(field, { ...heading, text })}
      added={heading.origin === "added"}
      blend={heading.blend}
      onBlend={(blend) => setHeading(field, { ...heading, blend })}
    />
  );
}
