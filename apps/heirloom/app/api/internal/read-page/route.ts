// Read one kept page for the queue consumer (custom-worker.ts). Not for browsers.
// Plan: docs/plans/background-reading.md.
// 1. Only the Worker's own call gets in: the header must carry a token that is live in this
//    isolate (lib/internal-call.ts). Anything else is answered 404, as if the route did not
//    exist. Under `next dev` and `next start` that is every request.
// 2. The message was made by the server at upload, but its shape is checked again anyway.
// 3. The read itself, with the free-use cap and refunds, is lib/read-page.ts, as "queue":
//    it never re-reads a page that needs a look.
// 4. The answer is how the read ended, as JSON with status 200. The consumer decides from
//    it whether the message is done or comes back later (afterRead).
import { asReadMessage, isInternalCall } from "../../../../lib/internal-call";
import { readKeptPage } from "../../../../lib/read-page";

export const runtime = "nodejs";
export const maxDuration = 100; // see the read route: the real limit is the model call's 90 s

function notFound(): Response {
  return new Response("Not found", { status: 404 });
}

// Any other way of asking looks the same as a route that is not there.
export function GET() {
  return notFound();
}

export async function POST(request: Request) {
  if (!isInternalCall(request)) return notFound();

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return notFound();
  }
  const message = asReadMessage(body);
  if (!message) return notFound();

  const outcome = await readKeptPage(message.ownerId, message.pageId, message.ipHash, "queue");
  // Only where the page stands: no document ids or counts are needed by the consumer.
  return Response.json({ status: outcome.status, why: outcome.status === "waiting" ? outcome.why : undefined });
}
