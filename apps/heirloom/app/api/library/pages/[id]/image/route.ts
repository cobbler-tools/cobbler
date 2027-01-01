// The original image of a saved page, for its owner only. This route is the only way an
// image leaves private storage. `?size=thumb` sends the page's thumbnail instead, and
// `?size=read` the smaller copy kept for reading (lib/pages.ts: the model copy), which is
// plenty for a phone screen. A page saved before those copies were made sends the original.
// The size only picks which of this owner's own copies is sent: every step below is the
// same for all three.
// 1. Not signed in, or an id that is not a uuid: 404.
// 2. Look the page up by id AND owner. No row: 404, the same answer as for a page that
//    does not exist, so ids cannot be probed.
// 3. If the browser already holds this image (its ETag matches), answer 304 without reading it.
// 4. Read the image from private storage and send it with the type recorded when it was
//    saved (checked then by its bytes), never cached by anything shared.
import { getDb } from "../../../../../../lib/db";
import { getOriginal } from "../../../../../../lib/originals";
import { ACCEPTED_PAGE_TYPES, type PageType } from "../../../../../../lib/pages";
import { fail } from "../../../../../../lib/respond";
import { getSession } from "../../../../../../lib/session";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

function notFound(): Response {
  return fail(404, "That page wasn't found.");
}

export async function GET(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await getSession();
  if (!session) return notFound();

  const { id } = await params;
  if (!UUID.test(id)) return notFound();

  const sql = getDb();
  if (!sql) return fail(503, "The library is unavailable right now. Please try again later.");

  type Row = {
    image_key: string;
    image_type: string;
    image_hash: string;
    thumb_key: string | null;
    model_key: string | null;
  };
  let page: Row | undefined;
  try {
    [page] = await sql<Row[]>`
      select image_key, image_type, image_hash, thumb_key, model_key
      from pages
      where id = ${id} and owner = ${session.emailId}
    `;
  } catch {
    console.error("library image: database error");
    return fail(503, "The library is unavailable right now. Please try again later.");
  }
  if (!page) return notFound();

  // A smaller copy is always a JPEG (the browser made it; the keep route checked its bytes).
  const size = new URL(request.url).searchParams.get("size");
  const copy =
    size === "thumb" && page.thumb_key !== null
      ? { key: page.thumb_key, tag: "-thumb" }
      : size === "read" && page.model_key !== null
        ? { key: page.model_key, tag: "-read" }
        : null;
  const type = copy
    ? "image/jpeg"
    : (ACCEPTED_PAGE_TYPES as readonly string[]).includes(page.image_type)
      ? (page.image_type as PageType)
      : null;
  if (!type) return notFound();

  // `private`: only this visitor's browser may keep it. `no-cache`: it asks again each
  // time, so the owner check above always runs; the ETag makes that a cheap 304.
  const etag = `"${page.image_hash}${copy?.tag ?? ""}"`;
  const headers = {
    "Cache-Control": "private, no-cache",
    ETag: etag,
    Vary: "Cookie",
  };
  if (request.headers.get("if-none-match") === etag) {
    return new Response(null, { status: 304, headers });
  }

  const bytes = await getOriginal(copy?.key ?? page.image_key);
  if (!bytes) return notFound();

  return new Response(bytes as Uint8Array<ArrayBuffer>, {
    headers: {
      ...headers,
      "Content-Type": type,
      "Content-Length": String(bytes.byteLength),
      "Content-Disposition": "inline",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
