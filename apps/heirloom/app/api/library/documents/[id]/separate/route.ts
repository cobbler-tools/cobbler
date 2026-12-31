// Take one part out of the joined document it belongs to (Undo, "Separate them").
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. An id that is not a uuid, or a part that is not this owner's: 404, the same answer as
//    for one that does not exist, so ids cannot be probed. Nothing is changed.
// 3. Clear its link (lib/library.ts). No row is deleted or rebuilt: every part keeps its
//    text, with any edits made since. With two parts both are on their own again; with
//    more, the others stay joined, in order.
// 4. Say whether anything was separated (false if it was not joined to begin with).
import { separateDocument, isUuid } from "../../../../../../lib/library";
import { fail } from "../../../../../../lib/respond";
import { getSession } from "../../../../../../lib/session";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to separate pages.");

  const { id } = await params;
  if (!isUuid(id)) return fail(404, "That wasn't found.");

  const result = await separateDocument(session.emailId, id);
  if (!result.ok) {
    if (result.reason === "not-found") return fail(404, "That wasn't found.");
    return fail(503, "Separating isn't working right now. Please try again in a little while.");
  }
  return Response.json({ separated: result.separated });
}
