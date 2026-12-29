// What counts as an uploadable page. Shared by the picker (browser) and the
// transcribe route (server), so keep this file free of server-only code.
// The vision model accepts JPEG, PNG and WebP; HEIC is not supported yet.
export const ACCEPTED_PAGE_TYPES = ["image/jpeg", "image/png", "image/webp"] as const;
export type PageType = (typeof ACCEPTED_PAGE_TYPES)[number];

export const ACCEPTED_PAGE_EXTENSIONS = [".jpg", ".jpeg", ".png", ".webp"] as const;
export const PAGE_TYPES_LABEL = "JPG, PNG or WebP";

// The model API allows 10 MB per image after base64 encoding, which adds a third.
export const MAX_PAGE_BYTES = 7 * 1024 * 1024;
export const MAX_PAGE_LABEL = "7 MB";
