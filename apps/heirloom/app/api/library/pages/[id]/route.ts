// Remove one kept page that has no recipes yet (one that is waiting, needs a look or was set aside).
// A page with recipes goes when its last recipe is deleted (api/library/recipes/[id]).
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. An id that is not a uuid, or a page that is not this owner's: 404, the same answer as
//    for one that does not exist, so ids cannot be probed. Nothing is changed.
// 3. Delete it (lib/library.ts): the database first, then its three files in storage.
import { deletePage, isUuid } from "../../../../../lib/library";
import { fail } from "../../../../../lib/respond";
import { getSession } from "../../../../../lib/session";

export const runtime = "nodejs";

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to remove a page.");

  const { id } = await params;
  if (!isUuid(id)) return fail(404, "That wasn't found.");

  const result = await deletePage(session.emailId, id);
  if (!result.ok) {
    if (result.reason === "not-found") return fail(404, "That wasn't found.");
    if (result.reason === "has-recipes") {
      return fail(409, "This page has been read. Remove its recipes to remove the page.");
    }
    return fail(503, "That didn't work just now. Please try again in a little while.");
  }
  return Response.json({ removed: true });
}
