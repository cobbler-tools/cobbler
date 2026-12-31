// What counts as an uploadable page. Shared by the picker (browser) and the
// transcribe route (server), so keep this file free of server-only code.
// The vision model accepts JPEG, PNG and WebP; HEIC is not supported yet.
export const ACCEPTED_PAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PageType = (typeof ACCEPTED_PAGE_TYPES)[number];

export const ACCEPTED_PAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const PAGE_TYPES_LABEL = "JPG, PNG or WebP";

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

// The model API allows 10 MB per image after base64 encoding, which adds a third.
export const MAX_PAGE_BYTES = 7 * 1024 * 1024;
export const MAX_PAGE_LABEL = "7 MB";
