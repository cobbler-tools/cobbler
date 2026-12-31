// Review step: the transcribed fields as the visitor edits them in the browser.
// Template-agnostic and browser-safe: everything is driven by the template's FieldSpec list.
import type { BlockSpec, FieldSpec } from "./templates/types";

// Whose words a piece of text is: "written" on the page by the writer, or "added"
// afterwards (by the visitor, or a heading supplied by the template). Correcting a
// misread word does not change it. This is a record of fact; how it looks is separate.
export type Origin = "written" | "added";

// One line of a list field or of a block. The id stays with the line while lines are reordered.
// `blend` is only about looks: an added piece the visitor chose to show like the
// writer's text. It never changes `origin`.
export type ReviewLine = { id: string; text: string; origin: Origin; blend?: boolean };

// A heading: a section's label or a block's heading.
export type ReviewLabel = { text: string; origin: Origin; blend?: boolean };

// The template's printed words per language (see `words` in lib/templates/types.ts).
export type Words = Record<string, Record<string, string>>;

// The template's word for a block kind or field key in this language: falls back to
// English, then to the spec's own heading or label.
export function wordFor(words: Words | undefined, language: string, key: string, fallback: string): string {
  return words?.[language]?.[key] ?? words?.en?.[key] ?? fallback;
}

// "fr-CA", "FR" → "fr". "" if the answer has no usable language.
function readLanguage(fields: unknown): string {
  const raw = typeof fields === "object" && fields !== null ? (fields as Record<string, unknown>).language : undefined;
  return typeof raw === "string" ? raw.trim().toLowerCase().split(/[-_]/)[0] : "";
}

// A "sections" field: the document's parts in the order written. Each section has
// its label ("" if the writer gave none) and its blocks of lines in the order they appear.
export type ReviewBlock = { id: string; kind: string; heading: ReviewLabel; lines: ReviewLine[] };
export type ReviewSection = {
  id: string;
  label: ReviewLabel;
  suggestion?: string; // the model's idea for an unlabeled section: shown as an offer, never printed
  blocks: ReviewBlock[];
};

export type ReviewValue = string | ReviewLine[] | ReviewSection[];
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
  language: string; // the language it is written in, e.g. "fr"; "" if unknown
  values: ReviewValues;
  // Single text fields the writer left blank: whatever is typed into one is the visitor's (added).
  unwritten: string[];
  // Of those, the ones the visitor chose to show like the writer's text. Looks only.
  blended: string[];
  // Headings the layout puts above fields (e.g. "Notes"), once the visitor has changed
  // or cleared them, by field key. Until then the template's own word is used.
  headings: Record<string, ReviewLabel>;
};

// Ids are random, not counted: a counter restarts when this module is reloaded while
// lines made earlier are still on screen, and two lines would then share an id.
export function newId(): string {
  return crypto.randomUUID();
}

// A new line is the visitor's unless it comes from the transcription.
export function newLine(text = "", origin: Origin = "added"): ReviewLine {
  return { id: newId(), text, origin };
}

function isSection(item: ReviewLine | ReviewSection): item is ReviewSection {
  return "blocks" in item;
}

// A value read as list lines ([] if it is something else).
export function asLines(value: ReviewValue | undefined): ReviewLine[] {
  return Array.isArray(value) ? (value as (ReviewLine | ReviewSection)[]).filter((item) => !isSection(item)) as ReviewLine[] : [];
}

// A value read as sections ([] if it is something else).
export function asSections(value: ReviewValue | undefined): ReviewSection[] {
  return Array.isArray(value) ? (value as (ReviewLine | ReviewSection)[]).filter(isSection) : [];
}

function writtenLines(raw: unknown): ReviewLine[] {
  return Array.isArray(raw)
    ? raw.filter((item): item is string => typeof item === "string").map((text) => newLine(text, "written"))
    : [];
}

