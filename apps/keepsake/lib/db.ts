// The one Postgres connection pool, server-side only. Never import this from client code.
import postgres from "postgres";

type Sql = ReturnType<typeof postgres>;

// Kept on globalThis so dev reloads reuse the pool instead of opening a new one each time.
const holder = globalThis as typeof globalThis & { keepsakeSql?: Sql };

// Returns null when DATABASE_URL is not set, so callers can refuse instead of crashing.
export function getDb(): Sql | null {
  const url = process.env.DATABASE_URL;
  if (!url) return null;
  holder.keepsakeSql ??= postgres(url, { max: 5, connect_timeout: 5, idle_timeout: 30 });
  return holder.keepsakeSql;
}
