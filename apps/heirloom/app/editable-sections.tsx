"use client";

// A "sections" field on the keepsake page: the document's parts in the order the
// writer put them. Template-agnostic: the template names the kinds of block.
// 1. Each section is a <section>: its label (editable in place; empty if the writer
//    gave none), then its blocks in the order they appear on the page.
// 2. Each block has a heading (the template's word, e.g. "Ingredients", which the visitor
//    can change or clear) and its lines, edited with the same line editor as a plain list.
// 3. Nothing is fixed: sections and blocks can be added, moved up or down and removed.
//    Removing one that holds text asks first. The tools are small buttons beside each
//    heading: always in the tab order, visible when their section is hovered or has focus.
// 4. An unlabeled section may come with a suggested label, shown as ghost text in the
//    empty label (see editable-text.tsx). It is an offer on screen only: used, it
//    becomes the label, recorded as added, not as the writer's.
// 8. Tidying up: a section or block the visitor added and never put any text in is
//    removed once focus leaves it altogether (not while moving between its own inputs),
//    and the removal is announced. Which ones those are is remembered here, on screen
//    only: nothing written on the page is ever removed this way, nor a block that was
//    emptied by moving its lines out.
// 7. Labels and headings that are not the writer's can be blended in, like any added text.
// 5. After every change, focus is put somewhere sensible and the change is announced.
// 6. An empty label or heading, and a block with no lines, are faint on screen and not printed.
import { Fragment, useEffect, useRef } from "react";
import { asSections, newId, newLine, type ReviewBlock, type ReviewSection } from "../lib/review";
import type { BlockSpec } from "../lib/templates/types";
import { EditableLines } from "./editable-list";
import { EditableText, MergedNote, useEditing } from "./editable-text";

// Which section and block an element is in (null for neither, or outside this field).
type Place = { sectionId: string | null; blockId: string | null };
function placeOf(target: EventTarget | null, within: HTMLElement | null): Place {
  if (!(target instanceof Element) || !within?.contains(target)) return { sectionId: null, blockId: null };
  return {
    sectionId: target.closest<HTMLElement>("[data-section]")?.dataset.section ?? null,
    blockId: target.closest<HTMLElement>("[data-block]")?.dataset.block ?? null,
  };
}

function hasText(block: ReviewBlock): boolean {
  return block.lines.some((line) => line.text.trim() !== "");
}