// Sections from the server's answer (shape: lib/templates/sections.ts). Blocks of a
// kind the template doesn't have are left out. Block headings are the template's
// words, so they start as "added".
function toReviewSections(blocks: BlockSpec[], raw: unknown, word: WordLookup): ReviewSection[] {
  if (!Array.isArray(raw)) return [];
  const sections: ReviewSection[] = [];

  for (const item of raw) {
    if (typeof item !== "object" || item === null) continue;
    const { label, suggestedLabel, blocks: rawBlocks } = item as Record<string, unknown>;
    const text = typeof label === "string" ? label.trim() : "";
    const reviewBlocks: ReviewBlock[] = [];

    for (const rawBlock of Array.isArray(rawBlocks) ? rawBlocks : []) {
      if (typeof rawBlock !== "object" || rawBlock === null) continue;
      const { kind, lines } = rawBlock as Record<string, unknown>;
      const spec = blocks.find((candidate) => candidate.kind === kind);
      if (!spec) continue;
      reviewBlocks.push({
        id: newId(),
        kind: spec.kind,
        heading: { text: word(spec.kind, spec.heading), origin: "added" },
        lines: writtenLines(lines),
      });
    }

    sections.push({
      id: newId(),
      // An empty label has no writer: whatever is typed into it later is the visitor's.
      label: { text, origin: text ? "written" : "added" },
      ...(!text && typeof suggestedLabel === "string" && suggestedLabel.trim() && { suggestion: suggestedLabel.trim() }),
      blocks: reviewBlocks,
    });
  }
  return sections;
}

// Build the editable values from the server's answer. The answer is untrusted
// here too: anything missing or of the wrong type becomes empty.
// `word` gives the template's printed words in the document's language.
export type WordLookup = (key: string, fallback: string) => string;

export function toReviewValues(
  specs: FieldSpec[],
  fields: unknown,
  word: WordLookup = (_key, fallback) => fallback,
): ReviewValues {
  const source: Record<string, unknown> =
    typeof fields === "object" && fields !== null ? (fields as Record<string, unknown>) : {};
  const values: ReviewValues = {};

  for (const spec of specs) {
    const raw = source[spec.key];
    if (spec.kind === "list") {
      values[spec.key] = writtenLines(raw);
    } else if (spec.kind === "sections") {
      values[spec.key] = toReviewSections(spec.blocks, raw, word);
    } else {
      values[spec.key] = typeof raw === "string" ? raw : "";
    }
  }
  return values;
}

// One record per document the server found on the page, in reading order.
export function toReviewDocuments(
  specs: FieldSpec[],
  documents: unknown[],
  pageId: string,
  words?: Words,
): ReviewDocument[] {
  return documents.map((fields, index) => {
    const language = readLanguage(fields);
    const values = toReviewValues(specs, fields, (key, fallback) => wordFor(words, language, key, fallback));
    return {
      id: newId(),
      source: { pageId, position: index + 1 },
      language,
      values,
      unwritten: specs
        .filter((spec) => (spec.kind === "text" || spec.kind === "longText") && fieldText(values, spec.key) === "")
        .map((spec) => spec.key),
      blended: [],
      headings: {},
    };
  });
}

// Display rule for headings (a document's title, a section's label): a single full stop
// at the end is not shown, so "Pâte." reads "Pâte". Looks only: the stored text keeps it,
// exactly as transcribed. "..." is left alone. Returns the text before the full stop and
// whatever follows it (spaces), or null if the rule doesn't apply.
export function splitTrailingPeriod(text: string): { before: string; after: string } | null {
  const match = /^([\s\S]*[^.\s])\.(\s*)$/.exec(text);
  return match ? { before: match[1], after: match[2] } : null;
}

// A heading as shown: without a single full stop at the end.
export function displayHeading(text: string): string {
  const split = splitTrailingPeriod(text);
  return split ? split.before + split.after : text;
}

// A document's name as shown in lists and as the saved file's name: its first
// single-line field (for a recipe, its title), without a closing full stop. "" if blank.
export function documentTitle(specs: FieldSpec[], values: ReviewValues): string {
  return displayHeading(fieldText(values, specs.find((spec) => spec.kind === "text")?.key ?? "")).trim();
}

// For layouts: a single field's text, trimmed ("" if empty or not a text field).
export function fieldText(values: ReviewValues, key: string): string {
  const value = values[key];
  return typeof value === "string" ? value.trim() : "";
}

// For layouts: a list field's lines, trimmed, with blank lines left out.
export function fieldLines(values: ReviewValues, key: string): string[] {
  return asLines(values[key]).map((line) => line.text.trim()).filter((text) => text !== "");
}

