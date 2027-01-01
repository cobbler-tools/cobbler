// Read one kept page, asked for by a signed-in person: "Try reading again", and the pick-up
// of pages still waiting from an earlier visit.
// The read itself (claim, free-use cap, model call, save, refunds) is lib/read-page.ts,
// shared with every other caller. This route only:
// 1. Refuses early if the server has no model key or the visitor is not signed in.
// 2. Calls the read with the session's email id and the visitor's network.
// 3. Puts gentle words on how it ended. Every answer says where the page now stands.
import { visitorId } from "../../../../../../lib/free-pages";
import { isUuid } from "../../../../../../lib/library";
import { readKeptPage } from "../../../../../../lib/read-page";
import { getSession } from "../../../../../../lib/session";
import { transcriptionConfigured } from "../../../../../../lib/transcribe";

export const runtime = "nodejs";
// One model call is cut off at 90 seconds (lib/transcribe.ts), which is the real limit.
// This only keeps hosts that honour maxDuration from cutting in first; Cloudflare ignores it.
export const maxDuration = 100;

function answer(httpStatus: number, status: string, message: string): Response {
  return Response.json({ status, error: message }, { status: httpStatus });
}

const NOT_FOUND = "That page wasn't found.";
const LATER = "This page is safely kept. It will be read the next time you visit.";
const NEEDS_LOOK = "We couldn't read this page. It is safely kept, and you can try again.";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!transcriptionConfigured()) return answer(503, "waiting", LATER);

  const session = await getSession();
  if (!session) return answer(401, "waiting", "Sign in with your email to have your pages read.");

  const { id } = await params;
  if (!isUuid(id)) return answer(404, "gone", NOT_FOUND);

  const outcome = await readKeptPage(session.emailId, id, visitorId(request), "person");
  switch (outcome.status) {
    case "ready":
      return Response.json({ status: "ready", recipeIds: outcome.recipeIds, freePagesLeft: outcome.freePagesLeft });
    case "set_aside":
      return Response.json({ status: "set_aside", looksLike: outcome.looksLike });
    case "needs_look":
      return answer(502, "needs_look", NEEDS_LOOK);
    case "waiting":
      if (outcome.why !== "cap") return answer(503, "waiting", LATER);
      return answer(
        429,
        "waiting",
        "That's all the reading for today. The rest are safely kept, and they'll be read the next time you visit.",
      );
    case "reading":
    case "done":
      return answer(409, "busy", "This page is already being looked after.");
    case "gone":
      return answer(404, "gone", NOT_FOUND);
  }
}
