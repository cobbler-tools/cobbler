// Continued documents: one document written over several pages (a recipe finished on the
// back of the card, a letter of four sheets). Template-agnostic and browser-safe: pure
// functions over plain data. Words that belong to one kind of document come from its
// template (`continuation`); nothing here knows what a recipe is.
// 1. Markers: the words writers use for "this carries on" ("continued", "(suite)", "T.S.V.P.").
// 2. What is known about one part: does it start mid-way, does it end cut off, which marker
//    it carries, what the paper says about its page. Stored with the part when its page is
//    read; for pages read earlier it is worked out from the saved text, never by re-reading.
// 3. Ranking: for a part that looks like the rest of something, which other parts it most
//    likely follows. The visitor always decides; nothing is ever joined or preselected here.
// 4. Reading and storing: what the model reported about a page becomes a Continuity, and a
//    Continuity becomes the keys kept in the part's `source` entry, and back.
// 5. The questions: for a whole library, which parts to ask about and what to offer.
// Titles are never changed: a title is shown and saved exactly as written. A title without
// its marker exists only for comparing two parts.
import { asLines, asSections, documentTitle, fieldText, type SavedFields } from "./review";
import type { FieldSpec } from "./templates/types";

// ── 1. Markers ───────────────────────────────────────────────────────────────

// Markers by language code. A template adds its own in the same shape.
export type Markers = Record<string, string[]>;

// For any kind of document. These can stand at the start of the rest ("Tarte (suite)")
// or at the end of what came before ("continued on next page").
export const COMMON_MARKERS: Markers = {
  en: ["continued", "cont'd", "contd", "cont"],
  fr: ["suite", "suite et fin"],
};

// For any kind of document. These only ever point onward, to a page that follows:
// they can end a part, never begin one.
export const COMMON_ONWARD_MARKERS: Markers = {
  en: ["to be continued", "see over", "see other side", "see reverse", "over", "P.T.O."],
  fr: ["à suivre", "voir au verso", "voir verso", "voir au dos", "T.S.V.P."],
};

// Every marker to look for, already plain, longest first.
export type MarkerSet = {
  either: string[]; // may begin the rest or end what came before
  onward: string[]; // only ever end a part
  all: string[];
};

// Words that may follow a marker and still leave it nothing but a marker:
// "continued on next page", "continued from other side", "suite de la page précédente".
const AFTER_A_MARKER = new Set([
  "on", "from", "the", "next", "previous", "last", "other", "page", "pages", "p", "pg",
  "back", "front", "side", "reverse", "overleaf", "over", "of",
  "a", "au", "la", "le", "de", "du", "verso", "recto", "dos", "suivante", "precedente",
  "sur", "l'autre", "autre", "cote",
]);

// Text reduced to what matters for comparing: lower case, no accents, brackets, quotation
// marks or full stops, plain apostrophes inside words only, single spaces.
// "(SUITE.)", "“suite”" and "suite" come out the same. Only the first 400 characters are
// looked at: nothing compared here (a title, a marker, a date) is longer, and the patterns
// below are slow on very long text.
const LONGEST_COMPARED = 400;

