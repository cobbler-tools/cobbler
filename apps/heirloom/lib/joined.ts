// A joined document shown as one: one title, one continuous text (see "Change 5" in
// docs/plans/continued-documents.md). Template-agnostic and browser-safe: pure functions
// over plain data, by field kind. Nothing here knows what a recipe is.
// Every part stays its own row. This file only builds what is shown, and puts an edit
// back into the parts.
// 1. composeParts: the one document shown, and a plan of where each shown piece is stored.
//    - Title: the first part's, without its marker. A later part's title that names
//      something else is shown as a heading of its own before that part's sections.
//    - Sections and lists: the parts' one after another. A later part that starts with an
//      unlabeled section carries on in the section before it (the seam).
//    - One-line fields: the first part that has one. Long text: the parts' texts, a line
//      break between.
//    - A line that is nothing but a marker ("T.S.V.P.", "(suite)") at the very end of a
//      part, or the very start of a later one, is left out. It stays stored, in its place.
// 2. splitParts: after an edit, each part as it should now be stored, and the plan for
//    the document as it now stands on screen. A part the edit did not touch comes back as
//    the very same object.
//    - Each line stays in the part it came from. The boundary between two parts is fixed
//      by the lines that did not move; only a line that was moved, or is new, takes the
//      part of where it now sits.
//    - A section or block holding lines of two parts is stored as two.
//    - Hidden marker lines are put back: an end marker as the last line of its part, a
//      start marker as the first.
// The document on screen is not rebuilt from the parts after each edit: it is what the
// visitor sees, and the plan follows it. Composing again (on reload) may show the same
// text grouped a little differently; see "Later" in the plan.
import { findMarker, plain, titleWithoutMarker, type MarkerSet } from "./continuity";
import {
  asLines,
  asSections,
  documentTitle,
  fieldText,
  newId,
  type ReviewBlock,
  type ReviewDocument,
  type ReviewLabel,
  type ReviewLine,
  type ReviewSection,
  type ReviewValue,
  type ReviewValues,
} from "./review";
import type { FieldSpec } from "./templates/types";

// A marker line that is stored but not shown, and where it was.
type Hidden = {
  key: string; // the field it is in
  line: ReviewLine;
  block: ReviewBlock | null; // as stored; null in a list field
  section: ReviewSection | null; // as stored; null in a list field
  blockHidden: boolean; // its block held nothing else, so the block is not shown either
  sectionHidden: boolean; // nor is its section
  // Ids for a block and a section of its own, made once if it ever needs them, so the
  // part it is in does not look changed after every edit.
  spareBlockId?: string;
  spareSectionId?: string;
};

// One part's stretch of a long text field, as positions in the text shown.
type Segment = { part: number; start: number; end: number };

// Where everything shown is stored. Parts are numbered from 0, in order.
export type Plan = {
  owner: Map<string, number>; // every shown section, block and line, by id → its part
  pieces: Map<string, Map<number, string>>; // a shown section or block → its id in each part that stores a piece of it
  titles: Map<string, number>; // a shown heading that is a later part's title → that part
  titleSuffix: string; // the first title's marker, exactly as written, with the space before it
  textFrom: Record<string, number>; // a one-line field → the part it is shown from
  segments: Record<string, Segment[]>; // a long text field → each part's stretch
  hidden: { start: Hidden | null; end: Hidden | null }[]; // per part
};

export type Joined = { document: ReviewDocument; plan: Plan };

const emptyLabel = (): ReviewLabel => ({ text: "", origin: "added" });

function rawText(values: ReviewValues, key: string): string {
  const value = values[key];
  return typeof value === "string" ? value : "";
}

// ── Markers ──────────────────────────────────────────────────────────────────

const isWritten = (line: ReviewLine) => line.origin === "written" && line.text.trim() !== "";

// Only the writer's own line, and only when it is nothing but a marker.
function isMarkerLine(line: ReviewLine | undefined, markers: string[]): line is ReviewLine {
  return line !== undefined && line.origin === "written" && findMarker(line.text, markers)?.apart === "whole";
}

