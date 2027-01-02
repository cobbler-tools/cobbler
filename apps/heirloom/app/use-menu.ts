"use client";

// A small menu that opens under its button (the account menu in the top bar, "More" on a
// list row). Not an ARIA menu: a button that shows and hides a panel of ordinary controls,
// so Tab moves through them as anywhere else.
// 1. The button says whether the panel is open (aria-expanded) and which it is
//    (aria-controls); both come from `buttonProps`.
// 2. Escape closes it and puts the keyboard back on the button.
// 3. A press outside closes it. If that press was on nothing that can be pressed and left
//    the keyboard nowhere (or in the panel that just closed), it goes back to the button.
//    A press on another control leaves the keyboard to that control.
// 4. Tabbing out of it closes it too, and the keyboard stays where it went.
import { useEffect, useId, useRef, useState } from "react";

// What a press can land on and act: such a press keeps the keyboard (some browsers do not
// focus a button when it is pressed, so this cannot be read from the focus alone).
const CONTROLS = "a[href], button, input, select, textarea, label, summary, [tabindex]";

export function useMenu() {
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panel = useRef<HTMLDivElement>(null);
  const panelId = useId();

  useEffect(() => {
    if (!open) return;
    const inside = (target: EventTarget | null) =>
      target instanceof Node && (button.current?.contains(target) || panel.current?.contains(target));

    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    const onClick = (event: MouseEvent) => {
      if (inside(event.target)) return;
      setOpen(false);
      const onControl = event.target instanceof Element && event.target.closest(CONTROLS) !== null;
      const active = document.activeElement;
      if (!onControl && (!active || active === document.body || panel.current?.contains(active))) button.current?.focus();
    };
    const onFocus = (event: FocusEvent) => {
      if (!inside(event.target)) setOpen(false);
    };

    document.addEventListener("keydown", onKey);
    document.addEventListener("click", onClick);
    document.addEventListener("focusin", onFocus);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("click", onClick);
      document.removeEventListener("focusin", onFocus);
    };
  }, [open]);

  return {
    open,
    buttonProps: {
      ref: button,
      type: "button" as const,
      "aria-expanded": open,
      "aria-controls": panelId,
      onClick: () => setOpen((was) => !was),
    },
    panelProps: { ref: panel, id: panelId, hidden: !open },
  };
}
