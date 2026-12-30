// The free-use cap, server-side only.
// A page is reserved (counted) just before the model call and refunded if the
// transcription fails, so only successful pages end up counted, and a burst of
// simultaneous requests cannot slip past the limit.
// Each page counts twice in `free_pages`: against the verified email
// ("email:<id>") and against the network address ("ip:<hash>", the backstop).
import { createHash } from "node:crypto";
import { isIPv4, isIPv6 } from "node:net";
import { getDb } from "./db";
import { FREE_PAGES_GLOBAL_PER_DAY, FREE_PAGES_PER_IP_PER_DAY, FREE_PAGES_PER_VISITOR_PER_DAY } from "./limits";

export type Reservation =
  | { ok: true; left: number }
  | { ok: false; reason: "visitor" | "network" | "global" | "unavailable" };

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

// Count one page for this email and this network today, if every limit allows it.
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
      // The email's page, if the day's global budget (email rows only) has room.
      const byEmail = await tx<{ pages: number }[]>`
        with today as (select (now() at time zone 'utc')::date as day),
             total as (
               select coalesce(sum(pages), 0) as used from free_pages, today
               where free_pages.day = today.day and free_pages.visitor like 'email:%'
             )
        insert into free_pages (day, visitor, pages)
        select today.day, ${emailKey}, 1 from today, total where total.used < ${FREE_PAGES_GLOBAL_PER_DAY}
        on conflict (day, visitor) do update set pages = free_pages.pages + 1
          where free_pages.pages < ${FREE_PAGES_PER_VISITOR_PER_DAY}
        returning pages
      `;
      if (byEmail.length === 0) {
        // Nothing was counted: find out which limit said no.
        const [{ used }] = await tx<{ used: number }[]>`
          select coalesce(sum(pages), 0)::int as used from free_pages
          where day = (now() at time zone 'utc')::date and visitor like 'email:%'
        `;
        return { ok: false, reason: used >= FREE_PAGES_GLOBAL_PER_DAY ? "global" : "visitor" };
      }

      const byNetwork = await tx`
        insert into free_pages (day, visitor, pages)
        values ((now() at time zone 'utc')::date, ${ipKey}, 1)
        on conflict (day, visitor) do update set pages = free_pages.pages + 1
          where free_pages.pages < ${FREE_PAGES_PER_IP_PER_DAY}
        returning pages
      `;
      if (byNetwork.length === 0) throw new NetworkLimitReached();

      return { ok: true, left: Math.max(0, FREE_PAGES_PER_VISITOR_PER_DAY - byEmail[0].pages) };
    });
  } catch (error) {
    if (error instanceof NetworkLimitReached) return { ok: false, reason: "network" };
    console.error("free-pages: could not reach the database to reserve a page");
    return { ok: false, reason: "unavailable" };
  }
}

// Give back a reserved page after a failed transcription.
// If this fails the page stays counted, which errs on the side of the cap.
export async function refundPage(emailId: number, ipHash: string): Promise<void> {
  try {
    const sql = getDb();
    if (!sql) return;
    await sql`
      update free_pages set pages = pages - 1
      where day = (now() at time zone 'utc')::date
        and visitor in (${`email:${emailId}`}, ${`ip:${ipHash}`})
        and pages > 0
    `;
  } catch {
    console.error("free-pages: could not refund a page; it stays counted");
  }
}