// The marker line that ends a part (or starts it), if the part has one exactly there:
// it is the last (first) line the writer wrote, and nothing stands after (before) it in
// its field. A part that ends in long text has none: markers inside long text stay shown.
function hiddenLine(specs: FieldSpec[], part: ReviewDocument, markers: string[], atEnd: boolean): Hidden | null {
  const pick = <T>(items: T[]): T | undefined => (atEnd ? items.at(-1) : items[0]);
  for (const spec of atEnd ? [...specs].reverse() : specs) {
    const key = spec.key;
    if (spec.kind === "text") continue; // a title or a date is not where a part begins or ends
    if (spec.kind === "longText") {
      if (!part.unwritten.includes(key) && fieldText(part.values, key) !== "") return null;
      continue;
    }
    if (spec.kind === "list") {
      const lines = asLines(part.values[key]);
      const written = lines.filter(isWritten);
      if (written.length === 0) continue;
      const line = pick(lines);
      if (line !== pick(written) || !isMarkerLine(line, markers)) return null;
      return { key, line, block: null, section: null, blockHidden: false, sectionHidden: false };
    }
    const sections = asSections(part.values[key]);
    const written = sections.flatMap((section) => section.blocks.flatMap((block) => block.lines.filter(isWritten)));
    if (written.length === 0) continue;
    const section = pick(sections);
    const block = section && pick(section.blocks);
    const line = block && pick(block.lines);
    if (!section || !block || line !== pick(written) || !isMarkerLine(line, markers)) return null;
    return { key, line, block, section, blockHidden: false, sectionHidden: false };
  }
  return null;
}

// A part's sections without its hidden lines. A block left with nothing is not shown, nor
// a section with no label and nothing left. Untouched sections are the stored objects.
function shownSections(stored: ReviewSection[], hidden: Hidden[]): ReviewSection[] {
  if (hidden.length === 0) return stored;
  const gone = new Set(hidden.map((one) => one.line));
  return stored.flatMap((section) => {
    let touched = false;
    const blocks = section.blocks.flatMap((block) => {
      const lines = block.lines.filter((line) => !gone.has(line));
      if (lines.length === block.lines.length) return [block];
      touched = true;
      if (lines.length > 0) return [{ ...block, lines }];
      for (const one of hidden) if (one.block === block) one.blockHidden = true;
      return [];
    });
    if (!touched) return [section];
    if (blocks.length > 0 || section.label.text.trim() !== "") return [{ ...section, blocks }];
    for (const one of hidden) if (one.section === section) one.sectionHidden = true;
    return [];
  });
}

// The first title without its marker: "Tarte au sucre (voir au verso)" is shown as
// "Tarte au sucre", and " (voir au verso)" is kept to be put back after whatever is typed.
// A title that is nothing but a marker is shown as it is.
function splitTitle(title: string, markers: MarkerSet): { shown: string; suffix: string } {
  const onward = findMarker(title, markers.onward);
  const found = findMarker(title, markers.either) ?? (onward && onward.apart !== "dash" ? onward : null);
  const lead = title.length - title.trimStart().length;
  if (!found || found.rest === "" || !title.startsWith(found.rest, lead)) return { shown: title, suffix: "" };
  const cut = lead + found.rest.length;
  return { shown: title.slice(0, cut), suffix: title.slice(cut) };
}

// ── 1. Composing ─────────────────────────────────────────────────────────────

