// Read one kept page: the transcribe step of the core pipeline, library first.
// Template-agnostic: the page's template supplies the prompt, the JSON schema and the shape check.
// No image is sent here: the page's model copy is already in private storage.
// 1. Refuse early if the server has no model key or the visitor is not signed in.
// 2. Claim the page for reading (lib/library.ts): it must be this visitor's and waiting, in
//    need of a look, or cut off mid-read. One statement, so a page is never read twice at once.
// 3. Usage cap: reserve one of the email's pages for today (lib/free-pages.ts, unchanged).
//    If the cap says no, the page goes back to waiting and the answer says so: it will be
//    read on a later visit.
// 4. The model call (lib/transcribe.ts) on the stored model copy.
// 5. Save the recipes on the server, with what the read found about each one's continuity
//    (does it carry on from or onto another page), and mark the page ready. Nothing to press.
// 6. If anything did not work out, give the reserved page back, and mark the page as needing
//    a look (or waiting again, if the model was only busy).
// 7. A page of another kind (the model found no document of the template's kind, and said
//    what the page looks like instead): the page is kept and set aside with that word. It
//    is not a problem and is not read again. The reserved page goes back to the person but
//    stays in the day's global total and the network's count: the model call was paid
//    for (lib/free-pages.ts).
import { refundPage, reservePage, returnPageToPerson, visitorId } from "../../../../../../lib/free-pages";
import { claimPageForReading, endReading, isUuid, saveReadRecipes, setPageAside } from "../../../../../../lib/library";
import { getOriginal } from "../../../../../../lib/originals";
import { getSession } from "../../../../../../lib/session";
import { getTemplate } from "../../../../../../lib/templates";
import { transcribePage, transcriptionConfigured } from "../../../../../../lib/transcribe";

export const runtime = "nodejs";
export const maxDuration = 60;

// Every answer says where the page now stands, in `status`, with gentle words for the visitor.
function answer(httpStatus: number, status: string, message: string): Response {
  return Response.json({ status, error: message }, { status: httpStatus });
}

const NOT_FOUND = "That page wasn't found.";
const LATER = "This page is safely kept. It will be read the next time you visit.";
const NEEDS_LOOK = "We couldn't read this page. It is safely kept, and you can try again.";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!transcriptionConfigured()) return answer(503, "waiting", LATER);

  const session = await getSession();
  if (!session) return answer(401, "waiting", "Sign in with your email to have your pages read.");

  const { id } = await params;
  if (!isUuid(id)) return answer(404, "gone", NOT_FOUND);

  const claim = await claimPageForReading(session.emailId, id);
  if (!claim.ok) {
    if (claim.reason === "not-found") return answer(404, "gone", NOT_FOUND);
    if (claim.reason === "not-now") return answer(409, "busy", "This page is already being looked after.");
    return answer(503, "waiting", LATER);
  }

  const template = getTemplate(claim.template);
  if (!template) {
    console.error("read: the page names an unknown template");
    await endReading(session.emailId, id, "needs_look");
    return answer(502, "needs_look", NEEDS_LOOK);
  }

  // ───────────────────────────────────────────────────────────────────────
  // FREE-USE CAP. Everything past this point costs money, so a page is
  // reserved first and given back in `finally` unless the page ends up ready.
  // ───────────────────────────────────────────────────────────────────────
  const ipHash = visitorId(request);
  const reservation = await reservePage(session.emailId, ipHash);
  if (!reservation.ok) {
    await endReading(session.emailId, id, "waiting");
    if (reservation.reason === "unavailable") return answer(503, "waiting", LATER);
    return answer(
      429,
      "waiting",
      "That's all the reading for today. The rest are safely kept, and they'll be read the next time you visit.",
    );
  }

  // How the read ends. Anything but "ready" or "set_aside" gives the page back in full.
  let outcome: "ready" | "set_aside" | "waiting" | "needs_look" = "needs_look";
  try {
    const bytes = await getOriginal(claim.modelKey);
    if (!bytes) {
      console.error("read: the page's model copy is missing");
      return answer(502, "needs_look", NEEDS_LOOK);
    }

    const result = await transcribePage(template, Buffer.from(bytes), "image/jpeg");
    if (!result.ok) {
      // The model was only busy: the page waits and is tried again on a later visit.
      if (result.status === 429) {
        outcome = "waiting";
        return answer(503, "waiting", LATER);
      }
      return answer(502, "needs_look", NEEDS_LOOK);
    }

    // A page of another kind: kept, set aside, and said gently on its card.
    if (result.looksLike !== null) {
      if (!(await setPageAside(session.emailId, id, result.looksLike))) return answer(502, "needs_look", NEEDS_LOOK);
      outcome = "set_aside";
      return Response.json({ status: "set_aside", looksLike: result.looksLike });
    }

    const recipeIds = await saveReadRecipes(session.emailId, id, template, result.documents, result.continuity);
    if (!recipeIds) return answer(502, "needs_look", NEEDS_LOOK);

    outcome = "ready";
    // `freePagesLeft` is null when the plan has no per-person limit.
    return Response.json({ status: "ready", recipeIds, freePagesLeft: reservation.left });
  } finally {
    if (outcome === "set_aside") {
      // The person gets their page back; the day's global total and the network's count keep it.
      await returnPageToPerson(session.emailId);
    } else if (outcome !== "ready") {
      // A page that didn't become ready doesn't use up a free page.
      await refundPage(session.emailId, ipHash, reservation.plan);
      await endReading(session.emailId, id, outcome);
    }
  }
}
