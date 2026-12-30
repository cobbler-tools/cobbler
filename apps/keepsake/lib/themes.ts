// The colour themes of the app (not of the keepsake page, which always stays paper).
// Adding a theme = one entry here + one [data-theme="<id>"] block of colour
// variables in globals.css. `dark` tells the "match device" choice which theme
// suits a device set to dark.
export const THEMES = [
  { id: "light", label: "Light", dark: false },
  { id: "dark", label: "Dark (warm)", dark: true },
] as const satisfies readonly { id: string; label: string; dark: boolean }[];

export type ThemeId = (typeof THEMES)[number]["id"];

// Where the visitor's choice is kept, in this browser only. No key means "match device".
export const THEME_STORAGE_KEY = "keepsake-theme";

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

// The theme to use when the visitor hasn't chosen one: follow the device's setting.
export function deviceTheme(prefersDark: boolean): ThemeId {
  return prefersDark ? "dark" : "light";
}

// Runs in <head> before the page is painted, so the right theme shows from the
// first frame. Plain text because it is inlined into the HTML; it only accepts
// theme ids from the list above.
export const themeScript = `(function(){try{var ids=${JSON.stringify(THEMES.map((theme) => theme.id))};var t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)});if(ids.indexOf(t)<0){t=window.matchMedia("(prefers-color-scheme: dark)").matches?"dark":"light"}document.documentElement.setAttribute("data-theme",t)}catch(e){}})()`;
