"use client";

// "More" on a list row: a ⋯ button that opens a small panel (../use-menu.ts) holding the
// row's less-used actions, such as "Remove". The actions are passed in as they are.
// `name` is the button's name, which says which row it is for ("More for …").
import { useMenu } from "../use-menu";

export function RowMenu({ name, children }: { name: React.ReactNode; children: React.ReactNode }) {
  const menu = useMenu();
  return (
    <div className="menu">
      <button className="icon-button" {...menu.buttonProps}>
        <span className="visually-hidden">{name}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="5.5" cy="12" r="1.75" fill="currentColor" />
          <circle cx="12" cy="12" r="1.75" fill="currentColor" />
          <circle cx="18.5" cy="12" r="1.75" fill="currentColor" />
        </svg>
      </button>
      <div className="menu-panel" {...menu.panelProps}>
        {children}
      </div>
    </div>
  );
}