// The one document shown for these parts (in order), and its plan. Null if there is no
// part, or if two parts hold a piece with the same id: they cannot be told apart then,
// and nothing should be saved from a view of them.
export function composeParts(specs: FieldSpec[], parts: ReviewDocument[], markers: MarkerSet): Joined | null {
  const first = parts[0];
  if (!first) return null;

  const titleKey = specs.find((spec) => spec.kind === "text")?.key ?? null;
  const sectionsKey = specs.find((spec) => spec.kind === "sections")?.key ?? null;
  const plan: Plan = {
    owner: new Map(),
    pieces: new Map(),
    titles: new Map(),
    titleSuffix: "",
    textFrom: {},
    segments: {},
    hidden: parts.map((part, at) => {
      const start = at > 0 ? hiddenLine(specs, part, markers.either, false) : null;
      const end = at < parts.length - 1 ? hiddenLine(specs, part, markers.all, true) : null;
      return { start, end: end && end.line === start?.line ? null : end };
    }),
  };

  let clash = false;
  const claim = (id: string, part: number) => {
    if (plan.owner.has(id)) clash = true;
    plan.owner.set(id, part);
  };
  const piece = (shownId: string, part: number, storedId: string) => {
    const known = plan.pieces.get(shownId) ?? new Map<number, string>();
    plan.pieces.set(shownId, known.set(part, storedId));
  };
  const claimBlock = (block: ReviewBlock, part: number) => {
    claim(block.id, part);
    piece(block.id, part, block.id);
    for (const line of block.lines) claim(line.id, part);
  };

  // A later part's title that names something else gets a heading of its own. Only where
  // the template has sections to put it in.
  const compared = (part: ReviewDocument) => plain(titleWithoutMarker(documentTitle(specs, part.values), markers));
  const firstTitle = compared(first);
  const ownTitle = parts.map(
    (part, at) => at > 0 && titleKey !== null && sectionsKey !== null && compared(part) !== "" && compared(part) !== firstTitle,
  );

  const values: ReviewValues = {};
  const unwritten: string[] = [];
  const blended: string[] = [];
  const inkOf = (key: string, part: ReviewDocument) => {
    if (part.unwritten.includes(key)) unwritten.push(key);
    if (part.blended.includes(key)) blended.push(key);
  };

  for (const spec of specs) {
    const key = spec.key;
    if (spec.kind === "text" && key === titleKey) {
      const title = rawText(first.values, key);
      // Only the writer's own words are ever hidden.
      const { shown, suffix } = first.unwritten.includes(key) ? { shown: title, suffix: "" } : splitTitle(title, markers);
      values[key] = shown;
      plan.titleSuffix = suffix;
      inkOf(key, first);
    } else if (spec.kind === "text") {
      const from = Math.max(0, parts.findIndex((part) => fieldText(part.values, key) !== ""));
      values[key] = rawText(parts[from].values, key);
      plan.textFrom[key] = from;
      inkOf(key, parts[from]);
    } else if (spec.kind === "longText") {
      const segments: Segment[] = [];
      let text = "";
      parts.forEach((part, at) => {
        const own = rawText(part.values, key);
        if (own.trim() === "") return;
        if (segments.length > 0) text += "\n";
        segments.push({ part: at, start: text.length, end: text.length + own.length });
        text += own;
      });
      values[key] = text;
      plan.segments[key] = segments;
      inkOf(key, parts[segments[0]?.part ?? 0]);
    } else if (spec.kind === "list") {
      values[key] = parts.flatMap((part, at) => {
        const { start, end } = plan.hidden[at];
        const lines = asLines(part.values[key]).filter((line) => line !== start?.line && line !== end?.line);
        for (const line of lines) claim(line.id, at);
        return lines;
      });
    } else {
      const shown: ReviewSection[] = [];
      parts.forEach((part, at) => {
        if (ownTitle[at] && key === sectionsKey && titleKey !== null) {
          const label: ReviewLabel = {
            text: rawText(part.values, titleKey),
            origin: part.unwritten.includes(titleKey) ? "added" : "written",
            ...(part.blended.includes(titleKey) && { blend: true }),
          };
          const heading: ReviewSection = { id: `title-${part.id}`, label, blocks: [] };
          claim(heading.id, at);
          plan.titles.set(heading.id, at);
          shown.push(heading);
        }
        const { start, end } = plan.hidden[at];
        const hidden = [start, end].filter((one): one is Hidden => one !== null && one.key === key);
        shownSections(asSections(part.values[key]), hidden).forEach((section, index) => {
          const last = shown.at(-1);
          // The seam: this part starts without a label of its own, so it carries on.
          const continues =
            at > 0 && index === 0 && !ownTitle[at] && last !== undefined &&
            section.label.text.trim() === "" && section.blocks.length > 0;
          if (!continues) {
            claim(section.id, at);
            piece(section.id, at, section.id);
            for (const block of section.blocks) claimBlock(block, at);
            shown.push(section);
            return;
          }
          const blocks = [...last.blocks];
          let rest = section.blocks;
          const tail = blocks.at(-1);
          const head = rest[0];
          // The same kind of block on both sides: its lines carry on, under one heading.
          if (tail && head.kind === tail.kind && head.lines.length > 0) {
            blocks[blocks.length - 1] = { ...tail, lines: [...tail.lines, ...head.lines] };
            piece(tail.id, at, head.id);
            for (const line of head.lines) claim(line.id, at);
            rest = rest.slice(1);
          }
          for (const block of rest) claimBlock(block, at);
          shown[shown.length - 1] = { ...last, blocks: [...blocks, ...rest] };
          piece(last.id, at, section.id);
        });
      });
      values[key] = shown;
    }
  }

  if (clash) return null;
  return {
    document: { id: first.id, source: first.source, language: first.language, values, unwritten, blended, headings: first.headings },
    plan,
  };
}

