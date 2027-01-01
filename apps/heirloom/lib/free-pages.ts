// The free-use cap, server-side only.
// A page is reserved (counted) just before the model call and refunded if the
// transcription fails, so only successful pages end up counted, and a burst of
// simultaneous requests cannot slip past the limit.
// A page that was read and set aside (it is of another kind) is given back to the
// person but stays in the day's global total, under SET_ASIDE_KEY, and in the network's
// count: the model call was paid for, and setting pages aside must never be a way past
// the global ceiling, nor a way for one account to use it all up.
// Each page counts in `free_pages` against the verified email ("email:<id>") and,
// on the free plan, also against the network address ("ip:<hash>", the backstop).
// The email's plan decides its daily limit. It is read from the database inside the
// reservation itself, so nothing the browser sends can change it.
import { createHash } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { getDb } from "./db";
import {
  FREE_PAGES_GLOBAL_PER_DAY,
  FREE_PAGES_PER_IP_PER_DAY,
  isPlan,
  PAGES_PER_DAY_BY_PLAN,
  PLANS_WITH_NETWORK_BACKSTOP,
  type Plan,
} from "./limits";

export type Reservation =
  | { ok: true; plan: Plan; left: number | null } // left: pages left today; null = no per-person limit
  | { ok: false; reason: "visitor"; limit: number } // the plan's daily limit is used up
  | { ok: false; reason: "network" | "global" | "unavailable" };

// Thrown inside the transaction to undo the email's reservation when the network says no.
class NetworkLimitReached extends Error {}

// The first four groups (/64 network) of an IPv6 address: one home or device
// usually owns the whole /64 and can rotate freely within it.
function ipv6Network(address: string): string {
  const [head, tail = ""] = address.split("::");
  const headGroups = head ? head.split(":") : [];
  const tailGroups = tail ? tail.split(":") : [];
  const missing = Math.max(0, 8 - headGroups.length - tailGroups.length);
  const groups = address.includes("::")
    ? [...headGroups, ...Array<string>(missing).fill("0"), ...tailGroups]
    : headGroups;
  return groups.slice(0, 4).map((group) => group.replace(/^0+(?=.)/, "").toLowerCase()).join(":");
}

// The network address a request came from, hashed. A weak identity (shared
// addresses, VPNs, spoofable headers when not behind a trusted proxy), so it is
// only a backstop behind the verified email.
// On Cloudflare, CF-Connecting-IP is set by Cloudflare itself and cannot be forged
// by the visitor, unlike x-forwarded-for, so it comes first. The others are for local use.
export function visitorId(request: Request): string {
  const cloudflare = request.headers.get("cf-connecting-ip")?.trim();
  const forwarded = request.headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  let address = cloudflare || forwarded || request.headers.get("x-real-ip")?.trim() || "";

  if (address.toLowerCase().startsWith("::ffff:")) address = address.slice(7); // IPv4 written as IPv6

  let key = "unknown"; // everyone we cannot identify shares one allowance
  if (isIPv4(address)) key = address;
  else if (isIPv6(address)) key = ipv6Network(address);

  return createHash("sha256").update(key).digest("hex");
}

// Count one page for this email (and, on the free plan, this network) today, if every limit allows it.
export async function reservePage(emailId: number, ipHash: string): Promise<Reservation> {
  const sql = getDb();
  if (!sql) {
    console.error("free-pages: DATABASE_URL is not set");
    return { ok: false, reason: "unavailable" };
  }
  const emailKey = `email:${emailId}`;
  const ipKey = `ip:${ipHash}`;

  try {
    // One transaction: either both rows are counted or neither is.
    return await sql.begin(async (tx): Promise<Reservation> => {
      // The email's plan. Anything unexpected (no row, an unknown value) counts as free.
      const [account] = await tx<{ plan: string }[]>`select plan from emails where id = ${emailId}`;
      const plan: Plan = isPlan(account?.plan) ? account.plan : "free";
      const limit = PAGES_PER_DAY_BY_PLAN[plan]; // null: no per-person limit

      // The email's page, if the day's global budget (email rows only, every plan) has room
      // and the plan's own limit is not used up.
      const byEmail = await tx<{ pages: number }[]>`
        with today as (select (now() at time zone 'utc')::date as day),
             total as (
               select coalesce(sum(pages), 0) as used from free_pages, today
               where free_pages.day = today.day and free_pages.visitor like 'email:%'
             )
        insert into free_pages (day, visitor, pages)
        select today.day, ${emailKey}, 1 from today, total where total.used < ${FREE_PAGES_GLOBAL_PER_DAY}
        on conflict (day, visitor) do update set pages = free_pages.pages + 1
          where ${limit}::int is null or free_pages.pages < ${limit}::int
        returning pages
      `;
      if (byEmail.length === 0) {
        // Nothing was counted: find out which limit said no.
        const [{ used }] = await tx<{ used: number }[]>`
          select coalesce(sum(pages), 0)::int as used from free_pages
          where day = (now() at time zone 'utc')::date and visitor like 'email:%'
        `;
        if (used >= FREE_PAGES_GLOBAL_PER_DAY || limit === null) return { ok: false, reason: "global" };
        return { ok: false, reason: "visitor", limit };
      }

      // The network backstop is for the free plan only.
      if (!PLANS_WITH_NETWORK_BACKSTOP.includes(plan)) {
        return { ok: true, plan, left: limit === null ? null : Math.max(0, limit - byEmail[0].pages) };
      }

      const byNetwork = await tx`
        insert into free_pages (day, visitor, pages)
        values ((now() at time zone 'utc')::date, ${ipKey}, 1)
        on conflict (day, visitor) do update set pages = free_pages.pages + 1
          where free_pages.pages < ${FREE_PAGES_PER_IP_PER_DAY}
        returning pages
      `;
      if (byNetwork.length === 0) throw new NetworkLimitReached();

      return { ok: true, plan, left: limit === null ? null : Math.max(0, limit - byEmail[0].pages) };
    });
  } catch (error) {
    if (error instanceof NetworkLimitReached) return { ok: false, reason: "network" };
    console.error("free-pages: could not reach the database to reserve a page");
    return { ok: false, reason: "unavailable" };
  }
}

