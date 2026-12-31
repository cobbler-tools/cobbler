// Transcribe step of the core pipeline. Template-agnostic: the template supplies
// the prompt, the JSON schema and the shape check.
// 1. Refuse early if the server has no model key or the visitor is not signed in.
// 2. Read the form: the page image and the template id.
// 3. Check the image's size and real type (by its first bytes, not the browser's claim).
// 3b. Duplicate check: if the visitor has already saved exactly this image (same sha-256,
//    computed here from the uploaded bytes), say so instead of transcribing: no model call,
//    no free page used. `again=1` skips the check ("Transcribe again anyway").
// 4. Usage cap: reserve one of the email's pages for today, or refuse. The email's plan
//    (free, comped, dev) sets its limit; it comes from the database, never from the request.
// 5. The model call (lib/transcribe.ts): image + template prompt in, checked documents out.
// 6. Return the documents (always a list), or give the reserved page back if anything failed.
//    The image is never stored: it lives in memory for this request only.
import { createHash } from "node:crypto";
import { MAX_PAGE_BYTES, MAX_PAGE_LABEL, PAGE_TYPES_LABEL, sniffPageType } from "../../../lib/pages";
import { getTemplate } from "../../../lib/templates";
import { refundPage, reservePage, visitorId } from "../../../lib/free-pages";
import { duplicateAnswer, findSavedCopy } from "../../../lib/library";
import { fail } from "../../../lib/respond";
import { getSession } from "../../../lib/session";
import { transcribePage, transcriptionConfigured } from "../../../lib/transcribe";

export const runtime = "nodejs";
export const maxDuration = 60;

export async function POST(request: Request) {
  if (!transcriptionConfigured()) {
    return fail(503, "Transcription isn't configured on this server yet.");
  }

  // Free transcription is for signed-in visitors: the cap counts per verified email.
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to transcribe.");

  // Refuse oversized bodies before buffering them (the form adds a little overhead).
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_PAGE_BYTES + 64 * 1024) {
    return fail(413, `That page is too large. The limit is ${MAX_PAGE_LABEL}.`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "The upload couldn't be read. Please try again.");
  }

  const page = form.get("page");
  const templateId = form.get("template");
  if (!(page instanceof File) || page.size === 0) return fail(400, "No page was sent.");

  const template = typeof templateId === "string" ? getTemplate(templateId) : undefined;
  if (!template) return fail(400, "Unknown document type.");

  if (page.size > MAX_PAGE_BYTES) {
    return fail(413, `That page is too large. The limit is ${MAX_PAGE_LABEL}.`);
  }

  const bytes = Buffer.from(await page.arrayBuffer());
  const mediaType = sniffPageType(bytes);
  if (!mediaType) return fail(415, `That file isn't a supported image. Use ${PAGE_TYPES_LABEL}.`);

  // Already saved by this visitor? Answer before anything is reserved or sent to the model.
  if (form.get("again") !== "1") {
    const copy = await findSavedCopy(session.emailId, createHash("sha256").update(bytes).digest("hex"));
    if (copy) return duplicateAnswer(copy);
  }

  // ───────────────────────────────────────────────────────────────────────
  // FREE-USE CAP. Everything past this point costs money, so a page is
  // reserved first and given back in `finally` unless the transcription succeeds.
  // ───────────────────────────────────────────────────────────────────────
  const ipHash = visitorId(request);
  const reservation = await reservePage(session.emailId, ipHash);
  if (!reservation.ok) {
    if (reservation.reason === "visitor") {
      return fail(429, `You've used today's ${reservation.limit} pages. Come back tomorrow.`);
    }
    if (reservation.reason === "network") {
      return fail(429, "Too many pages from this network today. Please come back tomorrow.");
    }
    if (reservation.reason === "global") {
      return fail(429, "Free transcription is paused for today. Please come back tomorrow.");
    }
    return fail(503, "Free transcription is unavailable right now. Please try again later.");
  }

  let succeeded = false;
  try {
    const result = await transcribePage(template, bytes, mediaType);
    if (!result.ok) return fail(result.status, result.message);

    succeeded = true;
    // `plan` is sent for display only. `freePagesLeft` is null when the plan has no per-person limit.
    return Response.json({
      template: template.id,
      documents: result.documents,
      plan: reservation.plan,
      freePagesLeft: reservation.left,
    });
  } finally {
    // A failed transcription doesn't use up a free page.
    if (!succeeded) await refundPage(session.emailId, ipHash, reservation.plan);
  }
}
