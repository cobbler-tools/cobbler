// The colour themes of the app (not of the keepsake page, which always stays paper).
// The id is the class the Material Theme Builder export uses for that theme
// (app/theme/css/<id>.css), and it is set on <html>. Adding a theme = one entry here
// + its export file loaded in layout.tsx. `dark` says which theme suits a device set to
// dark; the theme button (app/theme-toggle.tsx) switches between the light and the dark one.
export const THEMES = [
  { id: "light", label: "Light", dark: false },
  { id: "dark", label: "Dark (warm)", dark: true },
] as const satisfies readonly { id: string; label: string; dark: boolean }[];

export type ThemeId = (typeof THEMES)[number]["id"];

// Where the visitor's choice is kept, in this browser only. No key: follow the device.
export const THEME_STORAGE_KEY = "heirloom-theme";

export function isThemeId(value: unknown): value is ThemeId {
  return THEMES.some((theme) => theme.id === value);
}

// The theme to use when the visitor hasn't chosen one: follow the device's setting.
export function deviceTheme(prefersDark: boolean): ThemeId {
  return prefersDark ? "dark" : "light";
}

// Puts one theme's class on <html> and takes the others off.
export function applyTheme(theme: ThemeId) {
  for (const { id } of THEMES) document.documentElement.classList.toggle(id, id === theme);
}

// Runs in <head> before the page is painted, so the right theme shows from the
// first frame: the saved choice, or else the device's setting.
// Plain text because it is inlined into the HTML; it only accepts theme ids from
// the list above. If storage can't be read, it still follows the device.
export const themeScript = `(function(){var ids=${JSON.stringify(THEMES.map((theme) => theme.id))};var t=null;try{t=localStorage.getItem(${JSON.stringify(THEME_STORAGE_KEY)})}catch(e){}if(ids.indexOf(t)<0){t=window.matchMedia("(prefers-color-scheme: dark)").matches?${JSON.stringify(deviceTheme(true))}:${JSON.stringify(deviceTheme(false))}}var c=document.documentElement.classList;for(var i=0;i<ids.length;i++){c.toggle(ids[i],ids[i]===t)}})()`;
