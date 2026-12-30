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
// 5. FieldHeading is the heading a layout puts above a field (e.g. "Notes"). It is the
//    template's word, not the writer's, so the visitor can change it or clear it.
import { createContext, useContext } from "react";
import { IllegibleText } from "../lib/illegible-text";
import { hasIllegible, type ReviewLabel, type ReviewValue, type ReviewValues } from "../lib/review";
import type { FieldSpec } from "../lib/templates/types";

export const INLINE_HIGHLIGHT = true;

export type Editing = {
  values: ReviewValues;
  fields: FieldSpec[];
  setField: (key: string, value: ReviewValue) => void;
  headings: Record<string, ReviewLabel>; // field headings the visitor has changed, by field key
  setHeading: (key: string, heading: ReviewLabel) => void;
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
};

export function EditableText({ label, value, onChange, multiline, placeholder, onKeyDown }: EditableTextProps) {
  const flagged = hasIllegible(value);
  const empty = value === "";

  return (
    <span className={INLINE_HIGHLIGHT ? "edit" : "edit edit-plain"} data-empty={empty ? "true" : undefined}>
      <span className="edit-display" aria-hidden="true">
        {empty ? (
          <span className="edit-placeholder screen-only">{placeholder ?? ""}</span>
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
        value={value}
        data-control="input"
        data-illegible={flagged ? "true" : undefined}
        spellCheck
        onChange={(event) => onChange(multiline ? event.target.value : event.target.value.replace(/\n/g, " "))}
        onKeyDown={(event) => {
          onKeyDown?.(event);
          // A single-line field: Enter does nothing unless the caller used it (lists add a line).
          if (!multiline && event.key === "Enter" && !event.defaultPrevented) event.preventDefault();
        }}
      />
      {!INLINE_HIGHLIGHT && flagged && <span className="edit-flag screen-only">Needs a look</span>}
    </span>
  );
}

// A single text field of the template, placed by its layout: <Text field="title" />.
export function FieldText({ field }: { field: string }) {
  const { values, fields, setField } = useEditing();
  const spec = fields.find((candidate) => candidate.key === field);
  const value = values[field];
  if (!spec || spec.kind === "list") return null; // the layout named a field the template doesn't have

  return (
    <EditableText
      label={spec.label}
      value={typeof value === "string" ? value : ""}
      multiline={spec.kind === "longText"}
      placeholder={`Add ${spec.label.toLowerCase()}`}
      onChange={(text) => setField(field, text)}
    />
  );
}

// The heading above a field, placed by the layout: <h4><Heading field="notes" /></h4>.
// Cleared, it is not printed.
export function FieldHeading({ field }: { field: string }) {
  const { fields, headings, setHeading } = useEditing();
  const spec = fields.find((candidate) => candidate.key === field);
  if (!spec) return null; // the layout named a field the template doesn't have
  const heading = headings[field] ?? { text: spec.label, origin: "added" as const };

  return (
    <EditableText
      label={`Heading for ${spec.label.toLowerCase()}`}
      value={heading.text}
      placeholder="Add a heading"
      onChange={(text) => setHeading(field, { ...heading, text })}
    />
  );
}