export function plain(text: string): string {
  return text
    .slice(0, LONGEST_COMPARED)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[‘’‚‛`]/g, "'")
    .replace(/[()[\]{}.…:;,!?"“”„‟«»]/g, " ")
    .replace(/\s*[-–—]+\s*/g, " ")
    .replace(/(^|\s)'+|'+(?=\s|$)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();
}

function plainList(lists: (Markers | undefined)[]): string[] {
  const found = new Set<string>();
  for (const markers of lists) {
    for (const list of Object.values(markers ?? {})) {
      for (const marker of list) {
        const words = plain(marker);
        if (words === "") continue;
        found.add(words);
        // Letters written with full stops are also known without them: "t s v p" → "tsvp".
        if (/^(\w )+\w$/.test(words)) found.add(words.replace(/ /g, ""));
      }
    }
  }
  return [...found].sort((a, b) => b.length - a.length);
}

// The common markers and the template's, in every language (a family often mixes them),
// longest first so "suite et fin" wins over "suite".
export function allMarkers(template?: { markers?: Markers; onward?: Markers }): MarkerSet {
  const either = plainList([COMMON_MARKERS, template?.markers]);
  const onward = plainList([COMMON_ONWARD_MARKERS, template?.onward]);
  return { either, onward, all: [...new Set([...either, ...onward])].sort((a, b) => b.length - a.length) };
}

// The same markers exactly as listed ("T.S.V.P.", "à suivre"), without repeats: examples
// for the model's prompt, so it knows what a marker looks like.
export function markerWords(template?: { markers?: Markers; onward?: Markers }): string[] {
  const lists = [COMMON_MARKERS, template?.markers, COMMON_ONWARD_MARKERS, template?.onward];
  return [...new Set(lists.flatMap((markers) => Object.values(markers ?? {}).flat()))];
}

// Whether `words` (already plain) is a marker and nothing else: the marker itself,
// possibly followed by "on next page", "from page 1" and the like.
function isOnlyMarker(words: string, markers: string[]): boolean {
  return markers.some((marker) => {
    if (words === marker) return true;
    if (!words.startsWith(marker + " ")) return false;
    return words
      .slice(marker.length + 1)
      .split(" ")
      .every((word) => AFTER_A_MARKER.has(word) || /^\d+$/.test(word));
  });
}

// "(p. 2)", "[2/3]", "(page 2 of 3)": a page reference in brackets at the end of a line.
const BRACKETS_AT_END = /^(.*\S)\s*(\([^()]+\)|\[[^[\]]+\])\s*\.?$/;
const PAGE_REFERENCE = /^(p|pg|page|pages)? ?\d+( ?(\/|of|de|sur) ?\d+)?$/;

// A dash with a space before it, or a comma: "Tarte au sucre - suite", "Tarte au sucre, suite".
// A hyphen inside a word ("Tarte-suite") sets nothing apart.
const DASH_AT_END = /^(.*\S)(?:\s+[-–—]\s*|\s*,\s*)([^-–—,]+?)\s*\.?$/;

// A marker is a few words. A longer line is never searched, which also keeps the patterns
// above from being run over a very long line.
const LONGEST_LINE = 200;

// The text without page references in brackets at its end: "Tarte au sucre (p. 2)" is
// "Tarte au sucre". "" for a line too long to hold a marker.
function withoutPageReference(text: string): string {
  let written = text.trim();
  if (written.length > LONGEST_LINE) return "";
  for (;;) {
    const page = BRACKETS_AT_END.exec(written);
    if (!page || !PAGE_REFERENCE.test(plain(page[2]))) return written;
    written = page[1];
  }
}

export type FoundMarker = {
  marker: string; // exactly as written
  rest: string; // what is left without it; "" if the text is nothing but the marker
  apart: "whole" | "brackets" | "dash"; // how the marker stands apart from the rest
};

// A marker in a piece of text, exactly as written, and what is left without it.
// - The whole text is a marker: "(SUITE)", "Continued from other side", "T.S.V.P."
// - The text ends with one, set apart by brackets, a spaced dash or a comma:
//   "Tarte au sucre (suite)". A page reference in brackets after it is passed over:
//   "Tarte au sucre (suite) (p. 2)".
// Null if there is none, or if the text is over 200 characters. A marker in the middle
// of a sentence is just a word.
export function findMarker(text: string, markers: string[]): FoundMarker | null {
  const written = withoutPageReference(text);
  if (written === "") return null;
  if (isOnlyMarker(plain(written), markers)) return { marker: written, rest: "", apart: "whole" };

  const brackets = BRACKETS_AT_END.exec(written);
  if (brackets && isOnlyMarker(plain(brackets[2]), markers)) {
    return { marker: brackets[2], rest: brackets[1].trim(), apart: "brackets" };
  }
  const dash = DASH_AT_END.exec(written);
  if (dash && isOnlyMarker(plain(dash[2]), markers)) {
    return { marker: dash[2].trim(), rest: dash[1].trim(), apart: "dash" };
  }
  return null;
}

// ── 2. What is known about one part ──────────────────────────────────────────

export type Continuity = {
  startsMidway: boolean; // begins in the middle of a document
  endsCutOff: boolean; // stops before its end
  startMarker: string; // a marker at its start, as written; "" if none
  endMarker: string; // a marker at its end, as written; "" if none
  pageNumber: number | null; // the page number written on the paper
  pageOf: number | null; // "page 2 of 3": the 3
  pageDate: string; // a date written on the page, as written; "" if none
  standalone: boolean; // the visitor said this is not part of something else
};

export const NO_CONTINUITY: Continuity = {
  startsMidway: false,
  endsCutOff: false,
  startMarker: "",
  endMarker: "",
  pageNumber: null,
  pageOf: null,
  pageDate: "",
  standalone: false,
};

// A page number as written on the paper: "2", "p. 2", "- 2 -", "page 2 of 3", "2/3",
// "page 2 sur 3". Null if no number can be read from it. `of` may come separately.
// A total is only a total when the paper says so: "p. 10-11" is page 10, not 10 of 11.
// A page number is a few characters: anything over 40 is not read.
const LONGEST_PAGE_NUMBER = 40;

export function readPageNumber(written: string, writtenOf = ""): { number: number; of: number | null } | null {
  if (written.length > LONGEST_PAGE_NUMBER || writtenOf.length > LONGEST_PAGE_NUMBER) return null;
  const words = plain(written);
  const withTotal = /(\d+) ?(?:\/|of|de|sur) ?(\d+)/.exec(words);
  const number = Number(withTotal?.[1] ?? /\d+/.exec(words)?.[0] ?? NaN);
  if (!Number.isInteger(number) || number < 1 || number > 999) return null;
  const total = Number(/\d+/.exec(plain(writtenOf))?.[0] ?? withTotal?.[2] ?? NaN);
  return { number, of: Number.isInteger(total) && total >= number && total <= 999 ? total : null };
}

// What the writer wrote, and only that: fields and lines the visitor added are left out.
type Written = Pick<SavedFields, "values" | "unwritten">;

// The part's title as the writer wrote it (the one definition: documentTitle in
// lib/review.ts). "" if the writer gave none, even if the visitor typed one.
function writtenTitle(specs: FieldSpec[], { values, unwritten }: Written): string {
  const key = specs.find((spec) => spec.kind === "text")?.key;
  return key === undefined || unwritten.includes(key) ? "" : documentTitle(specs, values);
}

// The last line the writer wrote in the document: the last written line of its last field
// that holds any. A section's label is a heading, not a line.
function lastWrittenLine(specs: FieldSpec[], { values, unwritten }: Written): string {
  for (const spec of [...specs].reverse()) {
    let lines: string[] = [];
    if (spec.kind === "longText") {
      if (!unwritten.includes(spec.key)) lines = fieldText(values, spec.key).split("\n");
    } else if (spec.kind === "list") {
      lines = asLines(values[spec.key])
        .filter((line) => line.origin === "written")
        .map((line) => line.text);
    } else if (spec.kind === "sections") {
      lines = asSections(values[spec.key]).flatMap((section) =>
        section.blocks.flatMap((block) =>
          block.lines.filter((line) => line.origin === "written").map((line) => line.text),
        ),
      );
    }
    // A one-line field (a title, a date) is not where a document ends.
    const last = lines.map((line) => line.trim()).filter((line) => line !== "").at(-1);
    if (last) return last;
  }
  return "";
}

// For a page read before continuity was recorded: what the saved text itself shows.
// - Its title is nothing but a marker, or ends with one: it starts mid-way. A missing
//   title alone says nothing (many cards have none), and neither does a marker that only
//   points onward ("Pie crust - see page 4").
// - Its last written line is nothing but a marker, or closes with one in brackets
//   ("Cuire 30 min. (suite au verso)"): it ends cut off.
// Page numbers and dates were not kept for those pages, so they stay unknown.
// The saved text is only read, never changed.
export function continuityFromText(specs: FieldSpec[], fields: Written, markers: MarkerSet): Continuity {
  const start = findMarker(writtenTitle(specs, fields), markers.either);
  const found = findMarker(lastWrittenLine(specs, fields), markers.all);
  const end = found && found.apart !== "dash" ? found : null;
  return {
    ...NO_CONTINUITY,
    startsMidway: start !== null,
    startMarker: start?.marker ?? "",
    endsCutOff: end !== null,
    endMarker: end?.marker ?? "",
  };
}

// For comparing two parts only, never for showing or saving: the title without its
// marker or a page reference in brackets. "Tarte au sucre (suite)", "Tarte au sucre (2)"
// and "Tarte au sucre (voir au verso)" all compare as "Tarte au sucre"; a title that is
// only a marker compares as "". An onward marker counts only in brackets, so "Eggs, over"
// stays "Eggs, over".
export function titleWithoutMarker(title: string, markers: MarkerSet): string {
  const either = findMarker(title, markers.either);
  if (either) return either.rest;
  const onward = findMarker(title, markers.onward);
  if (onward && onward.apart !== "dash") return onward.rest;
  return title.length > LONGEST_LINE ? title.trim() : withoutPageReference(title);
}

// ── 3. Ranking ───────────────────────────────────────────────────────────────

// One part (one saved document on one page), as the ranking needs it.
export type Part = {
  id: string;
  template: string;
  pageId: string;
  title: string; // for comparing only: without marker or page reference (see titleWithoutMarker)
  firstOnPage: boolean;
  lastOnPage: boolean;
  batchId: string; // the pick its page was uploaded in; "" if unknown
  positionInBatch: number;
  savedAt: number; // when its page was kept, in milliseconds
  document: string; // the same for every part already joined together; its own id when alone
  hasEarlierPart: boolean; // already joined to a part before it
  hasNextPart: boolean; // already joined to a part that follows it
  continuity: Continuity;
};

export type Reason = "page-number" | "date" | "cut-off" | "same-title" | "next-in-pick";

export type Candidate = { part: Part; reasons: Reason[] };

// Whether to ask about this part at all: it is the first thing on its page, it is not
// already joined to something before it, the visitor has not said to leave it alone, and
// there is a sign that it carries on from elsewhere: it starts mid-way, carries a marker,
// or the paper numbers it past page 1. A missing title alone is not a sign. A page number
// alone is one only if the part has no title of its own, or shares its title with one of
// `others` on another page: in a numbered notebook every page has its own title.
export function looksLikeTheRest(part: Part, others: Part[] = []): boolean {
  const known = part.continuity;
  if (known.standalone || !part.firstOnPage || part.hasEarlierPart) return false;
  if (known.startsMidway || known.startMarker !== "") return true;
  if ((known.pageNumber ?? 1) <= 1) return false;
  return (
    part.title === "" ||
    others.some(
      (other) =>
        other.id !== part.id &&
        other.template === part.template &&
        other.pageId !== part.pageId &&
        sameTitle(part, other),
    )
  );
}

function sameTitle(a: Part, b: Part): boolean {
  return a.title !== "" && plain(a.title) === plain(b.title);
}

// Both name something, and not the same thing.
function titlesDiffer(a: Part, b: Part): boolean {
  return a.title !== "" && b.title !== "" && plain(a.title) !== plain(b.title);
}

function samePick(a: Part, b: Part): boolean {
  return a.batchId !== "" && a.batchId === b.batchId;
}

function reasonsFor(rest: Part, earlier: Part): Reason[] {
  const reasons: Reason[] = [];
  const a = earlier.continuity;
  const b = rest.continuity;
  const totalsAgree = a.pageOf === null || b.pageOf === null || a.pageOf === b.pageOf;
  const nextNumber = a.pageNumber !== null && b.pageNumber !== null && b.pageNumber === a.pageNumber + 1;
  // Many unrelated pages are numbered 1: a number only counts in the same pick or under the same title.
  if (nextNumber && totalsAgree && (samePick(rest, earlier) || sameTitle(rest, earlier))) reasons.push("page-number");
  if (a.pageDate !== "" && plain(a.pageDate) === plain(b.pageDate)) reasons.push("date");
  if (a.endsCutOff || a.endMarker !== "") reasons.push("cut-off");
  if (sameTitle(rest, earlier)) reasons.push("same-title");
  if (samePick(rest, earlier) && earlier.positionInBatch === rest.positionInBatch - 1) reasons.push("next-in-pick");
  return reasons;
}

// In the order asked for: page numbers on the paper, then dates, then the text, then
// upload order. Each is worth more than everything after it put together.
const WEIGHT: Record<Reason, number> = { "page-number": 16, date: 8, "cut-off": 4, "same-title": 2, "next-in-pick": 1 };

const MOST_CANDIDATES = 5;

// How many pages apart two parts are in the same pick; parts of other picks all count as far.
function distanceInPick(rest: Part, other: Part): number {
  return samePick(rest, other) ? Math.abs(other.positionInBatch - rest.positionInBatch) : Number.MAX_SAFE_INTEGER;
}

// The parts `rest` most likely follows, best guess first, and whether one of them is a
// clear match. Only parts of the same template, on another page, not already joined to
// `rest`, that end their page, have nothing joined after them and show at least one
// reason can be followed. A candidate whose title names something else comes after all
// the others and is never a clear match.
// Clear match: the one candidate with the next page number on the paper, or, with no
// numbers, the one that both ends cut off and is the page just before in the same pick. If the two rules point at different parts, nothing is clear.
// A clear match only decides which question is shown; it never joins or preselects.
export function rankCandidates(rest: Part, others: Part[]): { candidates: Candidate[]; clear: Candidate | null } {
  const scored = others
    .filter(
      (part) =>
        part.id !== rest.id &&
        part.document !== rest.document &&
        part.template === rest.template &&
        part.pageId !== rest.pageId &&
        part.lastOnPage &&
        !part.hasNextPart,
    )
    .map((part) => {
      const reasons = reasonsFor(rest, part);
      return {
        part,
        reasons,
        score: reasons.reduce((sum, reason) => sum + WEIGHT[reason], 0),
        differs: titlesDiffer(rest, part),
      };
    })
    .filter((candidate) => candidate.reasons.length > 0)
    .sort(
      (a, b) =>
        Number(a.differs) - Number(b.differs) ||
        b.score - a.score ||
        // then pages kept before this one, the nearest in time first
        Number(b.part.savedAt <= rest.savedAt) - Number(a.part.savedAt <= rest.savedAt) ||
        Math.abs(a.part.savedAt - rest.savedAt) - Math.abs(b.part.savedAt - rest.savedAt) ||
        // then, in this part's own pick, the nearest page
        distanceInPick(rest, a.part) - distanceInPick(rest, b.part) ||
        (a.part.id < b.part.id ? -1 : a.part.id > b.part.id ? 1 : 0),
    );

  const sure = scored.filter((candidate) => !candidate.differs);
  const numbered = sure.filter((candidate) => candidate.reasons.includes("page-number"));
  const adjacent = sure.filter(
    (candidate) => candidate.reasons.includes("next-in-pick") && candidate.reasons.includes("cut-off"),
  );
  let clear = numbered.length === 1 ? numbered[0] : numbered.length === 0 && adjacent.length === 1 ? adjacent[0] : null;
  if (clear && adjacent.length === 1 && adjacent[0] !== clear) clear = null;

  const candidates = scored.slice(0, MOST_CANDIDATES).map(({ part, reasons }) => ({ part, reasons }));
  return { candidates, clear: clear ? { part: clear.part, reasons: clear.reasons } : null };
}

// ── 4. Reading and storing ───────────────────────────────────────────────────

const LONGEST_DATE = 100;

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

// A piece of text the model may leave out: "" if left out, null if it is not text.
function optionalText(value: unknown): string | null {
  if (value === undefined || value === null) return "";
  return typeof value === "string" ? value.trim() : null;
}

// What the model reported when it read a page, as a Continuity. The answer is untrusted:
// null if it is not in the shape asked for (lib/transcribe.ts then refuses the whole answer).
// - `page`: { number?, of?, date? }, each as written on the paper. May be left out.
// - `flags`, for one document: { startsMidway, endsCutOff, startMarker?, endMarker? }.
// Text that is too long to be what it claims (a marker over 200 characters, a page number
// over 40) is dropped, not kept; a date is cut at 100 characters.
export function continuityFromAnswer(page: unknown, flags: unknown): Continuity | null {
  const paper = page === undefined || page === null ? {} : asRecord(page);
  const said = asRecord(flags);
  if (!paper || !said) return null;
  if (typeof said.startsMidway !== "boolean" || typeof said.endsCutOff !== "boolean") return null;

  const [number, of, date] = [optionalText(paper.number), optionalText(paper.of), optionalText(paper.date)];
  const [startMarker, endMarker] = [optionalText(said.startMarker), optionalText(said.endMarker)];
  if (number === null || of === null || date === null || startMarker === null || endMarker === null) return null;

  const read = readPageNumber(number, of);
  return {
    startsMidway: said.startsMidway,
    endsCutOff: said.endsCutOff,
    startMarker: startMarker.length > LONGEST_LINE ? "" : startMarker,
    endMarker: endMarker.length > LONGEST_LINE ? "" : endMarker,
    pageNumber: read?.number ?? null,
    pageOf: read?.of ?? null,
    pageDate: date.slice(0, LONGEST_DATE),
    standalone: false,
  };
}

// The keys a part's `source` entry carries beside page_id and position. starts_midway and
// ends_cut_off are always written, so their presence says "continuity was recorded when
// this page was read"; the others only when there is something to say.
export type SourceKeys = {
  starts_midway: boolean;
  ends_cut_off: boolean;
  start_marker?: string;
  end_marker?: string;
  page_number?: number;
  page_of?: number;
  page_date?: string;
  standalone?: true;
};

export function toSourceKeys(known: Continuity): SourceKeys {
  return {
    starts_midway: known.startsMidway,
    ends_cut_off: known.endsCutOff,
    ...(known.startMarker !== "" && { start_marker: known.startMarker }),
    ...(known.endMarker !== "" && { end_marker: known.endMarker }),
    ...(known.pageNumber !== null && { page_number: known.pageNumber }),
    ...(known.pageOf !== null && { page_of: known.pageOf }),
    ...(known.pageDate !== "" && { page_date: known.pageDate }),
    ...(known.standalone && { standalone: true as const }),
  };
}

// The Continuity kept in a `source` entry. Null if none was recorded: the page was read
// before continuity was kept, and continuityFromText is used instead. The entry comes from
// the database, but is read as carefully as anything else: a key of the wrong type is ignored.
export function fromSourceEntry(entry: unknown): Continuity | null {
  const kept = asRecord(entry);
  if (!kept || typeof kept.starts_midway !== "boolean" || typeof kept.ends_cut_off !== "boolean") return null;
  const text = (value: unknown, longest: number) =>
    typeof value === "string" && value.length <= longest ? value : "";
  const count = (value: unknown) =>
    typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= 999 ? value : null;
  return {
    startsMidway: kept.starts_midway,
    endsCutOff: kept.ends_cut_off,
    startMarker: text(kept.start_marker, LONGEST_LINE),
    endMarker: text(kept.end_marker, LONGEST_LINE),
    pageNumber: count(kept.page_number),
    pageOf: count(kept.page_of),
    pageDate: text(kept.page_date, LONGEST_DATE),
    standalone: kept.standalone === true,
  };
}

// Whether the visitor said to leave this part alone. Read apart from fromSourceEntry,
// because it can be said about a page read before continuity was kept, whose entry has no
// other keys: there, continuityFromText supplies the rest and this supplies `standalone`.
export function saidStandalone(entry: unknown): boolean {
  return asRecord(entry)?.standalone === true;
}

// ── 5. The questions ─────────────────────────────────────────────────────────

// What a part's `source` entry and, where that holds no continuity, its saved text say
// about it. `text` is called only when it is needed (a page read before continuity was
// kept, or changed by a same-page merge): it returns continuityFromText for the part.
// "Keep separate" is read from the entry either way.
export function continuityOf(entry: unknown, text: () => Continuity): Continuity {
  return fromSourceEntry(entry) ?? { ...text(), standalone: saidStandalone(entry) };
}

export type Question = { candidates: Candidate[]; clear: Candidate | null };

// For every part of a library (one owner's), the question to ask about it, by part id.
// A part has a question only if it looks like the rest of something and there is at least
// one part it could follow. Nothing here joins or preselects: `clear` only says which
// wording to use (see rankCandidates).
export function questionsFor(parts: Part[]): Map<string, Question> {
  const questions = new Map<string, Question>();
  for (const part of parts) {
    if (!looksLikeTheRest(part, parts)) continue;
    const ranked = rankCandidates(part, parts);
    if (ranked.candidates.length > 0) questions.set(part.id, ranked);
  }
  return questions;
}
