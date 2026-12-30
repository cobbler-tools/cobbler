// The Postgres connection, server-side only. Never import this from client code.
// 1. On Cloudflare: connect through the Hyperdrive binding, one client per request.
//    A Worker cannot reuse a connection across requests, and Hyperdrive does the pooling.
// 2. Anywhere else (local dev): one shared pool from DATABASE_URL.
// 3. Neither available: return null, so callers refuse instead of crashing (fail closed).
import { getCloudflareContext } from "@opennextjs/cloudflare";
import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

// Kept on globalThis so dev reloads reuse the pool instead of opening a new one each time.
const holder = globalThis as typeof globalThis & { heirloomSql?: Sql };

// One client per Cloudflare request, keyed by that request's context object,
// so several queries in one request share it and it is dropped with the request.
const perRequest = new WeakMap<object, Sql>();

// The current Cloudflare request, if we are running on Cloudflare.
function cloudflareRequest(): { key: object; connectionString: string } | null {
  try {
    const { env, ctx } = getCloudflareContext();
    const hyperdrive = (env as { HYPERDRIVE?: { connectionString?: unknown } }).HYPERDRIVE;
    const connectionString = hyperdrive?.connectionString;
    if (typeof connectionString !== "string" || !connectionString || typeof ctx !== "object" || ctx === null) {
      return null;
    }
    return { key: ctx, connectionString };
  } catch {
    return null; // not on Cloudflare (e.g. `next dev`)
  }
}

export function getDb(): Sql | null {
  const cloudflare = cloudflareRequest();
  if (cloudflare) {
    let sql = perRequest.get(cloudflare.key);
    if (!sql) {
      // Workers limit simultaneous outgoing connections, so keep the pool small.
      sql = postgres(cloudflare.connectionString, { max: 5, connect_timeout: 5 });
      perRequest.set(cloudflare.key, sql);
    }
    return sql;
  }

  const url = process.env.DATABASE_URL;
  if (!url) return null;
  holder.heirloomSql ??= postgres(url, { max: 5, connect_timeout: 5, idle_timeout: 30 });
  return holder.heirloomSql;
}
