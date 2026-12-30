// The page styles a keepsake can be laid out in. Shared by every template:
// each style is a class on the page (see "Keepsake page" in globals.css).
export const KEEPSAKE_STYLES = [
  {
    id: "classic",
    label: "Classic cookbook",
    description: "Serif type and a centred title, with the original in a column beside the text.",
  },
  {
    id: "modern",
    label: "Modern card",
    description: "Clean sans-serif type, with the original across the top.",
  },
  {
    id: "original-first",
    label: "Original first",
    description: "The handwriting large, with the typed version beside it as its companion.",
  },
] as const;

export type KeepsakeStyleId = (typeof KEEPSAKE_STYLES)[number]["id"];
export const DEFAULT_KEEPSAKE_STYLE: KeepsakeStyleId = "classic";