// Move up, move down and remove, for a section or a block.
function Tools({
  name,
  index,
  count,
  onMove,
  onRemove,
}: {
  name: string; // e.g. "section 2" or "ingredients in section 2"
  index: number;
  count: number;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  return (
    <span className="edit-tools screen-only">
      <button
        type="button"
        data-tool="up"
        aria-label={`Move ${name} up`}
        title="Move up"
        aria-disabled={index === 0}
        onClick={() => onMove(-1)}
      >
        ↑
      </button>
      <button
        type="button"
        data-tool="down"
        aria-label={`Move ${name} down`}
        title="Move down"
        aria-disabled={index === count - 1}
        onClick={() => onMove(1)}
      >
        ↓
      </button>
      <button type="button" data-tool="remove" aria-label={`Remove ${name}`} title="Remove" onClick={onRemove}>
        ×
      </button>
    </span>
  );
}

// A sections field of the template, placed by its layout: <Sections field="sections" />.
export function FieldSections({ field }: { field: string }) {
  const { values, fields, setField, announce, word, merged, moveGroups, moveLine } = useEditing();
  const wrapRef = useRef<HTMLDivElement>(null);
  // A selector for what should take focus once the change has rendered.
  const focusNext = useRef<string | null>(null);

  const spec = fields.find((candidate) => candidate.key === field);
  const sections = asSections(values[field]);

  useEffect(() => {
    const selector = focusNext.current;
    if (!selector) return;
    focusNext.current = null;
    wrapRef.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [sections]);

  // Sections and blocks added with the buttons here that have not held any text yet.
  const untouched = useRef(new Set<string>());
  // Where focus was when it left for somewhere not yet known (e.g. a click on the page's
  // background, or another window). Settled by the next focus or press anywhere.
  const leaving = useRef<Place | null>(null);
  // The newest version of the tidy-up below, for the listeners that outlive a render.
  const tidyRef = useRef<(from: Place, to: Place) => void>(() => {});
  useEffect(() => {
    tidyRef.current = tidy;
  });

  useEffect(() => {
    const settle = (event: Event) => {
      const from = leaving.current;
      if (!from) return;
      leaving.current = null;
      tidyRef.current(from, placeOf(event.target, wrapRef.current));
    };
    document.addEventListener("focusin", settle);
    document.addEventListener("pointerdown", settle);
    return () => {
      document.removeEventListener("focusin", settle);
      document.removeEventListener("pointerdown", settle);
    };
  }, []);

  // Focus went from one place to another: drop what it left behind if the visitor added
  // it and never filled it in. One update, so removing a section and a block in it can't clash.
  function tidy(from: Place, to: Place) {
    let next = sections;
    const removed: string[] = [];
    const section = sections.find((candidate) => candidate.id === from.sectionId);
    if (!section) return;

    const block = section.blocks.find((candidate) => candidate.id === from.blockId);
    if (block && to.blockId !== block.id && untouched.current.has(block.id)) {
      untouched.current.delete(block.id); // filled in, or about to go: either way no longer watched
      if (!hasText(block)) {
        next = next.map((other) =>
          other.id === section.id ? { ...other, blocks: other.blocks.filter((kept) => kept.id !== block.id) } : other,
        );
        removed.push((block.heading.text.trim() || block.kind).toLowerCase());
      }
    }
    if (to.sectionId !== section.id && untouched.current.has(section.id)) {
      untouched.current.delete(section.id);
      const remaining = next.find((other) => other.id === section.id);
      if (remaining && remaining.label.text.trim() === "" && !remaining.blocks.some(hasText)) {
        next = next.filter((other) => other.id !== section.id);
        removed.length = 0; // the section going says it all
        removed.push(spec?.kind === "sections" ? spec.sectionLabel.toLowerCase() : "section");
      }
    }
    if (next === sections) return;
    setField(field, next);
    announce(`Empty ${removed.join(" and ")} removed.`);
  }

  function handleBlur(event: React.FocusEvent<HTMLDivElement>) {
    const from = placeOf(event.target, wrapRef.current);
    if (!from.sectionId) return;
    if (event.relatedTarget) tidy(from, placeOf(event.relatedTarget, wrapRef.current));
    else leaving.current = from; // not known yet where focus is going
  }

  if (!spec || spec.kind !== "sections") return null; // the layout named a field the template doesn't have

  const sectionWord = spec.sectionLabel;
  const sectionLower = sectionWord.toLowerCase();
  const several = sections.length > 1;
  const labelInput = (sectionId: string) => `[data-section="${sectionId}"] .keepsake-section-label textarea`;

  function changeSection(id: string, change: (section: ReviewSection) => ReviewSection) {
    setField(field, sections.map((section) => (section.id === id ? change(section) : section)));
  }

  function changeBlock(sectionId: string, blockId: string, change: (block: ReviewBlock) => ReviewBlock) {
    changeSection(sectionId, (section) => ({
      ...section,
      blocks: section.blocks.map((block) => (block.id === blockId ? change(block) : block)),
    }));
  }

  function addSection() {
    const section: ReviewSection = { id: newId(), label: { text: "", origin: "added" }, blocks: [] };
    untouched.current.add(section.id);
    focusNext.current = labelInput(section.id);
    setField(field, [...sections, section]);
    announce(`${sectionWord} ${sections.length + 1} added.`);
  }

  function moveSection(index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= sections.length) return;
    const next = [...sections];
    [next[index], next[to]] = [next[to], next[index]];
    focusNext.current = `[data-section="${sections[index].id}"] > .keepsake-section-head [data-tool="${by < 0 ? "up" : "down"}"]`;
    setField(field, next);
    announce(`${sectionWord} moved to ${to + 1} of ${sections.length}.`);
  }

  function removeSection(index: number) {
    const section = sections[index];
    const holdsText = section.label.text.trim() !== "" || section.blocks.some(hasText);
    if (holdsText && !window.confirm(`Remove this ${sectionLower} and everything in it?`)) return;
    const next = sections.filter((_, at) => at !== index);
    const neighbour = next[index] ?? next[index - 1];
    focusNext.current = neighbour ? labelInput(neighbour.id) : '[data-tool="add-section"]';
    setField(field, next);
    announce(`${sectionWord} ${index + 1} removed. ${next.length} left.`);
  }

  function acceptSuggestion(section: ReviewSection) {
    if (!section.suggestion) return;
    const text = section.suggestion;
    focusNext.current = labelInput(section.id);
    // The suggestion is not the writer's: the label is recorded as added.
    changeSection(section.id, (current) => ({ ...current, label: { text, origin: "added" } }));
    announce(`Label set to ${text}.`);
  }

  function dismissSuggestion(section: ReviewSection) {
    focusNext.current = labelInput(section.id);
    changeSection(section.id, (current) => ({ id: current.id, label: current.label, blocks: current.blocks }));
    announce("Suggestion dismissed.");
  }

  function addBlock(section: ReviewSection, blockSpec: BlockSpec) {
    const line = newLine();
    const block: ReviewBlock = {
      id: newId(),
      kind: blockSpec.kind,
      heading: { text: word(blockSpec.kind, blockSpec.heading), origin: "added" },
      lines: [line],
    };
    untouched.current.add(block.id);
    focusNext.current = `[data-line="${line.id}"] [data-control="input"]`;
    changeSection(section.id, (current) => ({ ...current, blocks: [...current.blocks, block] }));
    announce(`${blockSpec.heading} added.`);
  }

  function moveBlock(section: ReviewSection, index: number, by: -1 | 1) {
    const to = index + by;
    if (to < 0 || to >= section.blocks.length) return;
    const blocks = [...section.blocks];
    [blocks[index], blocks[to]] = [blocks[to], blocks[index]];
    focusNext.current = `[data-block="${section.blocks[index].id}"] > .keepsake-block-head [data-tool="${by < 0 ? "up" : "down"}"]`;
    changeSection(section.id, (current) => ({ ...current, blocks }));
    announce(`Moved to ${to + 1} of ${blocks.length}.`);
  }

  function removeBlock(section: ReviewSection, index: number, name: string) {
    const block = section.blocks[index];
    if (hasText(block) && !window.confirm(`Remove ${name} and its lines?`)) return;
    focusNext.current = labelInput(section.id);
    changeSection(section.id, (current) => ({ ...current, blocks: current.blocks.filter((_, at) => at !== index) }));
    announce("Removed.");
  }

  return (
    <div ref={wrapRef} className="keepsake-sections" onBlur={handleBlur}>
      {sections.map((section, index) => {
        const name = `${sectionWord} ${index + 1}`;
        const nameLower = `${sectionLower} ${index + 1}`;
        const labelText = section.label.text;
        const unlabeled = labelText.trim() === "";
        // A line can go to any other section on the page, not to the one it is in.
        const elsewhere = moveGroups
          .map((group) => ({ ...group, sections: group.sections.filter((other) => other.sectionId !== section.id) }))
          .filter((group) => group.sections.length > 0);
        return (
          <Fragment key={section.id}>
          {merged?.sectionId === section.id && <MergedNote undo={merged.undo} />}
          <section
            className="keepsake-section"
            data-section={section.id}
            aria-label={several ? labelText.trim() || name : undefined}
          >
            <div className="keepsake-section-head">
              <h4 className="keepsake-section-label" data-empty={unlabeled ? "true" : undefined}>
                <EditableText
                  label={`${name} label`}
                  value={labelText}
                  placeholder="Add a label"
                  onChange={(text) =>
                    changeSection(section.id, (current) => ({ ...current, label: { ...current.label, text } }))
                  }
                  added={section.label.origin === "added"}
                  blend={section.label.blend}
                  onBlend={(blend) =>
                    changeSection(section.id, (current) => ({ ...current, label: { ...current.label, blend } }))
                  }
                  suggestion={section.suggestion}
                  onUseSuggestion={() => acceptSuggestion(section)}
                  onDismissSuggestion={() => dismissSuggestion(section)}
                />
              </h4>
              <Tools
                name={nameLower}
                index={index}
                count={sections.length}
                onMove={(by) => moveSection(index, by)}
                onRemove={() => removeSection(index)}
              />
            </div>

            <div className="keepsake-section-blocks">
              {section.blocks.map((block, blockIndex) => {
                const blockSpec = spec.blocks.find((candidate) => candidate.kind === block.kind);
                if (!blockSpec) return null;
                const blockName = `${(block.heading.text.trim() || blockSpec.heading).toLowerCase()} in ${nameLower}`;
                return (
                  <div
                    key={block.id}
                    className={`keepsake-block keepsake-${blockSpec.role}`}
                    data-block={block.id}
                    data-empty={hasText(block) ? undefined : "true"}
                  >
                    <div className="keepsake-block-head">
                      <h5 className="keepsake-block-heading">
                        <EditableText
                          label={`Heading for ${blockName}`}
                          value={block.heading.text}
                          placeholder="Add a heading"
                          onChange={(text) =>
                            changeBlock(section.id, block.id, (current) => ({
                              ...current,
                              heading: { ...current.heading, text },
                            }))
                          }
                          added={block.heading.origin === "added"}
                          blend={block.heading.blend}
                          onBlend={(blend) =>
                            changeBlock(section.id, block.id, (current) => ({
                              ...current,
                              heading: { ...current.heading, blend },
                            }))
                          }
                        />
                      </h5>
                      <Tools
                        name={blockName}
                        index={blockIndex}
                        count={section.blocks.length}
                        onMove={(by) => moveBlock(section, blockIndex, by)}
                        onRemove={() => removeBlock(section, blockIndex, blockName)}
                      />
                    </div>
                    <EditableLines
                      lines={block.lines}
                      onChange={(lines) => changeBlock(section.id, block.id, (current) => ({ ...current, lines }))}
                      itemLabel={blockSpec.itemLabel}
                      multiline={blockSpec.multiline}
                      ordered={blockSpec.ordered}
                      announce={announce}
                      moveGroups={elsewhere}
                      onMoveLine={(lineId, to) => {
                        // Emptied by moving a line out is not "never filled in": stop watching it.
                        untouched.current.delete(block.id);
                        untouched.current.delete(section.id);
                        moveLine(lineId, to);
                      }}
                    />
                  </div>
                );
              })}
            </div>

            <p className="edit-add-row screen-only">
              {spec.blocks.map((blockSpec) => (
                <button
                  key={blockSpec.kind}
                  type="button"
                  className="edit-add"
                  aria-label={`Add ${blockSpec.heading.toLowerCase()} to ${nameLower}`}
                  onClick={() => addBlock(section, blockSpec)}
                >
                  + {blockSpec.heading}
                </button>
              ))}
            </p>
          </section>
          </Fragment>
        );
      })}
      <button type="button" className="edit-add edit-add-section screen-only" data-tool="add-section" onClick={addSection}>
        + Add {sectionLower}
      </button>
    </div>
  );
}