// Only some of the parts, shown the way the whole document shows them: under the
// document's title, with the same markers left out. The other parts are composed as
// empty. For reading and printing only: it comes with no plan, so nothing can be split
// back or saved from it.
export function composeOnly(
  specs: FieldSpec[],
  parts: ReviewDocument[],
  markers: MarkerSet,
  keep: (at: number) => boolean,
): ReviewDocument | null {
  const titleKey = specs.find((spec) => spec.kind === "text")?.key ?? null;
  const emptied = parts.map((part, at) => {
    if (keep(at)) return part;
    const values: ReviewValues = {};
    for (const spec of specs) {
      if (spec.kind === "text" || spec.kind === "longText") {
        values[spec.key] = at === 0 && spec.key === titleKey ? rawText(part.values, spec.key) : "";
      } else values[spec.key] = [];
    }
    return { ...part, values };
  });
  return composeParts(specs, emptied, markers)?.document ?? null;
}

// ── 2. Splitting ─────────────────────────────────────────────────────────────

// The same content, whatever the order of an object's keys.
function same(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (typeof a !== "object" || typeof b !== "object" || a === null || b === null) return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const keysA = Object.keys(a).filter((key) => (a as Record<string, unknown>)[key] !== undefined);
  const keysB = Object.keys(b).filter((key) => (b as Record<string, unknown>)[key] !== undefined);
  return (
    keysA.length === keysB.length &&
    keysA.every((key) => same((a as Record<string, unknown>)[key], (b as Record<string, unknown>)[key]))
  );
}

// Which part each item now belongs to, given the part each came from (undefined for a
// new item), in the order they now stand. The longest run of items whose parts never go
// back keeps its parts: those did not move. Every other item takes the part of the
// nearest kept item before it, or after it at the very start.
// When two neighbours have changed places across a boundary, either could be the one that
// moved: the later part's item is then taken into the earlier part.
function settle(known: (number | undefined)[], count: number): number[] {
  const best = Array.from({ length: count }, () => ({ length: 0, at: -1 })); // the longest run ending in each part
  const before: number[] = [];
  known.forEach((part, at) => {
    before[at] = -1;
    if (part === undefined) return;
    let longest = 0;
    for (let earlier = 0; earlier <= part; earlier += 1) {
      if (best[earlier].length > longest) {
        longest = best[earlier].length;
        before[at] = best[earlier].at;
      }
    }
    if (longest + 1 >= best[part].length) best[part] = { length: longest + 1, at };
  });

  const end = best.reduce((longest, run) => (run.length > longest.length ? run : longest), { length: 0, at: -1 });
  const kept = new Set<number>();
  for (let at = end.at; at !== -1; at = before[at]) kept.add(at);

  const firstKept = known.find((_, at) => kept.has(at)) ?? 0;
  let last = firstKept;
  return known.map((part, at) => {
    if (kept.has(at) && part !== undefined) last = part;
    return last;
  });
}

