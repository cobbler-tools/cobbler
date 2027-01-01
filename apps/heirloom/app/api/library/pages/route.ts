// Library first: keep one photo. The three copies the browser made of it are stored and its
// row is written, status "waiting"; reading it is a separate request (pages/[id]/read).
// Template-agnostic: the template is only checked to exist and recorded on the page.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. Refuse oversized bodies: by their declared length at once, and by counting the body
//    as it is read, so a missing or wrong Content-Length is not trusted. Under `next dev`
//    and `next start` that stops a large body before it is all in memory. On Cloudflare
//    the adapter (OpenNext) has already read the whole body before this route runs, so
//    there the first limit is Cloudflare's own; this one still bounds what is parsed.
// 3. Read the form and keep the photo: see `keep` below.
import { visitorId } from "../../../../lib/free-pages";
import { duplicateAnswer, findSavedCopy, isUuid, keepPage } from "../../../../lib/library";
import { MAX_MODEL_COPY_BYTES, MAX_PRINT_COPY_BYTES, MAX_THUMBNAIL_BYTES, sniffPageType } from "../../../../lib/pages";
import { enqueueRead } from "../../../../lib/reading-queue";
import { getSession } from "../../../../lib/session";
import { getTemplate } from "../../../../lib/templates";

export const runtime = "nodejs";

const MAX_FILENAME_LENGTH = 255;
const SHA256_HEX = /^[0-9a-f]{64}$/;

// The largest body a photo's three copies can make (the form adds a little), checked
// before anything is buffered.
const MAX_BODY_BYTES = MAX_PRINT_COPY_BYTES + MAX_MODEL_COPY_BYTES + MAX_THUMBNAIL_BYTES + 64 * 1024;

const NOT_KEPT = "That photo couldn't be kept just now. Please try it again in a little while.";

// A refusal: gentle words for the visitor, and a `reason` the page uses
// to decide what to do with the rest of the photos picked.
function decline(status: number, error: string, reason: string): Response {
  return Response.json({ error, reason }, { status });
}

// The request's body, read piece by piece and counted. Null as soon as it passes
// MAX_BODY_BYTES (the rest is not read), or if there is no body to read. This does not
// rely on the Content-Length header, which a sender can leave out or get wrong.
async function readBody(request: Request): Promise<Uint8Array | null> {
  if (!request.body) return null;
  const pieces: Uint8Array[] = [];
  let total = 0;
  try {
    const reader = request.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > MAX_BODY_BYTES) {
        await reader.cancel();
        return null;
      }
      pieces.push(value);
    }
  } catch {
    return null; // the upload was cut off
  }
  const body = new Uint8Array(total);
  let offset = 0;
  for (const piece of pieces) {
    body.set(piece, offset);
    offset += piece.byteLength;
  }
  return body;
}

// One of the three copies: a JPEG (by its first bytes) within its size limit, or null.
async function readJpeg(value: FormDataEntryValue | null, maxBytes: number): Promise<Uint8Array | null> {
  if (!(value instanceof File) || value.size === 0 || value.size > maxBytes) return null;
  const bytes = new Uint8Array(await value.arrayBuffer());
  return sniffPageType(bytes) === "image/jpeg" ? bytes : null;
}

// Keep one photo. Nothing is read here and no free page is used.
// Everything the browser sends is untrusted. The owner is the session's email id.
// 1. The three copies the browser made (lib/pages.ts): `print`, `thumb` and `model`. Each must
//    be a JPEG within its limit. The browser sizes them, so a visitor should never be refused here.
// 2. `hash`: the sha-256 of the visitor's own file, worked out in their browser, because that
//    file is never sent. It is only used to tell this same visitor "you already have this
//    one", and the lookup names the owner, so a wrong hash can only spoil their own check.
// 3. Duplicate check, unless `copy=1` ("Add it again").
// 4. Keep it (lib/library.ts): the saved-page limits, the three files, the row ("waiting").
// 5. Send the page to be read in the background (lib/reading-queue.ts). The message names
//    the owner from the session and this request's network, for the free-use cap.
// 6. Answer with the page's id, its batch (which the next photo of the same pick sends
//    back), and who will have it read: "queued" or "browser".
async function keep(ownerId: number, ipHash: string, form: FormData): Promise<Response> {
  const print = await readJpeg(form.get("print"), MAX_PRINT_COPY_BYTES);
  const thumbnail = await readJpeg(form.get("thumb"), MAX_THUMBNAIL_BYTES);
  const modelCopy = await readJpeg(form.get("model"), MAX_MODEL_COPY_BYTES);
  if (!print || !thumbnail || !modelCopy) return decline(400, NOT_KEPT, "unreadable");

  const hash = form.get("hash");
  if (typeof hash !== "string" || !SHA256_HEX.test(hash)) return decline(400, NOT_KEPT, "unreadable");

  const templateId = form.get("template");
  const template = typeof templateId === "string" ? getTemplate(templateId) : undefined;
  if (!template) return decline(400, NOT_KEPT, "unreadable");

  if (form.get("copy") !== "1") {
    const copy = await findSavedCopy(ownerId, hash);
    if (copy) return duplicateAnswer(copy);
  }

  const name = form.get("name");
  const batch = form.get("batch");
  const result = await keepPage({
    ownerId,
    print,
    thumbnail,
    modelCopy,
    filename: typeof name === "string" && name ? name.slice(0, MAX_FILENAME_LENGTH) : null,
    hash,
    template: template.id,
    batchId: isUuid(batch) ? batch : null,
  });

  if (!result.ok) {
    if (result.reason === "plan") return decline(403, "Keeping pages isn't available on your plan yet.", "plan");
    if (result.reason === "account") {
      return decline(
        403,
        `Your Heirloom is full: it holds ${result.limit} pages. Remove a page to make room for more.`,
        "full",
      );
    }
    if (result.reason === "global") {
      return decline(503, "We can't keep new pages just now. Please come back a little later.", "paused");
    }
    return decline(503, NOT_KEPT, "unavailable");
  }
  // Hand the page to the background reader. "queued": it will be read with nothing more
  // from the browser. "browser": there is no queue here (local development) or the send
  // did not work, so the browser asks for the read itself, as it always did.
  const queued = await enqueueRead({ pageId: result.pageId, ownerId, ipHash });
  return Response.json(
    { pageId: result.pageId, batchId: result.batchId, status: "waiting", reading: queued ? "queued" : "browser" },
    { status: 201 },
  );
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return decline(401, "Sign in with your email to add photos.", "signed-out");

  // A declared length that is too long is refused at once. The header can be wrong or
  // missing, so the body is also counted as it is read and dropped past the limit.
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) return decline(413, NOT_KEPT, "unreadable");
  const body = await readBody(request);
  if (!body) return decline(413, NOT_KEPT, "unreadable");

  let form: FormData;
  try {
    // Parsed from the bytes already counted, with the request's own form boundary.
    form = await new Response(body as Uint8Array<ArrayBuffer>, {
      headers: { "Content-Type": request.headers.get("content-type") ?? "" },
    }).formData();
  } catch {
    return decline(400, NOT_KEPT, "unreadable");
  }
  return keep(session.emailId, visitorId(request), form);
}
