// The copies of a photo that are made in the browser before upload. Browser only: this
// uses the canvas, so never import it from server code. No library is involved.
// 1. Open the photo, turned the way its orientation says. If this browser can't (HEIC
//    outside Safari, a damaged file), the answer is null and the caller skips it gently.
// 2. Draw the print copy (lib/pages.ts: long side and quality), white behind anything
//    see-through, never enlarged.
// 3. Draw the model copy from the print copy, and the thumbnail from the model copy:
//    stepping down keeps small copies sharp.
// 4. Each copy is a JPEG within its byte limit: if one comes out too heavy, its quality is
//    lowered, then its size, until it fits. The visitor never sees a size message.
// The visitor's own file is never changed and never sent; only these copies are.
import {
  MAX_MODEL_COPY_BYTES,
  MAX_PRINT_COPY_BYTES,
  MAX_THUMBNAIL_BYTES,
  MODEL_COPY,
  PRINT_COPY,
  THUMBNAIL,
} from "./pages";

export type PhotoCopies = { print: Blob; model: Blob; thumbnail: Blob };

type Picture = { source: CanvasImageSource; width: number; height: number; close: () => void };

const LOWEST_QUALITY = 0.5;
const QUALITY_STEP = 0.1;
const SMALLER = 0.85; // each further try, once quality is at its lowest
const SMALLEST_SIDE = 200;

// The sha-256 of the file exactly as the visitor chose it, in hex. It is how "you already
// have this one" is recognised, since the file itself never leaves the browser.
export async function hashFile(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

// Open the photo. `createImageBitmap` turns it as its orientation says; older browsers
// fall back to an <img>, which does the same. Null if neither can read it.
async function open(file: Blob): Promise<Picture | null> {
  try {
    const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
    return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close() };
  } catch {
    // try the <img> way below
  }
  const url = URL.createObjectURL(file);
  try {
    const image = new Image();
    image.src = url;
    await image.decode();
    if (image.naturalWidth === 0 || image.naturalHeight === 0) return null;
    return { source: image, width: image.naturalWidth, height: image.naturalHeight, close: () => {} };
  } catch {
    return null;
  } finally {
    URL.revokeObjectURL(url); // a decoded image no longer needs it
  }
}

// A canvas holding the picture with its long side at most `longSide`. Null if this
// browser can't make one that size.
function draw(picture: Pick<Picture, "source" | "width" | "height">, longSide: number): HTMLCanvasElement | null {
  const scale = Math.min(1, longSide / Math.max(picture.width, picture.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(picture.width * scale));
  canvas.height = Math.max(1, Math.round(picture.height * scale));
  const context = canvas.getContext("2d");
  if (!context) return null;
  context.fillStyle = "#ffffff"; // JPEG has no see-through: paper white behind a PNG's
  context.fillRect(0, 0, canvas.width, canvas.height);
  context.imageSmoothingQuality = "high";
  context.drawImage(picture.source, 0, 0, canvas.width, canvas.height);
  return canvas;
}

function toJpeg(canvas: HTMLCanvasElement, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob && blob.type === "image/jpeg" ? blob : null), "image/jpeg", quality);
  });
}

// A canvas as something to draw the next, smaller copy from.
function asPicture(canvas: HTMLCanvasElement): Pick<Picture, "source" | "width" | "height"> {
  return { source: canvas, width: canvas.width, height: canvas.height };
}

function release(canvas: HTMLCanvasElement): void {
  canvas.width = 0; // gives the pixels back at once; phones run short of canvas memory
  canvas.height = 0;
}

// One copy as a JPEG within `maxBytes`, with the canvas it was made from (the next,
// smaller copy is drawn from it). Null if it could not be made.
async function copy(
  picture: Pick<Picture, "source" | "width" | "height">,
  spec: { longSide: number; quality: number },
  maxBytes: number,
): Promise<{ blob: Blob; canvas: HTMLCanvasElement } | null> {
  let longSide = spec.longSide;
  while (longSide >= SMALLEST_SIDE) {
    const canvas = draw(picture, longSide);
    if (!canvas) return null;
    for (let quality = spec.quality; quality >= LOWEST_QUALITY - 0.001; quality -= QUALITY_STEP) {
      const blob = await toJpeg(canvas, quality);
      if (!blob) break;
      if (blob.size <= maxBytes) return { blob, canvas };
    }
    release(canvas);
    longSide = Math.floor(longSide * SMALLER);
  }
  return null;
}

// The three copies of one photo, or null if this browser couldn't open or draw it.
export async function makeCopies(file: Blob): Promise<PhotoCopies | null> {
  const picture = await open(file);
  if (!picture) return null;
  const canvases: HTMLCanvasElement[] = [];
  try {
    const print = await copy(picture, PRINT_COPY, MAX_PRINT_COPY_BYTES);
    if (!print) return null;
    canvases.push(print.canvas);
    const model = await copy(asPicture(print.canvas), MODEL_COPY, MAX_MODEL_COPY_BYTES);
    if (!model) return null;
    canvases.push(model.canvas);
    const thumbnail = await copy(asPicture(model.canvas), THUMBNAIL, MAX_THUMBNAIL_BYTES);
    if (!thumbnail) return null;
    canvases.push(thumbnail.canvas);
    return { print: print.blob, model: model.blob, thumbnail: thumbnail.blob };
  } catch {
    return null; // e.g. the canvas ran out of memory
  } finally {
    picture.close();
    canvases.forEach(release);
  }
}