// A long text field after an edit: the new text of each part whose text changed, and
// each part's stretch of the text now shown. The edit is the stretch between what is
// unchanged at the end and at the start. It goes to the part it falls in; at a boundary,
// or across one, to the earlier part, which then also takes what is left of the later.
function splitText(was: string, now: string, known: Segment[]): { texts: Map<number, string>; segments: Segment[] } {
  const segments = known.length > 0 ? known : [{ part: 0, start: 0, end: was.length }];
  let tail = 0;
  while (tail < was.length && tail < now.length && was[was.length - 1 - tail] === now[now.length - 1 - tail]) tail += 1;
  let head = 0;
  while (head < was.length - tail && head < now.length - tail && was[head] === now[head]) head += 1;
  const wasEnd = was.length - tail;
  const grown = now.length - was.length;

  const from = segments.findIndex((segment) => head <= segment.end);
  const to = Math.max(from, segments.findLastIndex((segment) => wasEnd >= segment.start));
  const text = now.slice(segments[from].start, wasEnd + grown) + was.slice(wasEnd, segments[to].end);

  const texts = new Map<number, string>([[segments[from].part, text]]);
  for (const emptied of segments.slice(from + 1, to + 1)) texts.set(emptied.part, "");
  return {
    texts,
    segments: [
      ...segments.slice(0, from),
      { part: segments[from].part, start: segments[from].start, end: segments[from].start + text.length },
      ...segments.slice(to + 1).map((segment) => ({ ...segment, start: segment.start + grown, end: segment.end + grown })),
    ],
  };
}

const inUse = (id: string, sections: ReviewSection[]) =>
  sections.some((section) => section.id === id || section.blocks.some((block) => block.id === id));

// A hidden marker put back into its part's sections: a start marker as the very first
// line, an end marker as the very last. In the block and section it was in when those
// still stand there; otherwise in a block of the same kind, in a section of its own.
function putBack(sections: ReviewSection[], hidden: Hidden, atEnd: boolean): ReviewSection[] {
  const section = hidden.section as ReviewSection;
  const block = hidden.block as ReviewBlock;
  const join = <T>(items: T[], item: T): T[] => (atEnd ? [...items, item] : [item, ...items]);
  const swap = <T>(items: T[], item: T): T[] => (atEnd ? [...items.slice(0, -1), item] : [item, ...items.slice(1)]);

  const blockId = () => (inUse(block.id, sections) ? (hidden.spareBlockId ??= newId()) : block.id);
  const sectionId = () => (inUse(section.id, sections) ? (hidden.spareSectionId ??= newId()) : section.id);

  const edge = atEnd ? sections.at(-1) : sections[0];
  if (edge?.id === section.id) {
    const inner = atEnd ? edge.blocks.at(-1) : edge.blocks[0];
    const blocks =
      inner?.id === block.id
        ? swap(edge.blocks, { ...inner, lines: join(inner.lines, hidden.line) })
        : join(edge.blocks, { id: blockId(), kind: block.kind, heading: block.heading, lines: [hidden.line] });
    return swap(sections, { ...edge, blocks });
  }
  const own: ReviewSection = {
    id: sectionId(),
    label: hidden.sectionHidden ? section.label : emptyLabel(),
    ...(hidden.sectionHidden && section.suggestion && { suggestion: section.suggestion }),
    blocks: [{ id: blockId(), kind: block.kind, heading: block.heading, lines: [hidden.line] }],
  };
  return join(sections, own);
}

