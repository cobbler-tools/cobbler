// "Save to my Heirloom": store one page image and the recipes (or other documents) found on it.
// Template-agnostic: the template supplies the field specs the recipes are rebuilt against.
// Everything the browser sends is untrusted.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. Refuse oversized bodies before buffering them.
// 3. Read the form: the page image, the template id, the layout, and the recipes as JSON.
// 4. Check the image's size and real type (by its first bytes), as the transcribe route does.
// 5. Rebuild every recipe against the template's fields, keeping only known fields in known
//    shapes, and cap its size. The title is worked out here, not taken from the browser.
// 6. Save (lib/library.ts): limits, image and rows. Saving makes no model call and never
//    uses a free page.
// 7. Return the new page's id and version and the recipes' ids, in the order sent.
import { createHash } from "node:crypto";
import { KEEPSAKE_STYLES } from "../../../../lib/keepsake-styles";
import { savePage, type NewRecipe } from "../../../../lib/library";
import { MAX_PAGE_RECIPES_BYTES, MAX_RECIPE_FIELDS_BYTES, MAX_RECIPES_PER_PAGE } from "../../../../lib/limits";
import { MAX_PAGE_BYTES, MAX_PAGE_LABEL, PAGE_TYPES_LABEL, sniffPageType } from "../../../../lib/pages";
import { fail } from "../../../../lib/respond";
import { documentTitle, fromSavedFields, savedLanguage } from "../../../../lib/review";
import { getSession } from "../../../../lib/session";
import { getTemplate } from "../../../../lib/templates";

export const runtime = "nodejs";

const MAX_TITLE_LENGTH = 300;
const MAX_FILENAME_LENGTH = 255;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to save.");

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_PAGE_BYTES + MAX_PAGE_RECIPES_BYTES + 64 * 1024) {
    return fail(413, `That page is too large to save. The limit is ${MAX_PAGE_LABEL}.`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "The page couldn't be read. Please try again.");
  }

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
  if (!Array.isArray(sent) || sent.length === 0) return fail(400, "Nothing to save was sent.");
  if (sent.length > MAX_RECIPES_PER_PAGE) {
    return fail(413, `A page can hold at most ${MAX_RECIPES_PER_PAGE} ${template.multiple?.many ?? "documents"}.`);
  }

  const recipes: NewRecipe[] = [];
  for (const item of sent) {
    const raw: Record<string, unknown> = typeof item === "object" && item !== null ? item : {};
    const fields = fromSavedFields(template.fields, raw.fields);
    if (Buffer.byteLength(JSON.stringify(fields)) > MAX_RECIPE_FIELDS_BYTES) {
      return fail(413, "There is too much text on this page to save.");
    }
    recipes.push({
      title: documentTitle(template.fields, fields.values).slice(0, MAX_TITLE_LENGTH),
      language: savedLanguage(raw.language),
      fields,
    });
  }

  const result = await savePage({
    ownerId: session.emailId,
    bytes,
    type,
    filename: page.name ? page.name.slice(0, MAX_FILENAME_LENGTH) : null,
    hash: createHash("sha256").update(bytes).digest("hex"),
    template: template.id,
    layout,
    recipes,
  });

  if (!result.ok) {
    if (result.reason === "plan") return fail(403, "Saving isn't available on your plan yet.");
    if (result.reason === "account") {
      return fail(403, `Your Heirloom is full: it holds ${result.limit} saved pages. You can still print this page.`);
    }
    if (result.reason === "global") return fail(503, "Saving is paused for now. You can still print this page.");
    return fail(503, "Saving isn't working right now. Please try again later.");
  }

  return Response.json(
    { pageId: result.pageId, version: result.version, recipeIds: result.recipeIds },
    { status: 201 },
  );
}
