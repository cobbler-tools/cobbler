"use client";

// Switches the app between its light and dark theme with one press.
// 1. A single icon button: a moon while the theme is light ("Switch to dark theme"), a sun
//    while it is dark ("Switch to light theme"). Both marks and both names are in the
//    page; the styles show the one that fits the class on <html> (globals.css), so the
//    button is right from the first paint, before this component runs.
// 2. A press puts the other theme's class on <html> and saves it in this browser's local
//    storage. From then on the saved choice is used.
// 3. Until a choice is saved the theme follows the device, also when the device's setting
//    changes while the page is open.
// The script in layout.tsx applies the saved theme (or the device's) before first paint.
import { useEffect } from "react";
import { applyTheme, deviceTheme, isThemeId, THEME_STORAGE_KEY, THEMES } from "../lib/themes";

const DARK_QUERY = "(prefers-color-scheme: dark)";

// Whether a choice has been saved. Storage can be unavailable (private modes): then none.
function hasSavedChoice(): boolean {
  try {
    return isThemeId(localStorage.getItem(THEME_STORAGE_KEY));
  } catch {
    return false;
  }
}

export function ThemeToggle() {
  useEffect(() => {
    const query = window.matchMedia(DARK_QUERY);
    const follow = () => {
      if (!hasSavedChoice()) applyTheme(deviceTheme(query.matches));
    };
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, []);

  function handleClick() {
    // The theme in use is the one whose class is on <html>.
    const classes = document.documentElement.classList;
    const current = THEMES.find((theme) => classes.contains(theme.id));
    const next = deviceTheme(!(current?.dark ?? false));
    applyTheme(next);
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {} // the theme still applies for this visit
  }

  return (
    <button type="button" className="icon-button theme-toggle" onClick={handleClick}>
      <span className="theme-toggle-to-dark">
        <span className="visually-hidden">Switch to dark theme</span>
        {/* A moon. */}
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <path
            d="M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinejoin="round"
          />
        </svg>
      </span>
      <span className="theme-toggle-to-light">
        <span className="visually-hidden">Switch to light theme</span>
        {/* A sun. */}
        <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
          <circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" strokeWidth="1.5" />
          <path
            d="M12 2.5v2.5M12 19v2.5M2.5 12H5M19 12h2.5M5.3 5.3l1.8 1.8M16.9 16.9l1.8 1.8M5.3 18.7l1.8-1.8M16.9 7.1l1.8-1.8"
            fill="none"
            stroke="currentColor"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
        </svg>
      </span>
    </button>
  );
}
