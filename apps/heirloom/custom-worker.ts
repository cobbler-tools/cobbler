// The Worker's entry on Cloudflare (`main` in the Worker config). The site itself is
// OpenNext's generated worker; this file wraps it to add the queue consumer that reads
// kept pages in the background. Plan: docs/plans/background-reading.md.
// 1. fetch: outside requests go to OpenNext as before, except that anything under
//    /api/internal is answered 404 here, before the app sees it.
// 2. queue: for each message (one page), call the app's internal read route through
//    OpenNext's own handler, so the read runs like any request (database, storage, keys).
//    The call carries a token that is only live inside this isolate (lib/internal-call.ts).
// 3. The answer decides the message: done (ack) or deliver again later (retry). Only a
//    recognised outcome is acked; a refusal, a crash or anything unexpected is retried.
// Not used by `next dev` or `next start`: there is no queue there.
// The types below are the few this file needs, written by hand to avoid a types package.

// @ts-ignore `.open-next/worker.js` is generated at build time
import openNext from "./.open-next/worker.js";
import {
  afterRead,
  asReadMessage,
  INTERNAL_READ_PATH,
  INTERNAL_TOKEN_HEADER,
  isInternalPath,
  startInternalCall,
} from "./lib/internal-call";

type Env = { APP_URL?: string } & Record<string, unknown>;
type Context = { waitUntil(promise: Promise<unknown>): void };
type QueueMessage = { body: unknown; attempts: number; ack(): void; retry(options?: { delaySeconds?: number }): void };
type Batch = { messages: readonly QueueMessage[] };
type Site = { fetch(request: Request, env: Env, ctx: Context): Promise<Response> };

const site = openNext as Site;

// Read one page. Returns what to do with its message: "ack", or seconds until a retry.
async function readOne(body: unknown, env: Env, ctx: Context): Promise<"ack" | number> {
  const message = asReadMessage(body);
  if (!message) {
    // It can never be read, however often it comes back.
    console.error("queue: a message was not in the expected shape; dropped");
    return "ack";
  }

  // The app's own address, so anything the app works out from the request's host is right.
  let url: URL;
  try {
    url = new URL(INTERNAL_READ_PATH, env.APP_URL);
  } catch {
    console.error("queue: APP_URL is not set; the page waits");
    return afterRead(null);
  }

  const call = startInternalCall();
  try {
    const response = await site.fetch(
      new Request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", [INTERNAL_TOKEN_HEADER]: call.token },
        body: JSON.stringify(message),
      }),
      env,
      ctx,
    );
    if (response.status !== 200) {
      console.error(`queue: the read answered ${response.status}; the page is tried again later`);
      return afterRead(null);
    }
    return afterRead(await response.json());
  } catch {
    console.error("queue: the read did not finish; the page is tried again later");
    return afterRead(null);
  } finally {
    call.end();
  }
}

export default {
  async fetch(request: Request, env: Env, ctx: Context): Promise<Response> {
    if (isInternalPath(new URL(request.url).pathname)) return new Response("Not found", { status: 404 });
    return site.fetch(request, env, ctx);
  },

  async queue(batch: Batch, env: Env, ctx: Context): Promise<void> {
    for (const message of batch.messages) {
      const next = await readOne(message.body, env, ctx);
      if (next === "ack") message.ack();
      else message.retry({ delaySeconds: next });
    }
  },
};

// OpenNext's own exports, passed through in case its caches are ever turned on.
// @ts-ignore `.open-next/worker.js` is generated at build time
export { BucketCachePurge, DOQueueHandler, DOShardedTagCache } from "./.open-next/worker.js";