// Every line of a section's blocks.
function sectionLines(section: ReviewSection): ReviewLine[] {
  return section.blocks.flatMap((block) => block.lines);
}

// For layouts: nothing to print for this field, whatever its kind.
// Sections count by what the writer or visitor put in them: block headings alone are nothing.
export function fieldIsEmpty(values: ReviewValues, key: string): boolean {
  const value = values[key];
  if (typeof value === "string" || value === undefined) return fieldText(values, key) === "";
  if (fieldLines(values, key).length > 0) return false;
  return asSections(value).every(
    (section) => section.label.text.trim() === "" && sectionLines(section).every((line) => line.text.trim() === ""),
  );
}

// The marker the transcription uses for handwriting it could not read.
export const ILLEGIBLE = /\[illegible\]/i;

export function hasIllegible(text: string): boolean {
  return ILLEGIBLE.test(text);
}

// How many inputs (single fields, labels and lines) still contain the marker.
export function countIllegible(values: ReviewValues): number {
  let count = 0;
  for (const value of Object.values(values)) {
    if (typeof value === "string") {
      if (hasIllegible(value)) count += 1;
    } else {
      count += asLines(value).filter((line) => hasIllegible(line.text)).length;
      for (const section of asSections(value)) {
        if (hasIllegible(section.label.text)) count += 1;
        count += sectionLines(section).filter((line) => hasIllegible(line.text)).length;
      }
    }
  }
  return count;
}

// Fixing a wrong split: fold document `index` into the one before it. Driven by the
// field specs only, so it works for any template. Nothing the writer wrote is lost:
// - list and sections fields are appended, in order;
// - the merged document's title (its first single-line field) becomes the label of its
//   first section; if that section already has a label, the title gets a label-only
//   section of its own just before it;
// - any other single-line field fills the earlier document's if that is blank, and
//   otherwise goes on its own line in the first long text field (e.g. notes);
// - long text fields are joined, a blank line between them.
// The earlier document keeps its own id, source page, language and headings.
// Positions are renumbered. Returns the same list if there is nothing to merge.
export function mergeIntoPrevious(specs: FieldSpec[], documents: ReviewDocument[], index: number): ReviewDocument[] {
  const into = documents[index - 1];
  const from = documents[index];
  if (!into || !from) return documents;

  const titleKey = specs.find((spec) => spec.kind === "text")?.key;
  const sectionsKey = specs.find((spec) => spec.kind === "sections")?.key;
  const notesKey = specs.find((spec) => spec.kind === "longText")?.key;
  // Text is the writer's unless it was typed into a field the writer left blank.
  const writtenIn = (document: ReviewDocument, key: string) =>
    fieldText(document.values, key) !== "" && !document.unwritten.includes(key);

  const values: ReviewValues = { ...into.values };
  const nowWritten = new Set<string>(); // blank fields of the earlier document that receive the writer's text
  const displaced: { text: string; written: boolean }[] = []; // single lines with nowhere else to go

  for (const spec of specs) {
    const key = spec.key;
    if (spec.kind === "list") {
      values[key] = [...asLines(into.values[key]), ...asLines(from.values[key])];
    } else if (spec.kind === "sections") {
      let moved = asSections(from.values[key]);
      const title = key === sectionsKey && titleKey ? fieldText(from.values, titleKey) : "";
      if (title && titleKey) {
        const label: ReviewLabel = { text: title, origin: writtenIn(from, titleKey) ? "written" : "added" };
        const [first, ...rest] = moved;
        moved =
          first && first.label.text.trim() === ""
            ? [{ id: first.id, label, blocks: first.blocks }, ...rest] // its suggestion is no longer needed
            : [{ id: newId(), label, blocks: [] }, ...moved];
      }
      values[key] = [...asSections(into.values[key]), ...moved];
    } else if (spec.kind === "text") {
      const text = fieldText(from.values, key);
      if (text === "" || (key === titleKey && sectionsKey)) continue; // blank, or already used as a label
      if (fieldText(into.values, key) === "") {
        values[key] = text;
        if (writtenIn(from, key)) nowWritten.add(key);
      } else {
        displaced.push({ text, written: writtenIn(from, key) });
      }
    }
  }

  for (const spec of specs) {
    if (spec.kind !== "longText") continue;
    const key = spec.key;
    const extra = key === notesKey ? displaced : [];
    const parts = [fieldText(into.values, key), extra.map((line) => line.text).join("\n"), fieldText(from.values, key)];
    values[key] = parts.filter((part) => part !== "").join("\n\n");
    if (writtenIn(from, key) || extra.some((line) => line.written)) nowWritten.add(key);
  }
  // A template with no long text field: keep displaced lines at the end of the title rather than lose them.
  if (!notesKey && titleKey && displaced.length > 0) {
    values[titleKey] = [fieldText(values, titleKey), ...displaced.map((line) => line.text)].join(" ");
  }

  const merged: ReviewDocument = {
    ...into,
    values,
    unwritten: into.unwritten.filter((key) => !nowWritten.has(key)),
  };
  return documents
    .filter((_, at) => at !== index)
    .map((document, at) => {
      const kept = at === index - 1 ? merged : document;
      return { ...kept, source: { ...kept.source, position: at + 1 } };
    });
}

