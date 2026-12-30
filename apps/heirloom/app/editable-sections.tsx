"use client";

// A "sections" field on the keepsake page: the document's parts in the order the
// writer put them. Template-agnostic: the template names the kinds of block.
// 1. Each section is a <section>: its label (editable in place; empty if the writer
//    gave none), then its blocks in the order they appear on the page.
// 2. Each block has a heading (the template's word, e.g. "Ingredients") and its lines,
//    edited with the same line editor as a plain list.
// 3. An empty label, and a block with no lines, are faint on screen and not printed.
import { asSections, type ReviewBlock, type ReviewSection } from "../lib/review";
import { EditableLines } from "./editable-list";
import { EditableText, useEditing } from "./editable-text";

// A sections field of the template, placed by its layout: <Sections field="sections" />.
export function FieldSections({ field }: { field: string }) {
  const { values, fields, setField, announce } = useEditing();
  const spec = fields.find((candidate) => candidate.key === field);
  if (!spec || spec.kind !== "sections") return null; // the layout named a field the template doesn't have

  const sections = asSections(values[field]);
  const several = sections.length > 1;

  function changeSection(id: string, change: (section: ReviewSection) => ReviewSection) {
    setField(field, sections.map((section) => (section.id === id ? change(section) : section)));
  }

  function changeBlock(sectionId: string, blockId: string, change: (block: ReviewBlock) => ReviewBlock) {
    changeSection(sectionId, (section) => ({
      ...section,
      blocks: section.blocks.map((block) => (block.id === blockId ? change(block) : block)),
    }));
  }

  return (
    <div className="keepsake-sections">
      {sections.map((section, index) => {
        const name = `${spec.sectionLabel} ${index + 1}`;
        const labelText = section.label.text;
        return (
          <section
            key={section.id}
            className="keepsake-section"
            aria-label={several ? labelText.trim() || name : undefined}
          >
            <h4 className="keepsake-section-label" data-empty={labelText.trim() === "" ? "true" : undefined}>
              <EditableText
                label={`${name} label`}
                value={labelText}
                placeholder="Add a label"
                onChange={(text) =>
                  changeSection(section.id, (current) => ({ ...current, label: { ...current.label, text } }))
                }
              />
            </h4>

            <div className="keepsake-section-blocks">
              {section.blocks.map((block) => {
                const blockSpec = spec.blocks.find((candidate) => candidate.kind === block.kind);
                if (!blockSpec) return null;
                return (
                  <div
                    key={block.id}
                    className={`keepsake-block keepsake-${blockSpec.role}`}
                    data-empty={block.lines.every((line) => line.text.trim() === "") ? "true" : undefined}
                  >
                    {block.heading.text && <h5 className="keepsake-block-heading">{block.heading.text}</h5>}
                    <EditableLines
                      lines={block.lines}
                      onChange={(lines) => changeBlock(section.id, block.id, (current) => ({ ...current, lines }))}
                      itemLabel={blockSpec.itemLabel}
                      multiline={blockSpec.multiline}
                      ordered={blockSpec.ordered}
                      announce={announce}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}
    </div>
  );
}
