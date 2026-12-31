// Two ways in, told apart by the form, until the old one is removed:
// A. Library first ("keep"): the form has a `print` file. See `keep` below.
// B. "Save to my Heirloom" (the older flow): store one page image and the recipes (or other
//    documents) found on it. Steps 1 to 7 describe this one.
// Template-agnostic: the template supplies the field specs the recipes are rebuilt against.
// Everything the browser sends is untrusted.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. Refuse oversized bodies before buffering them.
// 3. Read the form: the page image, the template id, the layout, and the recipes as JSON.
// 4. Check the image's size and real type (by its first bytes), as the transcribe route does.
// 5. Rebuild every recipe against the template's fields, keeping only known fields in known
//    shapes, and cap its size. The title is worked out here, not taken from the browser.
// 5b. Duplicate check: if the visitor has already saved exactly this image, say so instead
//    of saving. `copy=1` skips the check ("Save as a new copy").
// 6. Save (lib/library.ts): limits, image and rows. Saving makes no model call and never
//    uses a free page.
// 7. Return the new page's id and version and the recipes' ids, in the order sent.
import { createHash } from "node:crypto";
import { KEEPSAKE_STYLES } from "../../../../lib/keepsake-styles";
import { duplicateAnswer, findSavedCopy, isUuid, keepPage, readSentRecipes, savePage } from "../../../../lib/library";
import { MAX_PAGE_RECIPES_BYTES, MAX_RECIPES_PER_PAGE } from "../../../../lib/limits";
import {
  MAX_MODEL_COPY_BYTES,
  MAX_PAGE_BYTES,
  MAX_PAGE_LABEL,
  MAX_PRINT_COPY_BYTES,
  MAX_THUMBNAIL_BYTES,
  PAGE_TYPES_LABEL,
  sniffPageType,
} from "../../../../lib/pages";
import { fail } from "../../../../lib/respond";
import { getSession } from "../../../../lib/session";
import { getTemplate } from "../../../../lib/templates";

export const runtime = "nodejs";

const MAX_FILENAME_LENGTH = 255;
const SHA256_HEX = /^[0-9a-f]{64}$/;

// The largest body either path can send, checked before anything is buffered.
const MAX_BODY_BYTES =
  Math.max(MAX_PRINT_COPY_BYTES + MAX_MODEL_COPY_BYTES + MAX_THUMBNAIL_BYTES, MAX_PAGE_BYTES + MAX_PAGE_RECIPES_BYTES) +
  64 * 1024;

// A refusal on the keep path: gentle words for the visitor, and a `reason` the page uses
// to decide what to do with the rest of the photos picked.
function decline(status: number, error: string, reason: string): Response {
  return Response.json({ error, reason }, { status });
}

// One of the three copies: a JPEG (by its first bytes) within its size limit, or null.
async function readJpeg(value: FormDataEntryValue | null, maxBytes: number): Promise<Uint8Array | null> {
  if (!(value instanceof File) || value.size === 0 || value.size > maxBytes) return null;
  const bytes = new Uint8Array(await value.arrayBuffer());
  return sniffPageType(bytes) === "image/jpeg" ? bytes : null;
}

