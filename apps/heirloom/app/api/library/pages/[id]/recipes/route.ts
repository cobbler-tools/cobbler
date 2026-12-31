// Auto-save: replace a saved page's recipes (or other documents) with the ones sent.
// Template-agnostic. Everything the browser sends is untrusted.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. An id that is not a uuid, or a page that is not this owner's: 404, the same answer as
//    for a page that does not exist, so ids cannot be probed.
// 3. Refuse oversized bodies, then read the JSON: the page version the edits are based on,
//    the layout, and every recipe of the page. An empty list is never accepted.
// 4. Rebuild every recipe against the page's template (read from the database, not the request).
// 5. One transaction (lib/library.ts): if the page is no longer at the version sent, answer
//    409 and change nothing. Otherwise update, insert and delete recipes to match.
// 6. Return the new version and the recipes' ids, in the order sent.
import { KEEPSAKE_STYLES } from "../../../../../../lib/keepsake-styles";
import { isUuid, pageTemplate, readSentRecipes, updatePageRecipes } from "../../../../../../lib/library";
import { MAX_PAGE_RECIPES_BYTES, MAX_RECIPES_PER_PAGE } from "../../../../../../lib/limits";
import { fail } from "../../../../../../lib/respond";
import { getSession } from "../../../../../../lib/session";
import { getTemplate } from "../../../../../../lib/templates";

export const runtime = "nodejs";

const UNAVAILABLE = "Saving isn't working right now. Please try again later.";
const TOO_MUCH = "There is too much text on this page to save.";

function notFound(): Response {
  return fail(404, "That page wasn't found.");
}

export async function PUT(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to save.");

  const { id: pageId } = await params;
  if (!isUuid(pageId)) return notFound();

  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_PAGE_RECIPES_BYTES + 64 * 1024) return fail(413, TOO_MUCH);

  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (Buffer.byteLength(text) > MAX_PAGE_RECIPES_BYTES + 64 * 1024) return fail(413, TOO_MUCH);
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not an object");
    body = parsed as Record<string, unknown>;
  } catch {
    return fail(400, "The changes couldn't be read. Please try again.");
  }

  const { version, layout } = body;
  if (typeof version !== "number" || !Number.isInteger(version) || version < 1) {
    return fail(400, "The changes couldn't be read. Please try again.");
  }
  if (typeof layout !== "string" || !KEEPSAKE_STYLES.some((style) => style.id === layout)) {
    return fail(400, "Unknown layout.");
  }

  // The page's template, which also answers whether the page is this owner's.
  const templateId = await pageTemplate(session.emailId, pageId);
  if (templateId === undefined) return fail(503, UNAVAILABLE);
  const template = templateId === null ? undefined : getTemplate(templateId);
  if (!template) return notFound();

  const read = readSentRecipes(template.fields, body.recipes);
  if (!read.ok) {
    if (read.reason === "too-many") {
      return fail(413, `A page can hold at most ${MAX_RECIPES_PER_PAGE} ${template.multiple?.many ?? "documents"}.`);
    }
    if (read.reason === "too-large") return fail(413, TOO_MUCH);
    return fail(400, "The changes couldn't be read. Please try again.");
  }

  const result = await updatePageRecipes({
    ownerId: session.emailId,
    pageId,
    version,
    template: template.id,
    layout,
    recipes: read.recipes,
  });

  if (!result.ok) {
    if (result.reason === "not-found") return notFound();
    if (result.reason === "conflict") return fail(409, "This page changed somewhere else.");
    return fail(503, UNAVAILABLE);
  }
  return Response.json({ version: result.version, recipeIds: result.recipeIds });
}
