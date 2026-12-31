"use client";

// A list on the keepsake page (e.g. ingredients, steps), edited where it stands.
// 1. Each line is an editable text inside the real <ul> or <ol>.
// 2. Move up, Move down and Remove sit at the end of the line. They are always in the
//    tab order and become visible when the line is hovered or has focus.
// 3. Keyboard in a line: Alt+Up / Alt+Down move it; Enter adds a line below (single-line
//    lists); Backspace in an empty line removes it.
// 4. "Add ..." ends the list and is always visible on screen.
// 3b. A line in the wrong place can be moved to another section with the "Move to…"
//    menu (a native <select>), shown when the caller offers somewhere to move it.
// 5. After every change, focus is put somewhere sensible and the change is announced.
// No drag-and-drop: the buttons work the same for mouse, touch and keyboard.
// EditableLines is the editor itself; FieldList connects it to a "list" field, and
// the sections editor uses it for each block's lines.
import { useEffect, useRef } from "react";
import { asLines, newLine, type MoveGroup, type MoveTarget, type ReviewLine } from "../lib/review";
import { BlendToggle, EditableText, useEditing } from "./editable-text";

type FocusTarget = { lineId?: string; control: "input" | "up" | "down" | "add"; atEnd?: boolean };

// A list field of the template, placed by its layout: <List field="steps" ordered />.
export function FieldList({ field, ordered }: { field: string; ordered?: boolean }) {
  const { values, fields, setField, announce } = useEditing();
  const spec = fields.find((candidate) => candidate.key === field);
  if (!spec || spec.kind !== "list") return null; // the layout named a field the template doesn't have

  return (
    <EditableLines
      lines={asLines(values[field])}
      onChange={(next) => setField(field, next)}
      itemLabel={spec.itemLabel}
      multiline={spec.multiline === true}
      ordered={ordered}
      announce={announce}
    />
  );
}

type EditableLinesProps = {
  lines: ReviewLine[];
  onChange: (lines: ReviewLine[]) => void;
  itemLabel: string; // one line, e.g. "Ingredient" → "Ingredient 3", "Add ingredient"
  multiline?: boolean; // lines are long (sentences): Enter makes a new line inside one
  ordered?: boolean; // numbered: <ol>, otherwise <ul>
  announce: (message: string) => void;
  moveGroups?: MoveGroup[]; // other sections a line can be moved to; none, and there is no menu
  onMoveLine?: (lineId: string, to: MoveTarget) => void;
};

