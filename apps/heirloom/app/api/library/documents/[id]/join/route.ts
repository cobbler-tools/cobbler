// Join two parts into one document: this one (the part that carries on) onto another (the
// part it follows). Only ever on the visitor's say-so; nothing is joined by itself.
// 1. Signed-in visitors only. The owner is the session's email id, never a value from the request.
// 2. The body is { onto }: the id of the part this one follows. An id that is not a uuid,
//    or a part that is not this owner's: 404, the same answer as for one that does not
//    exist, so ids cannot be probed. Nothing is changed.
// 3. Join them (lib/library.ts): both rows locked, same owner, same kind of document.
//    No row is deleted or rebuilt; only the link is set.
// 4. Two parts that cannot be joined (not the same kind, on one page, already joined, or
//    the place is taken): 409, in gentle words. Nothing is changed.
// No model call, so nothing here counts against the free-use cap.
import { joinDocuments, isUuid } from "../../../../../../lib/library";
import { fail, readJsonObject } from "../../../../../../lib/respond";
import { getSession } from "../../../../../../lib/session";

export const runtime = "nodejs";

const NOT_FOUND = "That wasn't found.";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to join pages.");

  const { id } = await params;
  const body = await readJsonObject(request);
  const onto = body?.onto;
  if (!isUuid(id) || !isUuid(onto)) return fail(404, NOT_FOUND);

  const result = await joinDocuments(session.emailId, id, onto);
  if (!result.ok) {
    if (result.reason === "not-found") return fail(404, NOT_FOUND);
    if (result.reason === "unavailable") {
      return fail(503, "Joining isn't working right now. Please try again in a little while.");
    }
    if (result.reason === "already-joined") {
      return fail(409, "This one is already joined to another page. Separate it first to join it somewhere else.");
    }
    if (result.reason === "taken") return fail(409, "That page already has a page joined after it.");
    return fail(409, "These two can't be joined.");
  }
  return Response.json({ joined: true, firstId: result.firstId, parts: result.parts });
}