// The document after an edit, put back into its parts.
// - `parts`: the parts as they are now, in order.
// - `before`: the document as it was shown, with its plan.
// - `edited`: the document as it is shown now.
// Returns the parts (the same object for a part that did not change), the plan for
// `edited`, and which parts gave text to which (for saving in a safe order).
export function splitParts(
  specs: FieldSpec[],
  parts: ReviewDocument[],
  before: Joined,
  edited: ReviewDocument,
): { parts: ReviewDocument[]; plan: Plan; moved: { from: number; to: number }[] } {
  const was = before.document;
  const old = before.plan;
  const plan: Plan = {
    ...old,
    owner: new Map(old.owner),
    pieces: new Map(old.pieces),
    titles: new Map(old.titles),
    segments: { ...old.segments },
  };
  const titleKey = specs.find((spec) => spec.kind === "text")?.key ?? null;
  const sectionsKey = specs.find((spec) => spec.kind === "sections")?.key ?? null;
  const moved: { from: number; to: number }[] = [];
  const gave = (from: number, to: number) => {
    if (from !== to && !moved.some((one) => one.from === from && one.to === to)) moved.push({ from, to });
  };

  // What each part should now hold, where that may differ from what it holds.
  const drafts = parts.map((part) => ({
    values: {} as ReviewValues,
    unwritten: part.unwritten,
    blended: part.blended,
    headings: part.headings,
  }));
  const put = (part: number, key: string, value: ReviewValue) => {
    drafts[part].values[key] = value;
  };
  // "Blend in" is only about text the writer did not write.
  const setBlend = (part: number, key: string, blend: boolean) => {
    const draft = drafts[part];
    if (!parts[part].unwritten.includes(key) || draft.blended.includes(key) === blend) return;
    draft.blended = blend ? [...draft.blended, key] : draft.blended.filter((other) => other !== key);
  };

  // Items in the order they now stand: who owns each, and the plan brought up to date.
  const settleOwners = (ids: string[]): Map<string, number> => {
    const owners = settle(ids.map((id) => old.owner.get(id)), parts.length);
    ids.forEach((id, at) => {
      const from = old.owner.get(id);
      if (from !== undefined) gave(from, owners[at]);
      plan.owner.set(id, owners[at]);
    });
    return new Map(ids.map((id, at) => [id, owners[at]]));
  };

  for (const spec of specs) {
    const key = spec.key;
    const now = edited.values[key];
    const changed = now !== was.values[key];
    const blend = edited.blended.includes(key);
    const blendChanged = was.blended.includes(key) !== blend;

    if (spec.kind === "text") {
      const part = key === titleKey ? 0 : old.textFrom[key] ?? 0;
      if (changed && typeof now === "string") put(part, key, key === titleKey ? now + old.titleSuffix : now);
      if (blendChanged) setBlend(part, key, blend);
    } else if (spec.kind === "longText") {
      if (blendChanged) for (const segment of old.segments[key]?.length ? old.segments[key] : [{ part: 0 }]) setBlend(segment.part, key, blend);
      if (!changed || typeof now !== "string") continue;
      const known = old.segments[key] ?? [];
      const { texts, segments } = splitText(rawText(was.values, key), now, known);
      const kept = segments.map((segment) => segment.part);
      for (const [part, text] of texts) put(part, key, text);
      for (const segment of known) if (!kept.includes(segment.part)) gave(segment.part, kept.findLast((part) => part < segment.part) ?? 0);
      plan.segments[key] = segments;
    } else if (spec.kind === "list") {
      if (!changed) continue;
      const lines = asLines(now);
      const owners = settleOwners(lines.map((line) => line.id));
      parts.forEach((_, part) => {
        const { start, end } = old.hidden[part];
        const mine = lines.filter((line) => owners.get(line.id) === part);
        put(part, key, [
          ...(start?.key === key ? [start.line] : []),
          ...mine,
          ...(end?.key === key ? [end.line] : []),
        ]);
      });
    } else {
      if (!changed) continue;
      const sections = asSections(now);
      const ids = sections.flatMap((section) => [
        section.id,
        ...section.blocks.flatMap((block) => [block.id, ...block.lines.map((line) => line.id)]),
      ]);
      const owners = settleOwners(ids);
      const own = (id: string) => owners.get(id) ?? 0;
      const stored = parts.map((part) => asSections(part.values[key]));

      // A later part's title shown as a heading stays that part's title while it still
      // stands at the head of that part. Moved elsewhere, or with another part's text put
      // before it, it becomes an ordinary label in the part it now sits in, and that part
      // is left without a title. Removed, the title is cleared.
      for (const [id, part] of old.titles) {
        if (titleKey === null || key !== sectionsKey) continue;
        const heading = sections.find((section) => section.id === id);
        if (heading && ids.find((other) => own(other) === part) === id) {
          put(part, titleKey, heading.label.text);
          setBlend(part, titleKey, heading.label.blend === true);
          continue;
        }
        plan.titles.delete(id);
        put(part, titleKey, "");
        if (!drafts[part].unwritten.includes(titleKey)) drafts[part].unwritten = [...drafts[part].unwritten, titleKey];
        if (heading) gave(part, own(id));
      }

      // The id a shown section or block is stored under in each part that holds a piece
      // of it. A piece that was there before keeps its id; the part that holds the
      // heading takes the shown id if no part has it; any other piece gets a new one.
      const storedIds = (shownId: string, present: number[], holder: number, mayUseShownId: boolean) => {
        const known = plan.pieces.get(shownId) ?? new Map<number, string>();
        const next = new Map(known);
        for (const part of present) {
          if (next.has(part)) continue;
          const free = mayUseShownId && part === holder && ![...next.values()].includes(shownId);
          next.set(part, free ? shownId : newId());
        }
        plan.pieces.set(shownId, next);
        return next;
      };

      const built: ReviewSection[][] = parts.map(() => []);
      for (const section of sections) {
        const isTitle = plan.titles.has(section.id);
        const holder = own(section.id);
        const blocksOf = new Map<number, ReviewBlock[]>();
        for (const block of section.blocks) {
          const blockHolder = own(block.id);
          const present = [...new Set([blockHolder, ...block.lines.map((line) => own(line.id))])].sort((a, b) => a - b);
          const blockIds = storedIds(block.id, present, blockHolder, true);
          for (const part of present) {
            const id = blockIds.get(part) as string;
            const lines = present.length === 1 ? block.lines : block.lines.filter((line) => own(line.id) === part);
            const kept = stored[part].flatMap((other) => other.blocks).find((other) => other.id === id);
            const heading = part === blockHolder ? block.heading : kept?.heading ?? { ...block.heading };
            blocksOf.set(part, [...(blocksOf.get(part) ?? []), { id, kind: block.kind, heading, lines }]);
          }
        }
        const present = [...new Set([...(isTitle ? [] : [holder]), ...blocksOf.keys()])].sort((a, b) => a - b);
        const sectionIds = storedIds(section.id, present, holder, !section.id.startsWith("title-"));
        for (const part of present) {
          const id = sectionIds.get(part) as string;
          const blocks = blocksOf.get(part) ?? [];
          if (part === holder && !isTitle) {
            built[part].push({ id, label: section.label, ...(section.suggestion && { suggestion: section.suggestion }), blocks });
          } else {
            // A piece that carries on from another part: its own label, never shown, is kept.
            const kept = stored[part].find((other) => other.id === id);
            built[part].push({
              id,
              label: kept?.label ?? emptyLabel(),
              ...(kept?.suggestion && { suggestion: kept.suggestion }),
              blocks,
            });
          }
        }
      }

      parts.forEach((_, part) => {
        const { start, end } = old.hidden[part];
        let mine = built[part];
        if (start?.key === key) mine = putBack(mine, start, false);
        if (end?.key === key) mine = putBack(mine, end, true);
        put(part, key, mine);
      });
    }
  }

  // Field headings ("Notes") are the first part's.
  if (!same(edited.headings, was.headings)) drafts[0].headings = edited.headings;

  const next = parts.map((part, at) => {
    const draft = drafts[at];
    let values = part.values;
    for (const [key, value] of Object.entries(draft.values)) {
      if (!same(value, part.values[key])) values = { ...values, [key]: value };
    }
    const untouched =
      values === part.values &&
      draft.unwritten === part.unwritten &&
      draft.blended === part.blended &&
      draft.headings === part.headings;
    return untouched ? part : { ...part, values, unwritten: draft.unwritten, blended: draft.blended, headings: draft.headings };
  });
  return { parts: next, plan, moved };
}
