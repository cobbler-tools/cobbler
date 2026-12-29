"use client";

// An editable list on the review screen (e.g. ingredients, steps).
// 1. Each line is a labelled input with Move up, Move down and Remove buttons.
// 2. Alt+Up / Alt+Down in a line moves it; Enter in a single-line input adds a line below.
// 3. "Add ..." ends the list.
// 4. After every change, focus is put somewhere sensible and the change is announced.
// No drag-and-drop: the buttons work the same for mouse, touch and keyboard.
import { useEffect, useRef } from "react";
import { newLine, type ReviewLine } from "../lib/review";
import type { FieldSpec } from "../lib/templates/types";
import { ReviewInput } from "./review-input";

type ListSpec = Extract<FieldSpec, { kind: "list" }>;

type ReviewListProps = {
  spec: ListSpec;
  lines: ReviewLine[];
  onChange: (lines: ReviewLine[]) => void;
  announce: (message: string) => void;
};

export function ReviewList({ spec, lines, onChange, announce }: ReviewListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  // Where focus should land once the change has rendered: a line's control, or the Add button.
  const focusNext = useRef<{ lineId?: string; control: "input" | "up" | "down" | "add" } | null>(null);
  const item = spec.itemLabel;
  const itemLower = item.toLowerCase();

  useEffect(() => {
    const target = focusNext.current;
    if (!target) return;
    focusNext.current = null;
    const selector =
      target.control === "add"
        ? '[data-control="add"]'
        : `[data-line="${target.lineId}"] [data-control="${target.control}"]`;
    listRef.current?.querySelector<HTMLElement>(selector)?.focus();
  }, [lines]);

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

  function remove(index: number) {
    const next = lines.filter((_, at) => at !== index);
    const neighbour = next[index] ?? next[index - 1];
    focusNext.current = neighbour ? { lineId: neighbour.id, control: "input" } : { control: "add" };
    onChange(next);
    announce(`${item} ${index + 1} removed. ${next.length} left.`);
  }

  function handleKeyDown(index: number, event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) {
    if (event.altKey && event.key === "ArrowUp") {
      event.preventDefault();
      move(index, -1, "input");
    } else if (event.altKey && event.key === "ArrowDown") {
      event.preventDefault();
      move(index, 1, "input");
    } else if (event.key === "Enter" && !spec.multiline) {
      event.preventDefault();
      addAfter(index);
    }
  }

  return (
    <div ref={listRef} className="review-list">
      {lines.length === 0 && <p className="picker-hint">Nothing here yet.</p>}
      <ol>
        {lines.map((line, index) => {
          const name = `${itemLower} ${index + 1}`;
          const first = index === 0;
          const last = index === lines.length - 1;
          return (
            <li key={line.id} data-line={line.id}>
              <ReviewInput
                id={`review-${spec.key}-${line.id}`}
                label={`${item} ${index + 1}`}
                hideLabel
                value={line.text}
                multiline={spec.multiline}
                onChange={(text) => edit(index, text)}
                onKeyDown={(event) => handleKeyDown(index, event)}
              />
              <div className="review-line-actions">
                <button
                  type="button"
                  data-control="up"
                  aria-label={`Move ${name} up`}
                  title="Move up (Alt+Up)"
                  aria-disabled={first}
                  onClick={() => move(index, -1, "up")}
                >
                  ↑
                </button>
                <button
                  type="button"
                  data-control="down"
                  aria-label={`Move ${name} down`}
                  title="Move down (Alt+Down)"
                  aria-disabled={last}
                  onClick={() => move(index, 1, "down")}
                >
                  ↓
                </button>
                <button type="button" aria-label={`Remove ${name}`} onClick={() => remove(index)}>
                  Remove
                </button>
              </div>
            </li>
          );
        })}
      </ol>
      <button type="button" className="cta cta-quiet" data-control="add" onClick={() => addAfter(lines.length - 1)}>
        Add {itemLower}
      </button>
    </div>
  );
}
