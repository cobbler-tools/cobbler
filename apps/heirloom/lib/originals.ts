// Private storage for the page images, server-side only. Never import this from client code.
// A page has up to three files: the original (the print copy), a thumbnail for "My recipes",
// and the smaller copy that is sent to the model for reading.
// 1. On Cloudflare: the private R2 bucket behind the `ORIGINALS` binding. The bucket has
//    no public address; an image leaves it only through the owner-checked route
//    app/api/library/pages/[id]/image.
// 2. Under `next dev` only: a git-ignored folder, `.local-originals/`, in the app directory.
//    It can hold real family pages, so THIS FILE IS THE ONLY CODE THAT TOUCHES THAT FOLDER.
//    It writes a file, reads it back and deletes it. Nothing copies the images anywhere else
//    (no temp directory, no log, no build output, no test fixture).
// 3. Neither available: every function reports failure, so callers refuse (fail closed).
//    On Cloudflare a missing binding never falls back to disk.
// Logs carry the storage key and a status only: never image bytes or the page's file name.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { PageType } from "./pages";

// The part of R2's bucket interface used here, described locally so that no types
// package is needed (as lib/db.ts does for Hyperdrive).
type Bucket = {
  put(key: string, value: Uint8Array, options?: { httpMetadata?: { contentType?: string } }): Promise<unknown>;
  get(key: string): Promise<{ arrayBuffer(): Promise<ArrayBuffer> } | null>;
  delete(key: string): Promise<void>;
};

type Store = { kind: "bucket"; bucket: Bucket } | { kind: "folder" } | null;

const LOCAL_FOLDER = ".local-originals";

// Keys are "<kind>/<owner id>/<page id>": which of the page's files, the owner's numeric id
// and the page's uuid. Every function checks this shape, so a key can never name a path
// outside the store.
const KEY_SHAPE = /^(originals|thumbnails|models)\/(\d+)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/;

export function originalKey(ownerId: number, pageId: string): string {
  return `originals/${ownerId}/${pageId}`;
}

export function thumbnailKey(ownerId: number, pageId: string): string {
  return `thumbnails/${ownerId}/${pageId}`;
}

export function modelCopyKey(ownerId: number, pageId: string): string {
  return `models/${ownerId}/${pageId}`;
}

function isBucket(value: unknown): value is Bucket {
  if (typeof value !== "object" || value === null) return false;
  const { put, get, delete: remove } = value as Record<string, unknown>;
  return typeof put === "function" && typeof get === "function" && typeof remove === "function";
}

function getStore(): Store {
  let onCloudflare = false;
  try {
    const { env } = getCloudflareContext();
    onCloudflare = true;
    const bucket = (env as { ORIGINALS?: unknown }).ORIGINALS;
    if (isBucket(bucket)) return { kind: "bucket", bucket };
  } catch {
    // not on Cloudflare (e.g. `next dev`)
  }
  if (onCloudflare) return null; // the binding is missing: refuse, never use the disk
  return process.env.NODE_ENV === "development" ? { kind: "folder" } : null;
}

// The local file for a key: <app directory>/.local-originals/<owner id>/<page id>, with
// ".thumbnail" or ".model" added for those two kinds (the original has no ending, as before).
// The parts come from KEY_SHAPE (a fixed word, digits and a uuid), so they cannot contain a
// path separator.
const LOCAL_ENDING: Record<string, string> = { originals: "", thumbnails: ".thumbnail", models: ".model" };

async function localPath(parts: RegExpExecArray): Promise<{ folder: string; file: string }> {
  const [, kind, ownerId, pageId] = parts;
  const { join } = await import("node:path");
  // turbopackIgnore: a runtime path, not something to trace or bundle.
  const folder = join(/* turbopackIgnore: true */ process.cwd(), LOCAL_FOLDER, ownerId);
  return { folder, file: join(folder, pageId + LOCAL_ENDING[kind]) };
}

function isMissingFile(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "ENOENT";
}

// Store an image. Returns false if it could not be stored.
export async function putOriginal(key: string, bytes: Uint8Array, type: PageType): Promise<boolean> {
  const parts = KEY_SHAPE.exec(key);
  const store = getStore();
  if (!parts || !store) {
    console.error(`originals: put refused (${parts ? "no storage" : "bad key"})`);
    return false;
  }
  try {
    if (store.kind === "bucket") {
      await store.bucket.put(key, bytes, { httpMetadata: { contentType: type } });
    } else {
      const { mkdir, writeFile } = await import("node:fs/promises");
      const { folder, file } = await localPath(parts);
      await mkdir(folder, { recursive: true });
      await writeFile(file, bytes);
    }
    return true;
  } catch {
    console.error(`originals: put failed for ${key}`);
    return false;
  }
}

// The image's bytes, or null if it is not there or could not be read.
export async function getOriginal(key: string): Promise<Uint8Array | null> {
  const parts = KEY_SHAPE.exec(key);
  const store = getStore();
  if (!parts || !store) {
    console.error(`originals: get refused (${parts ? "no storage" : "bad key"})`);
    return null;
  }
  try {
    if (store.kind === "bucket") {
      const object = await store.bucket.get(key);
      return object ? new Uint8Array(await object.arrayBuffer()) : null;
    }
    const { readFile } = await import("node:fs/promises");
    const { file } = await localPath(parts);
    return new Uint8Array(await readFile(file));
  } catch (error) {
    if (!isMissingFile(error)) console.error(`originals: get failed for ${key}`);
    return null;
  }
}

// Remove an image. Returns true if it is gone (also when it was never there).
export async function deleteOriginal(key: string): Promise<boolean> {
  const parts = KEY_SHAPE.exec(key);
  const store = getStore();
  if (!parts || !store) {
    console.error(`originals: delete refused (${parts ? "no storage" : "bad key"})`);
    return false;
  }
  try {
    if (store.kind === "bucket") {
      await store.bucket.delete(key);
    } else {
      const { rm } = await import("node:fs/promises");
      const { file } = await localPath(parts);
      await rm(file, { force: true });
    }
    return true;
  } catch {
    console.error(`originals: delete failed for ${key}`);
    return false;
  }
}
