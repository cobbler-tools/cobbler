// Page images: the types that can be stored, and the copies made of each photo. Shared by
// the browser and the server, so keep this file free of server-only code.
// New pages are always JPEG (the browser's copies); PNG and WebP remain for pages saved earlier.
export const ACCEPTED_PAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PageType = (typeof ACCEPTED_PAGE_TYPES)[number];

// Identify an image by its signature bytes; null if it is not one we accept.
// The server uses this instead of the type the browser claims.
export function sniffPageType(bytes: Uint8Array): PageType | null {
  const startsWith = (signature: number[], offset = 0) =>
    signature.every((byte, index) => bytes[offset + index] === byte);

  if (startsWith([0xff, 0xd8, 0xff])) return "image/jpeg";
  if (startsWith([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "image/png";
  // "RIFF" ....(size).... "WEBP"
  if (startsWith([0x52, 0x49, 0x46, 0x46]) && startsWith([0x57, 0x45, 0x42, 0x50], 8)) return "image/webp";
  return null;
}

// What a page can look like when it holds no document of the kind it was read as. The model
// picks one (lib/transcribe.ts); it is kept on the page (pages.looks_like) and the list says
// it gently. A kind that has its own template is never offered for that template's pages.
export const PAGE_LOOKS = ["letter", "journal", "list", "photo", "screen", "other"] as const;
export type PageLook = (typeof PAGE_LOOKS)[number];

// A stored or answered value, checked; null if it is not one of the kinds above.
export function asPageLook(value: unknown): PageLook | null {
  return typeof value === "string" && (PAGE_LOOKS as readonly string[]).includes(value) ? (value as PageLook) : null;
}

// Library first: the browser makes three JPEG copies of each photo before upload, so the
// visitor never has to think about sizes. Long side in pixels (a photo is never enlarged)
// and JPEG quality from 0 to 1.
//   print copy   kept; what the keepsake shows and prints (3300px is 11in at 300dpi)
//   model copy   kept; what is sent to the model for reading
//   thumbnail    kept; the small picture on "My recipes"
export const PRINT_COPY = { longSide: 3300, quality: 0.9 } as const;
export const MODEL_COPY = { longSide: 1600, quality: 0.85 } as const;
export const THUMBNAIL = { longSide: 400, quality: 0.8 } as const;

// The most the server accepts for each copy. The browser lowers a copy's quality until
// it fits, so these are a backstop the visitor should never meet.
export const MAX_PRINT_COPY_BYTES = 10 * 1024 * 1024;
export const MAX_MODEL_COPY_BYTES = 3 * 1024 * 1024;
export const MAX_THUMBNAIL_BYTES = 512 * 1024;
