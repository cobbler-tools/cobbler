// Sending a kept page to be read in the background. Server-side only.
// On Cloudflare the Worker has a queue binding (READING_QUEUE, see the Worker config); the
// consumer in custom-worker.ts reads each page. Plan: docs/plans/background-reading.md.
// Anywhere else (next dev, next start), or if the send does not work, the answer is false
// and the caller tells the browser to ask for the read itself, as before.
// Sending costs nothing and reserves nothing: the free-use cap is applied when the page
// is read (lib/read-page.ts), not here.
import { getCloudflareContext } from "@opennextjs/cloudflare";
import type { ReadMessage } from "./internal-call";

type Queue = { send(body: unknown): Promise<unknown> };

function isQueue(value: unknown): value is Queue {
  return typeof value === "object" && value !== null && typeof (value as Queue).send === "function";
}

// `message.ownerId` must be the session's email id and `ipHash` that request's network.
export async function enqueueRead(message: ReadMessage): Promise<boolean> {
  let queue: unknown;
  try {
    queue = (getCloudflareContext().env as { READING_QUEUE?: unknown }).READING_QUEUE;
  } catch {
    return false; // not on Cloudflare
  }
  if (!isQueue(queue)) return false;
  try {
    await queue.send(message);
    return true;
  } catch {
    console.error("reading-queue: a page could not be sent to the queue; the browser will ask for the read");
    return false;
  }
}