// Where a line can be moved to: a section of some document on the page.
export type MoveTarget = { documentId: string; sectionId: string };
// The choices offered for a move, grouped by document (e.g. "This recipe", then each other one).
export type MoveGroup = { label: string; sections: (MoveTarget & { label: string })[] };

// Every section on the page a line could go to, grouped by document, the current
// document first. Unlabeled sections are named by their place, e.g. "Section 2".
export function moveGroups(
  specs: FieldSpec[],
  documents: ReviewDocument[],
  currentId: string,
  nameOf: (document: ReviewDocument, current: boolean) => string,
): MoveGroup[] {
  const ordered = [...documents].sort((a, b) => Number(b.id === currentId) - Number(a.id === currentId));
  return ordered.map((document) => ({
    label: nameOf(document, document.id === currentId),
    sections: specs.flatMap((spec) =>
      spec.kind === "sections"
        ? asSections(document.values[spec.key]).map((section, index) => ({
            documentId: document.id,
            sectionId: section.id,
            label: displayHeading(section.label.text).trim() || `${spec.sectionLabel} ${index + 1}`,
          }))
        : [],
    ),
  }));
}

// Fixing a line that landed in the wrong place: take it out of its block and put it at
// the end of the target section's last block of the same kind (ingredients stay
// ingredients). If the section has no such block, one is added at its end, with the
// template's heading in that document's language. The line keeps its origin and blend:
// moving it does not change who wrote it. Returns the same list if nothing can be moved.
export function moveLine(
  specs: FieldSpec[],
  documents: ReviewDocument[],
  lineId: string,
  to: MoveTarget,
  words?: Words,
): ReviewDocument[] {
  // Find the line, and take it out.
  let moved: { line: ReviewLine; kind: string } | null = null;
  const without = documents.map((document) => {
    const values: ReviewValues = { ...document.values };
    for (const spec of specs) {
      if (spec.kind !== "sections") continue;
      values[spec.key] = asSections(document.values[spec.key]).map((section) => ({
        ...section,
        blocks: section.blocks.map((block) => {
          const line = block.lines.find((candidate) => candidate.id === lineId);
          if (!line) return block;
          moved = { line, kind: block.kind };
          return { ...block, lines: block.lines.filter((candidate) => candidate.id !== lineId) };
        }),
      }));
    }
    return { ...document, values };
  });
  const found = moved as { line: ReviewLine; kind: string } | null; // assigned inside the callbacks above
  if (!found) return documents;

  // Put it into the target section.
  let placed = false;
  const result = without.map((document) => {
    if (document.id !== to.documentId) return document;
    const values: ReviewValues = { ...document.values };
    for (const spec of specs) {
      if (spec.kind !== "sections") continue;
      const blockSpec = spec.blocks.find((candidate) => candidate.kind === found.kind);
      if (!blockSpec) continue; // this field has no block of that kind
      values[spec.key] = asSections(document.values[spec.key]).map((section) => {
        if (section.id !== to.sectionId || placed) return section;
        placed = true;
        const last = section.blocks.findLastIndex((block) => block.kind === found.kind);
        if (last === -1) {
          const heading: ReviewLabel = {
            text: wordFor(words, document.language, blockSpec.kind, blockSpec.heading),
            origin: "added",
          };
          return { ...section, blocks: [...section.blocks, { id: newId(), kind: found.kind, heading, lines: [found.line] }] };
        }
        return {
          ...section,
          blocks: section.blocks.map((block, at) => (at === last ? { ...block, lines: [...block.lines, found.line] } : block)),
        };
      });
    }
    return { ...document, values };
  });
  return placed ? result : documents;
}

