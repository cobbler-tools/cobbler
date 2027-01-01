// Calls the Worker makes to itself: the queue consumer (custom-worker.ts) asking the Next
// app to read a page (app/api/internal/read-page). Shared by both sides, so it imports
// nothing: the Worker entry is bundled apart from the Next app.
// Plan: docs/plans/background-reading.md.
//
// How an internal route knows a call is the Worker's own, with no stored secret:
// 1. For each call the queue handler makes a random token, adds it to a set of live tokens
//    on globalThis, sends it in a header, and removes it when the call has ended. A set,
//    because two calls can run in one isolate at once.
// 2. The route answers 404 unless the header is present AND in the set. Nobody outside can
//    know a token: it never leaves the isolate. With no queue handler (next dev, next
//    start) the set does not exist, so the route always answers 404.
// 3. As an extra, the Worker's fetch refuses outside requests for these paths (isInternalPath).

export const INTERNAL_READ_PATH = "/api/internal/read-page";
export const INTERNAL_TOKEN_HEADER = "x-heirloom-internal";
const INTERNAL_PREFIX = "/api/internal";

const holder = globalThis as typeof globalThis & { heirloomInternalTokens?: Set<string> };

// The queue handler's side: a token that is live until `end()` is called.
export function startInternalCall(): { token: string; end: () => void } {
  const tokens = (holder.heirloomInternalTokens ??= new Set<string>());
  const token = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  tokens.add(token);
  return { token, end: () => void tokens.delete(token) };
}

// The route's side. False for a missing or empty header, whatever the set holds.
export function isInternalCall(request: Request): boolean {
  const token = request.headers.get(INTERNAL_TOKEN_HEADER);
  if (!token) return false;
  return holder.heirloomInternalTokens?.has(token) === true;
}

// Whether a path from outside points at an internal route, however it is written: decoded
// (more than once, for a path encoded twice), lower-cased, with "\" read as "/" and repeated
// slashes folded. It looks anywhere in the path, and a path that cannot be decoded counts
// as internal: refusing too much here costs nothing, since nothing outside uses these paths.
export function isInternalPath(pathname: string): boolean {
  let path = pathname;
  try {
    for (let round = 0; round < 3; round++) path = decodeURIComponent(path);
  } catch {
    return true;
  }
  path = path.toLowerCase().replace(/\\/g, "/").replace(/\/{2,}/g, "/");
  return path.includes(INTERNAL_PREFIX);
}

// What the queue sends for one page. Made by the server at upload: the owner is the
// session's email id, and ipHash is that upload's network (lib/free-pages.ts visitorId),
// which the free-use cap needs and the consumer cannot work out.
export type ReadMessage = { pageId: string; ownerId: number; ipHash: string };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SHA256_HEX = /^[0-9a-f]{64}$/;

export function asReadMessage(value: unknown): ReadMessage | null {
  if (typeof value !== "object" || value === null) return null;
  const { pageId, ownerId, ipHash } = value as Record<string, unknown>;
  if (typeof pageId !== "string" || !UUID.test(pageId)) return null;
  if (typeof ownerId !== "number" || !Number.isSafeInteger(ownerId) || ownerId <= 0) return null;
  if (typeof ipHash !== "string" || !SHA256_HEX.test(ipHash)) return null;
  return { pageId, ownerId, ipHash };
}

// What to do with a message once the read has answered: "ack" (done with it), or the
// number of seconds after which the queue should deliver it again.
// `answer` is the internal route's JSON, or null for anything else (a refusal, a crash,
// an answer that is not JSON). Only an outcome named here is ever acked. (The one other
// ack is the consumer's own: a message that is not in the expected shape, which no number
// of deliveries could ever read.)
const RETRY_SOON = 60; // the model or the server was busy
// Longer than READING_TIMEOUT (lib/library.ts, 3 minutes), so a read that was cut off can
// be claimed again by the time the message comes back.
const RETRY_AFTER_TIMEOUT = 240;

export function afterRead(answer: unknown): "ack" | number {
  if (typeof answer !== "object" || answer === null) return RETRY_AFTER_TIMEOUT;
  const { status, why } = answer as Record<string, unknown>;
  switch (status) {
    case "ready":
    case "set_aside":
    case "needs_look":
    case "done":
    case "gone":
      return "ack";
    case "waiting":
      // The day's reading is used up: no retry, or a full day would loop. The page stays
      // waiting and is picked up on a later visit.
      if (why === "cap") return "ack";
      if (why === "busy-model" || why === "unavailable") return RETRY_SOON;
      return RETRY_AFTER_TIMEOUT;
    case "reading":
      return RETRY_AFTER_TIMEOUT;
    default:
      return RETRY_AFTER_TIMEOUT;
  }
}
