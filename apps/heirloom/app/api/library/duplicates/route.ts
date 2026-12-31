// "Do I already have this one?" Asked before a photo is uploaded.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. The body is { hash }: the sha-256 of the visitor's own file, hex, worked out in their
//    browser. Anything else counts as "no".
// 3. Look for a page of THIS owner with that hash (lib/library.ts). One account never learns
//    what another has kept.
// 4. Answer { duplicate: null } or { duplicate: { pageId, recipeId, savedAt } }.
//    `recipeId` is null while that page has not been read yet.
import { findSavedCopy } from "../../../../lib/library";
import { fail, readJsonObject } from "../../../../lib/respond";
import { getSession } from "../../../../lib/session";

export const runtime = "nodejs";

const SHA256_HEX = /^[0-9a-f]{64}$/;

export async function POST(request: Request) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to add photos.");

  const body = await readJsonObject(request);
  const hash = body?.hash;
  if (typeof hash !== "string" || !SHA256_HEX.test(hash)) return Response.json({ duplicate: null });

  const copy = await findSavedCopy(session.emailId, hash);
  return Response.json({
    duplicate: copy ? { pageId: copy.pageId, recipeId: copy.recipeId, savedAt: copy.savedAt.toISOString() } : null,
  });
}