export function EditableLines({
  lines,
  onChange,
  itemLabel: item,
  multiline = false,
  ordered,
  announce,
  moveGroups = [],
  onMoveLine,
}: EditableLinesProps) {
  const wrapRef = useRef<HTMLDivElement>(null);
  // Where focus should land once the change has rendered.
  const focusNext = useRef<FocusTarget | null>(null);

  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    const selector =
      target.control === "add"
        ? '[data-control="add"]'
        : `[data-line="${target.lineId}"] [data-control="${target.control}"]`;
    const element = wrapRef.current?.querySelector<HTMLElement>(selector);
    element?.focus();
    if (target.atEnd && element instanceof HTMLTextAreaElement) {
      element.setSelectionRange(element.value.length, element.value.length);
    }
  }, [lines]);

  const itemLower = item.toLowerCase();

  function edit(index: number, text: string) {
    onChange(lines.map((line, at) => (at === index ? { ...line, text } : line)));
  }

  function move(index: number, by: -1 | 1, control: "input" | "up" | "down") {
    const to = index + by;
    if (to < 0 || to >= lines.length) return;
    const next = [...lines];
    [next[index], next[to]] = [next[to], next[index]];
    focusNext.current = { lineId: lines[index].id, control };
    onChange(next);
    announce(`${item} moved to ${to + 1} of ${lines.length}.`);
  }

  function addAfter(index: number) {
    const line = newLine();
    const next = [...lines];
    next.splice(index + 1, 0, line);
    focusNext.current = { lineId: line.id, control: "input" };
    onChange(next);
    announce(`${item} ${index + 2} added.`);
  }

  // `towards` is the neighbour that takes focus: the previous line after Backspace, else the next.
  function remove(index: number, towards: "previous" | "next") {
    const next = lines.filter((_, at) => at !== index);
    const neighbour = towards === "previous" ? (next[index - 1] ?? next[index]) : (next[index] ?? next[index - 1]);
    focusNext.current = neighbour
      ? { lineId: neighbour.id, control: "input", atEnd: towards === "previous" }
      : { control: "add" };
    onChange(next);
    announce(`${item} ${index + 1} removed. ${next.length} left.`);
  }

  // The caller takes the line out of this list and puts it in the chosen section.
  function moveAway(index: number, choice: string) {
    const target = moveGroups.flatMap((group) => group.sections).find((section) => section.sectionId === choice);
    if (!target || !onMoveLine) return;
    const neighbour = lines[index + 1] ?? lines[index - 1];
    focusNext.current = neighbour ? { lineId: neighbour.id, control: "input" } : { control: "add" };
    onMoveLine(lines[index].id, { documentId: target.documentId, sectionId: target.sectionId });
    announce(`${item} moved to ${target.label}.`);
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (event.altKey && event.key === "ArrowUp") {
      event.preventDefault();
      move(index, -1, "input");
    } else if (event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      move(index, 1, "input");
    } else if (event.key === "Enter" && !multiline) {
      event.preventDefault();
      addAfter(index);
    } else if (event.key === "Backspace" && lines[index].text === "") {
      event.preventDefault();
      remove(index, "previous");
    }
  }

  const ListTag = ordered ? "ol" : "ul";

  return (
    <div ref={wrapRef} className="edit-list" data-empty={lines.length === 0 ? "true" : undefined}>
      <ListTag>
        {lines.map((line, index) => {
          const name = `${itemLower} ${index + 1}`;
          return (
            <li key={line.id} data-line={line.id} data-empty={line.text.trim() === "" ? "true" : undefined}>
              <EditableText
                label={`${item} ${index + 1}`}
                value={line.text}
                multiline={multiline}
                placeholder={`Add ${itemLower}`}
                onChange={(text) => edit(index, text)}
                onKeyDown={(event) => handleKeyDown(index, event)}
                added={line.origin === "added"}
                blend={line.blend}
              />
              <span className="edit-line-actions screen-only">
                {line.origin === "added" && line.text !== "" && (
                  <BlendToggle
                    name={name}
                    blend={line.blend === true}
                    onBlend={(blend) => onChange(lines.map((other, at) => (at === index ? { ...other, blend } : other)))}
                  />
                )}
                <button
                  type="button"
                  data-control="up"
                  aria-label={`Move ${name} up`}
                  title="Move up (Alt+Up)"
                  aria-disabled={index === 0}
                  onClick={() => move(index, -1, "up")}
                >
                  ↑
                </button>
                <button
                  type="button"
                  data-control="down"
                  aria-label={`Move ${name} down`}
                  title="Move down (Alt+Down)"
                  aria-disabled={index === lines.length - 1}
                  onClick={() => move(index, 1, "down")}
                >
                  ↓
                </button>
                {onMoveLine && moveGroups.length > 0 && (
                  <span className="edit-move">
                    {/* Always shows its first entry: choosing another moves the line straight away. */}
                    <select
                      aria-label={`Move ${name} to another section`}
                      title="Move to another section"
                      value=""
                      onChange={(event) => moveAway(index, event.target.value)}
                    >
                      <option value="" disabled>
                        Move to…
                      </option>
                      {moveGroups.map((group) => (
                        <optgroup key={group.sections[0]?.documentId ?? group.label} label={group.label}>
                          {group.sections.map((section) => (
                            <option key={section.sectionId} value={section.sectionId}>
                              {section.label}
                            </option>
                          ))}
                        </optgroup>
                      ))}
                    </select>
                  </span>
                )}
                <button type="button" aria-label={`Remove ${name}`} title="Remove" onClick={() => remove(index, "next")}>
                  ×
                </button>
              </span>
            </li>
          );
        })}
      </ListTag>
      <button
        type="button"
        className="edit-add screen-only"
        data-control="add"
        onClick={() => addAfter(lines.length - 1)}
      >
        + Add {itemLower}
      </button>
    </div>
  );
}
