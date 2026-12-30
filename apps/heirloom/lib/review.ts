// Review step: the transcribed fields as the visitor edits them in the browser.
// Template-agnostic and browser-safe: everything is driven by the template's FieldSpec list.
import type { FieldSpec } from "./templates/types";

// One line of a list field. The id stays with the line while lines are reordered.
export type ReviewLine = { id: string; text: string };
export type ReviewValue = string | ReviewLine[];
export type ReviewValues = Record<string, ReviewValue>;

// One transcribed document (e.g. one recipe) as the visitor edits it. A page may hold
// several; each is its own record and stands alone, so it can later be stored, tagged
// and searched by itself. `source` says where it came from.
export type ReviewDocument = {
  id: string;
  source: {
    pageId: string;   // the transcribed page it was found on
    position: number; // its place on that page in reading order, from 1
  };
  values: ReviewValues;
};

let lineCount = 0;
export function newLine(text = ""): ReviewLine {
  lineCount += 1;
  return { id: `line-${lineCount}`, text };
}

// Build the editable values from the server's answer. The answer is untrusted
// here too: anything missing or of the wrong type becomes empty.
export function toReviewValues(specs: FieldSpec[], fields: unknown): ReviewValues {
  const source: Record<string, unknown> =
    typeof fields === "object" && fields !== null ? (fields as Record<string, unknown>) : {};
  const values: ReviewValues = {};

  for (const spec of specs) {
    const raw = source[spec.key];
    if (spec.kind === "list") {
      values[spec.key] = Array.isArray(raw)
        ? raw.filter((item): item is string => typeof item === "string").map((text) => newLine(text))
        : [];
    } else {
      values[spec.key] = typeof raw === "string" ? raw : "";
    }
  }
  return values;
}

// One record per document the server found on the page, in reading order.
let documentCount = 0;
export function toReviewDocuments(specs: FieldSpec[], documents: unknown[], pageId: string): ReviewDocument[] {
  return documents.map((fields, index) => {
    documentCount += 1;
    return {
      id: `document-${documentCount}`,
      source: { pageId, position: index + 1 },
      values: toReviewValues(specs, fields),
    };
  });
}

// A document's name: its first single-line field (for a recipe, its title). "" if blank.
export function documentTitle(specs: FieldSpec[], values: ReviewValues): string {
  return fieldText(values, specs.find((spec) => spec.kind === "text")?.key ?? "");
}

// For layouts: a single field's text, trimmed ("" if empty or not a text field).
export function fieldText(values: ReviewValues, key: string): string {
  const value = values[key];
  return typeof value === "string" ? value.trim() : "";
}

// For layouts: a list field's lines, trimmed, with blank lines left out.
export function fieldLines(values: ReviewValues, key: string): string[] {
  const value = values[key];
  return Array.isArray(value) ? value.map((line) => line.text.trim()).filter((text) => text !== "") : [];
}

// The marker the transcription uses for handwriting it could not read.
export const ILLEGIBLE = /\[illegible\]/i;

export function hasIllegible(text: string): boolean {
  return ILLEGIBLE.test(text);
}

// How many inputs (single fields and list lines) still contain the marker.
export function countIllegible(values: ReviewValues): number {
  let count = 0;
  for (const value of Object.values(values)) {
    if (typeof value === "string") {
      if (hasIllegible(value)) count += 1;
    } else {
      count += value.filter((line) => hasIllegible(line.text)).length;
    }
  }
  return count;
}