// ── Saving ──────────────────────────────────────────────────────────────────
// What is stored for one saved document (the `fields` column of `recipes`): the document
// exactly as edited, minus its id and source, which have their own columns.
export type SavedFields = Pick<ReviewDocument, "values" | "unwritten" | "blended" | "headings">;

export function toSavedFields(document: ReviewDocument): SavedFields {
  const { values, unwritten, blended, headings } = document;
  return { values, unwritten, blended, headings };
}

// A language code as stored: two or three letters, lower case. "" for anything else.
export function savedLanguage(raw: unknown): string {
  const code = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  return /^[a-z]{2,3}$/.test(code) ? code : "";
}

// The defensive rebuild. Saved fields cross the network twice (browser → server when
// saving, server → browser when reopening) and are untrusted both times. This keeps only
// what the template's field specs allow, in exactly the shapes above:
// - a field the template doesn't have is dropped; a missing one becomes empty;
// - anything of the wrong type becomes empty;
// - an origin that isn't "written" is "added", so nothing can claim to be the writer's
//   words by accident;
// - an id that is missing, malformed or repeated is replaced with a new one.
export function fromSavedFields(specs: FieldSpec[], raw: unknown): SavedFields {
  const source = isRecord(raw) ? raw : {};
  const rawValues = isRecord(source.values) ? source.values : {};
  const seen = new Set<string>();

  const readId = (value: unknown): string => {
    const id = typeof value === "string" && /^[\w-]{1,64}$/.test(value) && !seen.has(value) ? value : newId();
    seen.add(id);
    return id;
  };
  const readLabel = (value: unknown): ReviewLabel => {
    const label = isRecord(value) ? value : {};
    return {
      text: typeof label.text === "string" ? label.text : "",
      origin: label.origin === "written" ? "written" : "added",
      ...(label.blend === true && { blend: true }),
    };
  };
  const readLines = (value: unknown): ReviewLine[] =>
    (Array.isArray(value) ? value : []).filter(isRecord).map((line) => ({
      id: readId(line.id),
      text: typeof line.text === "string" ? line.text : "",
      origin: line.origin === "written" ? "written" : "added",
      ...(line.blend === true && { blend: true }),
    }));
  const readSections = (blocks: BlockSpec[], value: unknown): ReviewSection[] =>
    (Array.isArray(value) ? value : []).filter(isRecord).map((section) => ({
      id: readId(section.id),
      label: readLabel(section.label),
      ...(typeof section.suggestion === "string" && section.suggestion.trim() && { suggestion: section.suggestion.trim() }),
      blocks: (Array.isArray(section.blocks) ? section.blocks : [])
        .filter(isRecord)
        .filter((block) => blocks.some((spec) => spec.kind === block.kind)) // a kind the template doesn't have
        .map((block) => ({
          id: readId(block.id),
          kind: block.kind as string,
          heading: readLabel(block.heading),
          lines: readLines(block.lines),
        })),
    }));

  const values: ReviewValues = {};
  for (const spec of specs) {
    const value = rawValues[spec.key];
    if (spec.kind === "list") values[spec.key] = readLines(value);
    else if (spec.kind === "sections") values[spec.key] = readSections(spec.blocks, value);
    else values[spec.key] = typeof value === "string" ? value : "";
  }

  // Only single text fields can be "unwritten" or "blended".
  const textKeys = specs.filter((spec) => spec.kind === "text" || spec.kind === "longText").map((spec) => spec.key);
  const readKeys = (value: unknown): string[] =>
    textKeys.filter((key) => Array.isArray(value) && value.includes(key));

  const rawHeadings = isRecord(source.headings) ? source.headings : {};
  const headings: Record<string, ReviewLabel> = {};
  for (const spec of specs) {
    if (isRecord(rawHeadings[spec.key])) headings[spec.key] = readLabel(rawHeadings[spec.key]);
  }

  return { values, unwritten: readKeys(source.unwritten), blended: readKeys(source.blended), headings };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
