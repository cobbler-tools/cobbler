// Remember that this is not the rest of something else ("Keep separate", "None of these"),
// so the question is not asked again.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. An id that is not a uuid, or one that is not this owner's: 404, the same answer as for
//    one that does not exist, so ids cannot be probed. Nothing is changed.
// 3. Set one key in its `source` (lib/library.ts). Its text is not touched.
import { markStandalone, isUuid } from "../../../../../../lib/library";
import { fail } from "../../../../../../lib/respond";
import { getSession } from "../../../../../../lib/session";

export const runtime = "nodejs";

export async function POST(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to keep this one separate.");

  const { id } = await params;
  if (!isUuid(id)) return fail(404, "That wasn't found.");

  const result = await markStandalone(session.emailId, id);
  if (!result.ok) {
    if (result.reason === "not-found") return fail(404, "That wasn't found.");
    return fail(503, "That didn't work just now. Please try again in a little while.");
  }
  return Response.json({ standalone: true });
}