// Counted in the day's global total (which sums every "email:" row) but nobody's own
// allowance: an email's own key is "email:<number>", so this can never be one.
const SET_ASIDE_KEY = "email:set-aside";

// Give a reserved page back to the person after a read that set the page aside, while
// keeping it in the day's global total. One transaction, so the total never dips: the
// page moves from the person's row to the set-aside row. If this fails the page stays
// counted against the person, which errs on the side of the cap.
export async function returnPageToPerson(emailId: number): Promise<void> {
  try {
    const sql = getDb();
    if (!sql) return;
    await sql.begin(async (tx) => {
      const moved = await tx`
        update free_pages set pages = pages - 1
        where day = (now() at time zone 'utc')::date and visitor = ${`email:${emailId}`} and pages > 0
        returning pages
      `;
      if (moved.length === 0) return; // nothing was counted for them, so there is nothing to move
      await tx`
        insert into free_pages (day, visitor, pages)
        values ((now() at time zone 'utc')::date, ${SET_ASIDE_KEY}, 1)
        on conflict (day, visitor) do update set pages = free_pages.pages + 1
      `;
      // The network's count is kept (where the plan has that backstop): it is what stops
      // one account from spending the whole day's reading on pages that get set aside.
    });
  } catch {
    console.error("free-pages: could not return a set-aside page; it stays counted");
  }
}

// Whether this email could still have a page read today: room in the day's global budget
// and in its plan's own limit. Read-only: it counts nothing and reserves nothing, so it is
// only good for choosing words to show. The reservation itself (reservePage) decides.
// It does not look at the network backstop, which needs the visitor's address.
// Null when it cannot be known (no database): the caller then says nothing.
export async function readingLeftToday(emailId: number): Promise<boolean | null> {
  const sql = getDb();
  if (!sql) return null;
  try {
    const [row] = await sql<{ plan: string | null; mine: number; everyone: number }[]>`
      select
        (select plan from emails where id = ${emailId}) as plan,
        coalesce((select pages from free_pages
                  where day = (now() at time zone 'utc')::date and visitor = ${`email:${emailId}`}), 0)::int as mine,
        coalesce((select sum(pages) from free_pages
                  where day = (now() at time zone 'utc')::date and visitor like 'email:%'), 0)::int as everyone
    `;
    const plan: Plan = isPlan(row.plan) ? row.plan : "free";
    const limit = PAGES_PER_DAY_BY_PLAN[plan];
    return row.everyone < FREE_PAGES_GLOBAL_PER_DAY && (limit === null || row.mine < limit);
  } catch {
    console.error("free-pages: could not look up today's reading");
    return null;
  }
}

// Give back a reserved page after a failed transcription. `plan` is the one the
// reservation returned: the network's count is given back only if it was counted.
// If this fails the page stays counted, which errs on the side of the cap.
export async function refundPage(emailId: number, ipHash: string, plan: Plan): Promise<void> {
  try {
    const sql = getDb();
    if (!sql) return;
    // Without the backstop there is no network row for this page; naming the email twice changes nothing.
    const networkKey = PLANS_WITH_NETWORK_BACKSTOP.includes(plan) ? `ip:${ipHash}` : `email:${emailId}`;
    await sql`
      update free_pages set pages = pages - 1
      where day = (now() at time zone 'utc')::date
        and visitor in (${`email:${emailId}`}, ${networkKey})
        and pages > 0
    `;
  } catch {
    console.error("free-pages: could not refund a page; it stays counted");
  }
}
