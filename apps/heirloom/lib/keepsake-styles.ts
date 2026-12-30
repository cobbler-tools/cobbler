// The layouts a keepsake page can use. Shared by every template:
// each one is a class on the page (see "Keepsake page" in globals.css).
// `premium` marks a layout for a future paid tier and shows a badge. There are
// no payments yet: every layout is usable, and none is marked premium so far.
export const KEEPSAKE_STYLES = [
  {
    id: "classic",
    label: "Classic cookbook",
    description: "Serif type and a centred title, with the original in a column beside the text.",
    premium: false,
  },
  {
    id: "modern",
    label: "Modern card",
    description: "Clean sans-serif type, with the original across the top.",
    premium: false,
  },
  {
    id: "original-first",
    label: "Original first",
    description: "The handwriting large, with the typed version beside it as its companion.",
    premium: false,
  },
] as const satisfies readonly { id: string; label: string; description: string; premium: boolean }[];

export type KeepsakeStyleId = (typeof KEEPSAKE_STYLES)[number]["id"];
export const DEFAULT_KEEPSAKE_STYLE: KeepsakeStyleId = "classic";
