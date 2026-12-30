"use client";

// Lets the visitor choose the app's colour theme.
// 1. A native <select>: "Match device" plus every theme in lib/themes.ts.
// 2. The choice is applied by setting data-theme on <html> and saved in this
//    browser's local storage. "Match device" clears the saved choice.
// 3. While matching the device, follow it if its setting changes.
// The script in layout.tsx applies the saved theme before first paint; this
// component only reads the saved choice once it is running in the browser.
import { useEffect, useState } from "react";
import { deviceTheme, isThemeId, THEME_STORAGE_KEY, THEMES, type ThemeId } from "../lib/themes";

type Choice = ThemeId | "device";
const DARK_QUERY = "(prefers-color-scheme: dark)";

function apply(theme: ThemeId) {
  document.documentElement.setAttribute("data-theme", theme);
}

export function ThemePicker() {
  const [choice, setChoice] = useState<Choice>("device");

  // Show the saved choice. Storage can be unavailable (private modes): then stay on "device".
  useEffect(() => {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (isThemeId(saved)) setChoice(saved);
    } catch {}
  }, []);

  useEffect(() => {
    if (choice !== "device") return;
    const query = window.matchMedia(DARK_QUERY);
    const follow = () => apply(deviceTheme(query.matches));
    query.addEventListener("change", follow);
    return () => query.removeEventListener("change", follow);
  }, [choice]);

  function handleChange(event: React.ChangeEvent<HTMLSelectElement>) {
    const next: Choice = isThemeId(event.target.value) ? event.target.value : "device";
    setChoice(next);
    apply(next === "device" ? deviceTheme(window.matchMedia(DARK_QUERY).matches) : next);
    try {
      if (next === "device") localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {} // the theme still applies for this visit
  }

  return (
    <p className="theme-picker screen-only">
      <label htmlFor="theme-choice">Theme</label>
      <select id="theme-choice" value={choice} onChange={handleChange}>
        <option value="device">Match device</option>
        {THEMES.map((theme) => (
          <option key={theme.id} value={theme.id}>
            {theme.label}
          </option>
        ))}
      </select>
    </p>
  );
}