// Library first: keep one photo. Nothing is read here and no free page is used.
// Everything the browser sends is untrusted. The owner is the session's email id.
// 1. The three copies the browser made (lib/pages.ts): `print`, `thumb` and `model`. Each must
//    be a JPEG within its limit. The browser sizes them, so a visitor should never be refused here.
// 2. `hash`: the sha-256 of the visitor's own file, worked out in their browser, because that
//    file is never sent. It is only used to tell this same visitor "you already have this
//    one", and the lookup names the owner, so a wrong hash can only spoil their own check.
// 3. Duplicate check, unless `copy=1` ("Add it again").
// 4. Keep it (lib/library.ts): the saved-page limits, the three files, the row ("waiting").
// 5. Answer with the page's id and its batch, which the next photo of the same pick sends back.
async function keep(ownerId: number, form: FormData): Promise<Response> {
  const notKept = "That photo couldn't be kept just now. Please try it again in a little while.";
  const print = await readJpeg(form.get("print"), MAX_PRINT_COPY_BYTES);
  const thumbnail = await readJpeg(form.get("thumb"), MAX_THUMBNAIL_BYTES);
  const modelCopy = await readJpeg(form.get("model"), MAX_MODEL_COPY_BYTES);
  if (!print || !thumbnail || !modelCopy) return decline(400, notKept, "unreadable");

  const hash = form.get("hash");
  if (typeof hash !== "string" || !SHA256_HEX.test(hash)) return decline(400, notKept, "unreadable");

  const templateId = form.get("template");
  const template = typeof templateId === "string" ? getTemplate(templateId) : undefined;
  if (!template) return decline(400, notKept, "unreadable");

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
    return decline(503, notKept, "unavailable");
  }
  return Response.json({ pageId: result.pageId, batchId: result.batchId, status: "waiting" }, { status: 201 });
}

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to save.");

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_BODY_BYTES) {
    return fail(413, `That page is too large to save. The limit is ${MAX_PAGE_LABEL}.`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "The page couldn't be read. Please try again.");
  }

  // Library first: the browser's three copies of one photo.
  if (form.get("print") instanceof File) return keep(session.emailId, form);

  const page = form.get("page");
  const templateId = form.get("template");
  const layout = form.get("layout");
  const recipesJson = form.get("recipes");
  if (!(page instanceof File) || page.size === 0) return fail(400, "No page was sent.");

  const template = typeof templateId === "string" ? getTemplate(templateId) : undefined;
  if (!template) return fail(400, "Unknown document type.");
  if (typeof layout !== "string" || !KEEPSAKE_STYLES.some((style) => style.id === layout)) {
    return fail(400, "Unknown layout.");
  }

  if (page.size > MAX_PAGE_BYTES) {
    return fail(413, `That page is too large to save. The limit is ${MAX_PAGE_LABEL}.`);
  }
  const bytes = new Uint8Array(await page.arrayBuffer());
  const type = sniffPageType(bytes);
  if (!type) return fail(415, `That file isn't a supported image. Use ${PAGE_TYPES_LABEL}.`);

  if (typeof recipesJson !== "string" || Buffer.byteLength(recipesJson) > MAX_PAGE_RECIPES_BYTES) {
    return fail(413, "There is too much text on this page to save.");
  }
  let sent: unknown;
  try {
    sent = JSON.parse(recipesJson);
  } catch {
    sent = null;
  }
  const read = readSentRecipes(template.fields, sent);
  if (!read.ok) {
    if (read.reason === "too-many") {
      return fail(413, `A page can hold at most ${MAX_RECIPES_PER_PAGE} ${template.multiple?.many ?? "documents"}.`);
    }
    if (read.reason === "too-large") return fail(413, "There is too much text on this page to save.");
    return fail(400, "Nothing to save was sent.");
  }

  // The hash is always worked out here, from the uploaded bytes.
  const hash = createHash("sha256").update(bytes).digest("hex");
  if (form.get("copy") !== "1") {
    const copy = await findSavedCopy(session.emailId, hash);
    if (copy) return duplicateAnswer(copy);
  }

  const result = await savePage({
    ownerId: session.emailId,
    bytes,
    type,
    filename: page.name ? page.name.slice(0, MAX_FILENAME_LENGTH) : null,
    hash,
    template: template.id,
    layout,
    recipes: read.recipes, // a new page's recipes get new ids: any id sent is ignored
  });

  if (!result.ok) {
    if (result.reason === "plan") return fail(403, "Saving isn't available on your plan yet.");
    if (result.reason === "account") {
      return fail(403, `Your Heirloom is full: it holds ${result.limit} saved pages. Delete one in "My recipes" to save another.`);
    }
    if (result.reason === "global") return fail(503, "Saving is paused for now. You can still print this page.");
    return fail(503, "Saving isn't working right now. Please try again later.");
  }

  return Response.json(
    { pageId: result.pageId, version: result.version, recipeIds: result.recipeIds },
    { status: 201 },
  );
}
