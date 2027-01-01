// Read one kept page: the transcribe step of the core pipeline. Server-side only.
// One function for every caller, so the caps and refunds are one piece of code:
// the read route (a person: "Try reading again", the fallback for long-waiting pages) and the queue
// consumer (custom-worker.ts, through app/api/internal/read-page).
// Template-agnostic: the page's template supplies the prompt, the JSON schema and the shape check.
// No image comes in here: the page's model copy is already in private storage.
// 1. Claim the page for reading (lib/library.ts). One statement, so a page is never read
//    twice at once. What can be claimed depends on who asks (see claimPageForReading).
// 2. Usage cap: reserve one of the email's pages for today (lib/free-pages.ts). If the cap
//    says no, the page goes back to waiting.
// 3. The model call (lib/transcribe.ts) on the stored model copy.
// 4. Save the documents, with what the read found about each one's continuity, and mark
//    the page ready.
// 5. If anything did not work out, give the reserved page back, and mark the page as
//    needing a look (or waiting again, if the model was only busy).
// 6. A page of another kind (no document of the template's kind; the model said what the
//    page looks like instead): kept and set aside with that word. The reserved page goes
//    back to the person but stays in the day's global total and the network's count: the
//    model call was paid for.
// The answer says where the page now stands; each caller puts its own words on it.
import { refundPage, reservePage, returnPageToPerson } from "./free-pages";
import { claimPageForReading, endReading, saveReadRecipes, setPageAside, type Reader } from "./library";
import { getOriginal } from "./originals";
import type { PageLook } from "./pages";
import { getTemplate } from "./templates";
import { transcribePage, transcriptionConfigured } from "./transcribe";

export type ReadOutcome =
  // `freePagesLeft` is null when the plan has no per-person limit.
  | { status: "ready"; recipeIds: string[]; freePagesLeft: number | null }
  | { status: "set_aside"; looksLike: PageLook }
  | { status: "needs_look" }
  // Not read, and still waiting: the day's reading is used up (cap), the model was busy,
  // or the server could not do it just now (no database, no model key).
  | { status: "waiting"; why: "cap" | "busy-model" | "unavailable" }
  // Not touched: someone else is reading it right now; there is nothing to read (it is
  // ready, set aside, needs a look that this caller may not retry, or has no model copy);
  // or it is not this owner's page at all.
  | { status: "reading" }
  | { status: "done" }
  | { status: "gone" };

// `ownerId` must come from the server (the session, or a message the server made), never
// from the browser. `ipHash` is the visitor's network (lib/free-pages.ts visitorId).
export async function readKeptPage(ownerId: number, pageId: string, ipHash: string, who: Reader): Promise<ReadOutcome> {
  if (!transcriptionConfigured()) return { status: "waiting", why: "unavailable" };

  const claim = await claimPageForReading(ownerId, pageId, who);
  if (!claim.ok) {
    if (claim.reason === "not-found") return { status: "gone" };
    if (claim.reason === "unavailable") return { status: "waiting", why: "unavailable" };
    return { status: claim.reason };
  }

  const template = getTemplate(claim.template);
  if (!template) {
    console.error("read: the page names an unknown template");
    await endReading(ownerId, pageId, "needs_look");
    return { status: "needs_look" };
  }

  // ───────────────────────────────────────────────────────────────────────
  // FREE-USE CAP. Everything past this point costs money, so a page is
  // reserved first and given back in `finally` unless the page ends up ready.
  // ───────────────────────────────────────────────────────────────────────
  const reservation = await reservePage(ownerId, ipHash);
  if (!reservation.ok) {
    await endReading(ownerId, pageId, "waiting");
    return { status: "waiting", why: reservation.reason === "unavailable" ? "unavailable" : "cap" };
  }

  // How the read ends. Anything but "ready" or "set_aside" gives the page back in full.
  let outcome: "ready" | "set_aside" | "waiting" | "needs_look" = "needs_look";
  try {
    const bytes = await getOriginal(claim.modelKey);
    if (!bytes) {
      console.error("read: the page's model copy is missing");
      return { status: "needs_look" };
    }

    const result = await transcribePage(template, Buffer.from(bytes), "image/jpeg");
    if (!result.ok) {
      // The model was only busy (rate limit, overloaded, a problem on its side, a dropped
      // connection): nothing is wrong with the page, so it waits and is tried again later.
      if (result.busy) {
        outcome = "waiting";
        return { status: "waiting", why: "busy-model" };
      }
      return { status: "needs_look" };
    }

    // A page of another kind: kept, set aside, and said gently on its card.
    if (result.looksLike !== null) {
      if (!(await setPageAside(ownerId, pageId, result.looksLike))) return { status: "needs_look" };
      outcome = "set_aside";
      return { status: "set_aside", looksLike: result.looksLike };
    }

    const recipeIds = await saveReadRecipes(ownerId, pageId, template, result.documents, result.continuity);
    if (!recipeIds) return { status: "needs_look" };

    outcome = "ready";
    return { status: "ready", recipeIds, freePagesLeft: reservation.left };
  } finally {
    if (outcome === "set_aside") {
      // The person gets their page back; the day's global total and the network's count keep it.
      await returnPageToPerson(ownerId);
    } else if (outcome !== "ready") {
      // A page that didn't become ready doesn't use up a free page.
      await refundPage(ownerId, ipHash, reservation.plan);
      await endReading(ownerId, pageId, outcome);
    }
  }
}
