// Delete one saved recipe (or other document) from the visitor's library.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. An id that is not a uuid, or a recipe that is not this owner's: 404, the same answer
//    as for one that does not exist, so ids cannot be probed. Nothing is changed.
// 3. Delete it (lib/library.ts). If it was the last one from its page, the page and its
//    original image go too: the database first, then storage.
// 4. Say whether the page went with it.
import { deleteRecipe, isUuid } from "../../../../../lib/library";
import { fail } from "../../../../../lib/respond";
import { getSession } from "../../../../../lib/session";

export const runtime = "nodejs";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to delete.");

  const { id } = await params;
  if (!isUuid(id)) return fail(404, "That wasn't found.");

  const result = await deleteRecipe(session.emailId, id);
  if (!result.ok) {
    if (result.reason === "not-found") return fail(404, "That wasn't found.");
    return fail(503, "Deleting isn't working right now. Please try again later.");
  }
  return Response.json({ pageDeleted: result.pageDeleted });
}
