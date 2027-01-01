// The library: saved pages and their recipes, server-side only. Never import this from
// client code. Tables: sql/004_library.sql, sql/005_page_status.sql and
// sql/006_document_parts.sql. Limits: lib/limits.ts.
// Library first (005): a page is kept as soon as it is uploaded (`keepPage`, status "waiting"),
// then read (`claimPageForReading`, "reading": by a person or by the queue, who may claim
// different pages), and its recipes are saved here on the server
// (`saveReadRecipes`, "ready"). A page that could not be read is "needs_look".
// Every statement names the owner (the signed-in email's id, from the session, never from
// the request), so one account can never read or change another's rows.
// Continued documents (006): a document written over several pages is several rows, linked
// by part_of and part_order (`joinDocuments`, `separateDocument`). No row is ever folded
// into another; a row that is deleted is taken out of its document first (`takeOutOfDocument`).
import type postgres from "postgres";
import { toSourceKeys, type Continuity } from "./continuity";
import { getDb } from "./db";
import {
  isPlan,
  MAX_RECIPE_FIELDS_BYTES,
  MAX_RECIPES_PER_PAGE,
  PLANS_THAT_CAN_SAVE,
  SAVED_PAGES_BY_PLAN,
  SAVED_PAGES_GLOBAL,
  type Plan,
} from "./limits";
import { DEFAULT_KEEPSAKE_STYLE } from "./keepsake-styles";
import { deleteOriginal, modelCopyKey, originalKey, putOriginal, thumbnailKey } from "./originals";
import { asPageLook, type PageLook } from "./pages";
import {
  documentTitle,
  fromSavedFields,
  savedLanguage,
  toReviewDocuments,
  toSavedFields,
  type SavedFields,
} from "./review";
import type { FieldSpec, Template } from "./templates/types";

const MAX_TITLE_LENGTH = 300;

// One recipe to store. The caller has already rebuilt `fields` defensively and checked its size.
export type NewRecipe = { title: string; language: string; fields: SavedFields };

type Refusal =
  | { ok: false; reason: "plan" | "global" | "unavailable" } // plan: this plan cannot save
  | { ok: false; reason: "account"; limit: number }; // the account's saved pages are used up

// Thrown inside the transaction to undo it when a limit says no.
class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super("refused");
  }
}

// Whether this account may keep one more page: null if so, or why not.
// The plan comes from the database. Anything unexpected (no row, an unknown value) counts as free.
async function refusalFor(sql: postgres.Sql | postgres.TransactionSql, ownerId: number): Promise<Refusal | null> {
  const [account] = await sql<{ plan: string }[]>`select plan from emails where id = ${ownerId}`;
  const plan: Plan = isPlan(account?.plan) ? account.plan : "free";
  if (!PLANS_THAT_CAN_SAVE.includes(plan)) return { ok: false, reason: "plan" };

  const [{ mine, everyone }] = await sql<{ mine: number; everyone: number }[]>`
    select count(*) filter (where owner = ${ownerId})::int as mine, count(*)::int as everyone from pages
  `;
  if (everyone >= SAVED_PAGES_GLOBAL) return { ok: false, reason: "global" };
  const limit = SAVED_PAGES_BY_PLAN[plan]; // null: no per-account limit
  if (limit !== null && mine >= limit) return { ok: false, reason: "account", limit };
  return null;
}

// ── Library first: keep, then read ───────────────────────────────────────────

// "set_aside": read, and found to hold no document of its template's kind (a letter among
// recipes, a snapshot). It is kept, with what it looks like, and not read again until its
// kind can be read (sql/007_page_set_aside.sql). "needs_look" is for reads that went wrong.
export const PAGE_STATUSES = ["waiting", "reading", "ready", "needs_look", "set_aside"] as const;
export type PageStatus = (typeof PAGE_STATUSES)[number];

// Anything unexpected in the column counts as ready: the page is shown as it always was.
function asPageStatus(value: string): PageStatus {
  return (PAGE_STATUSES as readonly string[]).includes(value) ? (value as PageStatus) : "ready";
}

// A model call is cut off after 90 seconds, with no retries (lib/transcribe.ts), whoever
// asked for the read. A page still "reading" after this long was interrupted (a restart, a
// stopped worker): it may be claimed again. It must stay well above that limit, or a page
// could be claimed, and paid for, a second time while its first call is still running.
const READING_TIMEOUT = "3 minutes";
// A page still waiting this long after it was kept has been missed by the background
// reader (its message was dropped, or there is no queue): the library page then asks for
// the read itself. Counted from when the page was kept, not from `status_at`, which moves
// each time a page goes back to waiting.
const WAITING_LONG = "5 minutes";

// A page's files in private storage. The thumbnail and the model copy are missing on older pages.
type PageFiles = { image_key: string; thumb_key: string | null; model_key: string | null; batch_id: string };

function fileKeys(page: Pick<PageFiles, "image_key" | "thumb_key" | "model_key">): string[] {
  return [page.image_key, page.thumb_key, page.model_key].filter((key): key is string => key !== null);
}

// Remove files whose rows are gone (or were never written). A file that cannot be removed
// is orphaned, not exposed: no row points to it. Its key is logged for a later clean-up.
async function removeFiles(keys: string[]): Promise<void> {
  for (const key of keys) {
    if (!(await deleteOriginal(key))) console.error(`library: orphaned image ${key}`);
  }
}

// One photo to keep: the three JPEG copies the browser made of it (see lib/pages.ts).
// The caller has checked each copy's size and that its bytes are a JPEG.
export type PageToKeep = {
  ownerId: number;
  print: Uint8Array;
  thumbnail: Uint8Array;
  modelCopy: Uint8Array;
  filename: string | null;
  hash: string; // sha-256 of the visitor's own file, hex, worked out in their browser
  template: string; // what to read the page as
  batchId: string | null; // the batch this pick already started, if any
};

export type KeepResult = { ok: true; pageId: string; batchId: string } | Refusal;

// Keep one page: store its three copies and write its row, status "waiting". Nothing is read.
// 1. Refuse early if the plan or a limit says no, before storing anything.
// 2. Ask the database for the page's id, so the files' keys are known.
// 3. Store the three copies in private storage.
// 4. One transaction: re-check the limits (one page at a time across the app, so simultaneous
//    uploads cannot slip past them), use the batch
//    named if it is this owner's or start a new one, and insert the page.
// 5. If anything fails, remove the files again: no row means nothing could serve them.
// Keeping makes no model call and never counts against free pages.
export async function keepPage(page: PageToKeep): Promise<KeepResult> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };

  let pageId: string;
  try {
    const refusal = await refusalFor(sql, page.ownerId);
    if (refusal) return refusal;
    [{ id: pageId }] = await sql<{ id: string }[]>`select gen_random_uuid() as id`;
  } catch {
    console.error("library: could not reach the database to keep a page");
    return { ok: false, reason: "unavailable" };
  }

  const keys = {
    image: originalKey(page.ownerId, pageId),
    thumb: thumbnailKey(page.ownerId, pageId),
    model: modelCopyKey(page.ownerId, pageId),
  };
  const stored =
    (await putOriginal(keys.image, page.print, "image/jpeg")) &&
    (await putOriginal(keys.thumb, page.thumbnail, "image/jpeg")) &&
    (await putOriginal(keys.model, page.modelCopy, "image/jpeg"));
  if (!stored) {
    await removeFiles(Object.values(keys));
    return { ok: false, reason: "unavailable" };
  }

  try {
    return await sql.begin(async (tx): Promise<KeepResult> => {
      await tx`select pg_advisory_xact_lock(hashtext('heirloom:saved-pages'))`;
      const refusal = await refusalFor(tx, page.ownerId);
      if (refusal) throw new Refused(refusal);

      // The batch is one pick of photos. One that is not this owner's is ignored.
      let [batch] = page.batchId
        ? await tx<{ id: string }[]>`select id from batches where id = ${page.batchId} and owner = ${page.ownerId}`
        : [];
      if (!batch) {
        [batch] = await tx<{ id: string }[]>`insert into batches (owner) values (${page.ownerId}) returning id`;
      }
      // Its place in the pick. Safe to read first: the lock above lets one page in at a time.
      const [{ next }] = await tx<{ next: number }[]>`
        select coalesce(max(position_in_batch), 0)::int + 1 as next from pages where batch_id = ${batch.id}
      `;
      await tx`
        insert into pages (id, batch_id, owner, image_key, thumb_key, model_key, image_type, original_filename,
                           position_in_batch, image_hash, template, status)
        values (${pageId}, ${batch.id}, ${page.ownerId}, ${keys.image}, ${keys.thumb}, ${keys.model}, 'image/jpeg',
                ${page.filename}, ${next}, ${page.hash}, ${page.template}, 'waiting')
      `;
      return { ok: true, pageId, batchId: batch.id };
    });
  } catch (error) {
    await removeFiles(Object.values(keys));
    if (error instanceof Refused) return error.refusal;
    console.error("library: keeping a page failed");
    return { ok: false, reason: "unavailable" };
  }
}

export type Claim =
  | { ok: true; template: string; modelKey: string }
  // reading: someone else is reading it right now.
  // done: nothing for this reader to read (it is ready, set aside, needs a look that this
  //       reader may not retry, or has no model copy: an older page).
  | { ok: false; reason: "not-found" | "reading" | "done" | "unavailable" };

// Who asks for a read. A person (the read route) may try a page that needs a look again.
// The queue may not: that is for the person pressing the button, so a late or repeated
// message can never cause a read nobody asked for.
export type Reader = "person" | "queue";

// Claim a page for reading: one statement, so two tabs, devices or workers can never both
// get it (and both pay for a model call). A page can be claimed when it is waiting, when
// an earlier read was cut off, or (a person only) when it needs a look.
export async function claimPageForReading(ownerId: number, pageId: string, who: Reader): Promise<Claim> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };
  try {
    const [claimed] = await sql<{ template: string | null; model_key: string }[]>`
      update pages set status = 'reading', status_at = now()
      where id = ${pageId} and owner = ${ownerId} and model_key is not null
        and (status = 'waiting'
             or (status = 'needs_look' and ${who === "person"})
             or (status = 'reading' and status_at < now() - ${READING_TIMEOUT}::interval))
      returning template, model_key
    `;
    if (claimed) return { ok: true, template: claimed.template ?? "", modelKey: claimed.model_key };
    // Nothing was claimed: say why. "reading" here means a read that is still in time.
    const [page] = await sql<{ status: string }[]>`
      select status from pages where id = ${pageId} and owner = ${ownerId}
    `;
    if (!page) return { ok: false, reason: "not-found" };
    return { ok: false, reason: page.status === "reading" ? "reading" : "done" };
  } catch {
    console.error("library: could not claim a page for reading");
    return { ok: false, reason: "unavailable" };
  }
}

// A read that did not finish: put the page back to waiting (it will be tried again) or
// mark it as needing a look. Only a page still "reading" is changed.
export async function endReading(ownerId: number, pageId: string, status: "waiting" | "needs_look"): Promise<void> {
  try {
    const sql = getDb();
    if (!sql) return;
    await sql`
      update pages set status = ${status}, status_at = now()
      where id = ${pageId} and owner = ${ownerId} and status = 'reading'
    `;
  } catch {
    console.error("library: could not record how a read ended; the page stays reading until it times out");
  }
}

// A read that found no document of the page's kind: keep the page, set aside, with what it
// looks like. Only a page still "reading" is changed. False if nothing was changed (the
// page was removed meanwhile, or the database could not be reached).
export async function setPageAside(ownerId: number, pageId: string, looksLike: PageLook): Promise<boolean> {
  try {
    const sql = getDb();
    if (!sql) return false;
    const changed = await sql`
      update pages set status = 'set_aside', looks_like = ${looksLike}, status_at = now()
      where id = ${pageId} and owner = ${ownerId} and status = 'reading'
      returning id
    `;
    return changed.length > 0;
  } catch {
    console.error("library: could not set a page aside");
    return false;
  }
}

// Save what the model read on a page, and mark the page ready.
// `documents` have passed the template's shape check (lib/transcribe.ts). Each becomes one
// recipe, built the same way the browser used to build it: the writer's words as "written",
// then the defensive rebuild every stored recipe goes through, and a title worked out here.
// Only a page still "reading" is changed, so a page deleted or claimed again meanwhile is
// left alone. Returns the new recipes' ids in page order, or null if nothing was saved.
// `continuity` (lib/continuity.ts) is what the read found about each document, in the same
// order: it is kept in the document's `source` entry, beside page_id and position.
export async function saveReadRecipes(
  ownerId: number,
  pageId: string,
  template: Template<unknown>,
  documents: unknown[],
  continuity: Continuity[],
): Promise<string[] | null> {
  const sql = getDb();
  if (!sql || documents.length === 0 || documents.length > MAX_RECIPES_PER_PAGE) return null;
  if (continuity.length !== documents.length) return null;

  const recipes: NewRecipe[] = [];
  for (const document of toReviewDocuments(template.fields, documents, pageId, template.words)) {
    const fields = fromSavedFields(template.fields, toSavedFields(document));
    if (new TextEncoder().encode(JSON.stringify(fields)).length > MAX_RECIPE_FIELDS_BYTES) return null;
    recipes.push({
      title: documentTitle(template.fields, fields.values).slice(0, MAX_TITLE_LENGTH),
      language: savedLanguage(document.language),
      fields,
    });
  }

  try {
    return await sql.begin(async (tx): Promise<string[]> => {
      const [page] = await tx`
        update pages set status = 'ready', status_at = now(), version = version + 1
        where id = ${pageId} and owner = ${ownerId} and status = 'reading'
        returning id
      `;
      if (!page) throw new Gone();

      const recipeIds: string[] = [];
      for (const [index, recipe] of recipes.entries()) {
        const source = [{ page_id: pageId, position: index + 1, ...toSourceKeys(continuity[index]) }];
        const [row] = await tx<{ id: string }[]>`
          insert into recipes (owner, template, title, fields, language, layout, source)
          values (
            ${ownerId}, ${template.id}, ${recipe.title},
            ${tx.json(recipe.fields as unknown as postgres.JSONValue)},
            ${recipe.language || null}, ${DEFAULT_KEEPSAKE_STYLE}, ${tx.json(source)}
          )
          returning id
        `;
        recipeIds.push(row.id);
      }
      return recipeIds;
    });
  } catch (error) {
    if (!(error instanceof Gone)) console.error("library: saving a read page's recipes failed");
    return null;
  }
}

export type DeletePageResult = { ok: true } | { ok: false; reason: "not-found" | "has-recipes" | "unavailable" };

// Thrown inside the transaction to undo it when the page turns out to have recipes.
class HasRecipes extends Error {}

// Delete a page that has no recipes (one that is waiting, needs a look or was set aside), and its batch if
// that is now empty. A page with recipes goes when its last recipe is deleted (`deleteRecipe`).
// Database first, then storage: its three files are removed after the transaction commits.
export async function deletePage(ownerId: number, pageId: string): Promise<DeletePageResult> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };

  let keys: string[];
  try {
    keys = await sql.begin(async (tx): Promise<string[]> => {
      // Locks the page, so a read that finishes now waits and then finds it gone.
      const [found] = await tx`select 1 from pages where id = ${pageId} and owner = ${ownerId} for update`;
      if (!found) throw new Gone();
      const [recipe] = await tx`
        select 1 from recipes where owner = ${ownerId} and source @> ${tx.json([{ page_id: pageId }])} limit 1
      `;
      if (recipe) throw new HasRecipes();
      const [page] = await tx<PageFiles[]>`
        delete from pages where id = ${pageId} and owner = ${ownerId}
        returning image_key, thumb_key, model_key, batch_id
      `;
      if (!page) throw new Gone();
      await tx`
        delete from batches
        where id = ${page.batch_id} and owner = ${ownerId}
          and not exists (select 1 from pages where batch_id = ${page.batch_id})
      `;
      return fileKeys(page);
    });
  } catch (error) {
    if (error instanceof Gone) return { ok: false, reason: "not-found" };
    if (error instanceof HasRecipes) return { ok: false, reason: "has-recipes" };
    console.error("library: deleting a page failed");
    return { ok: false, reason: "unavailable" };
  }

  await removeFiles(keys);
  return { ok: true };
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

export function isUuid(value: unknown): value is string {
  return typeof value === "string" && UUID.test(value);
}

// A recipe as sent for an auto-save: `id` is its id in the library, or null if it has none yet.
export type SentRecipe = NewRecipe & { id: string | null };

// The recipes in a request body, rebuilt against the template's fields (see `fromSavedFields`):
// only known fields in known shapes are kept, sizes are capped, and each title is worked
// out here rather than taken from the browser. An id that is not a uuid counts as none.
export function readSentRecipes(
  specs: FieldSpec[],
  sent: unknown,
): { ok: true; recipes: SentRecipe[] } | { ok: false; reason: "empty" | "too-many" | "too-large" | "repeated" } {
  if (!Array.isArray(sent) || sent.length === 0) return { ok: false, reason: "empty" };
  if (sent.length > MAX_RECIPES_PER_PAGE) return { ok: false, reason: "too-many" };

  const recipes: SentRecipe[] = [];
  const ids = new Set<string>();
  for (const item of sent) {
    const raw: Record<string, unknown> = typeof item === "object" && item !== null ? item : {};
    const fields = fromSavedFields(specs, raw.fields);
    if (new TextEncoder().encode(JSON.stringify(fields)).length > MAX_RECIPE_FIELDS_BYTES) {
      return { ok: false, reason: "too-large" };
    }
    const id = isUuid(raw.id) ? raw.id : null;
    if (id !== null) {
      if (ids.has(id)) return { ok: false, reason: "repeated" };
      ids.add(id);
    }
    recipes.push({
      id,
      title: documentTitle(specs, fields.values).slice(0, MAX_TITLE_LENGTH),
      language: savedLanguage(raw.language),
      fields,
    });
  }
  return { ok: true, recipes };
}

// The template of a saved page's recipes: null if the page is not this owner's (or does not
// exist), undefined if the database could not be reached.
export async function pageTemplate(ownerId: number, pageId: string): Promise<string | null | undefined> {
  const sql = getDb();
  if (!sql) return undefined;
  try {
    const [row] = await sql<{ template: string }[]>`
      select recipes.template
      from pages join recipes on recipes.owner = pages.owner
        and recipes.source @> jsonb_build_array(jsonb_build_object('page_id', pages.id))
      where pages.id = ${pageId} and pages.owner = ${ownerId}
      limit 1
    `;
    return row?.template ?? null;
  } catch {
    console.error("library: could not reach the database to read a page");
    return undefined;
  }
}

export type UpdateResult =
  | { ok: true; version: number; recipeIds: string[] } // ids in the order sent
  | { ok: false; reason: "not-found" | "conflict" | "unavailable" };

// Auto-save: replace a saved page's recipes with the ones sent, in one transaction.
// 1. Versions: the caller says which version of the page its edits are based on. The first
//    statement moves the page to the next version only if it is still at that one. No row
//    back, for a page that exists and is the owner's, means a newer version was saved
//    elsewhere (another tab or device): answer "conflict" and change nothing.
//    That statement also locks the page's row, so two saves of one page cannot interleave.
// 2. Recipes that exist are updated; ones without a known id are inserted (e.g. after
//    undoing a merge); ones no longer sent are deleted (e.g. after a merge).
// 3. A recipe that goes was merged into the one before it on the page. What the read found
//    about that one's continuity (lib/continuity.ts) no longer describes the merged text, so
//    those keys are dropped from its `source` entry and the saved text decides from then on.
//    `standalone` is kept: that is the visitor's own answer, not something the read found.
//    A recipe that goes is taken out of any joined document first.
// Positions follow the order sent. `recipes` is never empty: the caller refuses that.
export async function updatePageRecipes(update: {
  ownerId: number;
  pageId: string;
  version: number; // the version the edits are based on
  template: string;
  layout: string;
  recipes: SentRecipe[];
}): Promise<UpdateResult> {
  const { ownerId, pageId } = update;
  const sql = getDb();
  if (!sql || update.recipes.length === 0) return { ok: false, reason: "unavailable" };

  try {
    return await sql.begin(async (tx): Promise<UpdateResult> => {
      const [moved] = await tx<{ version: number }[]>`
        update pages set version = version + 1
        where id = ${pageId} and owner = ${ownerId} and version = ${update.version}
        returning version
      `;
      if (!moved) {
        const [page] = await tx`select 1 from pages where id = ${pageId} and owner = ${ownerId}`;
        return { ok: false, reason: page ? "conflict" : "not-found" };
      }

      const fromThisPage = tx.json([{ page_id: pageId }]);
      const existing = await tx<{ id: string }[]>`
        select id from recipes where owner = ${ownerId} and source @> ${fromThisPage}
        order by (select (entry->>'position')::int from jsonb_array_elements(source) as entry
                  where entry->>'page_id' = ${pageId} limit 1), created_at, id
      `;
      const known = new Set(existing.map((row) => row.id));

      const recipeIds: string[] = [];
      for (const [index, recipe] of update.recipes.entries()) {
        const position = index + 1;
        const fields = tx.json(recipe.fields as unknown as postgres.JSONValue);
        if (recipe.id !== null && known.has(recipe.id)) {
          // Only this page's entry in `source` changes: its position.
          await tx`
            update recipes set
              title = ${recipe.title}, fields = ${fields}, language = ${recipe.language || null},
              layout = ${update.layout}, updated_at = now(),
              source = (
                select jsonb_agg(
                  case when entry->>'page_id' = ${pageId}
                    then jsonb_set(entry, '{position}', to_jsonb(${position}::int)) else entry end
                )
                from jsonb_array_elements(source) as entry
              )
            where id = ${recipe.id} and owner = ${ownerId}
          `;
          recipeIds.push(recipe.id);
        } else {
          const [row] = await tx<{ id: string }[]>`
            insert into recipes (owner, template, title, fields, language, layout, source)
            values (
              ${ownerId}, ${update.template}, ${recipe.title}, ${fields},
              ${recipe.language || null}, ${update.layout}, ${tx.json([{ page_id: pageId, position }])}
            )
            returning id
          `;
          recipeIds.push(row.id);
        }
      }

      const gone = existing.map((row) => row.id).filter((id) => !recipeIds.includes(id));
      if (gone.length > 0) {
        // `existing` is in the order the page had before this save: the one a gone recipe
        // was merged into is the nearest kept one before it.
        const mergedInto = new Set<string>();
        let before: string | null = null;
        for (const row of existing) {
          if (!gone.includes(row.id)) before = row.id;
          else if (before !== null) mergedInto.add(before);
        }
        for (const id of mergedInto) {
          await tx`
            update recipes set source = (
              select jsonb_agg(
                case when entry->>'page_id' = ${pageId}
                  then jsonb_build_object('page_id', entry->'page_id', 'position', entry->'position')
                    || case when entry->'standalone' = 'true'::jsonb
                         then '{"standalone": true}'::jsonb else '{}'::jsonb end
                  else entry end
              )
              from jsonb_array_elements(source) as entry
            )
            where id = ${id} and owner = ${ownerId}
          `;
        }
        for (const id of gone) await takeOutOfDocument(tx, ownerId, id);
        await tx`delete from recipes where owner = ${ownerId} and id in ${tx(gone)}`;
      }
      return { ok: true, version: moved.version, recipeIds };
    });
  } catch {
    console.error("library: updating a page's recipes failed");
    return { ok: false, reason: "unavailable" };
  }
}

// One card of "My recipes": a saved page and the recipes saved from it, in page order.
// `recipes` is empty until the page has been read.
export type SavedPageCard = {
  pageId: string;
  savedAt: Date;
  status: PageStatus;
  looksLike: PageLook | null; // for a page set aside: what the read said it looks like
  waitingLong: boolean; // listed as waiting, and kept more than WAITING_LONG ago
  batchId: string; // the pick it was uploaded in
  positionInBatch: number; // and its place in that pick
  recipes: SavedPageDocument[];
};

export type SavedPageDocument = {
  id: string;
  title: string;
  template: string;
  // `partOf` is the id of the first part of the joined document this one belongs to (its
  // own id if it is the first), `partOrder` its place in it from 1. Both null if not joined.
  partOf: string | null;
  partOrder: number | null;
  // Its entry in `source` for this page, as stored: what the read found about its
  // continuity, and whether the visitor said to keep it separate (lib/continuity.ts).
  sourceEntry: unknown;
  // Its saved text, as stored, only when the entry holds no continuity (a page read before
  // that was kept, or changed by a same-page merge): the text then decides. Otherwise null,
  // so the list does not carry every document's text.
  fields: unknown;
};

// Every page this owner has saved, newest first, each with its recipes in their order on
// the page. A page that has not been read yet is listed too, with no recipes. A read that
// was cut off (see READING_TIMEOUT) is listed as waiting. Null if the database could not be
// reached. A recipe belongs to the first page in its `source` (today it has exactly one).
export async function listSavedPages(ownerId: number): Promise<SavedPageCard[] | null> {
  const sql = getDb();
  if (!sql) return null;
  try {
    const rows = await sql<
      {
        page_id: string; saved_at: Date; status: string; looks_like: string | null;
        waiting_long: boolean;
        id: string | null; title: string | null; template: string | null;
        part_of: string | null; part_order: number | null;
        batch_id: string; position_in_batch: number; entry: unknown; fields: unknown;
      }[]
    >`
      select pages.id as page_id, pages.created_at as saved_at, pages.looks_like,
             pages.batch_id, pages.position_in_batch,
             case when pages.status = 'reading' and pages.status_at < now() - ${READING_TIMEOUT}::interval
                  then 'waiting' else pages.status end as status,
             (pages.status = 'waiting'
               or (pages.status = 'reading' and pages.status_at < now() - ${READING_TIMEOUT}::interval))
              and pages.created_at < now() - ${WAITING_LONG}::interval as waiting_long,
             recipes.id, recipes.title, recipes.template, recipes.part_of, recipes.part_order,
             recipes.source->0 as entry,
             case when jsonb_typeof(recipes.source->0->'starts_midway') = 'boolean'
                   and jsonb_typeof(recipes.source->0->'ends_cut_off') = 'boolean'
                  then null else recipes.fields end as fields
      from pages left join recipes on recipes.owner = pages.owner
        and recipes.source->0->>'page_id' = pages.id::text
      where pages.owner = ${ownerId}
      order by pages.created_at desc, pages.id, (recipes.source->0->>'position')::int, recipes.id
    `;
    const cards: SavedPageCard[] = [];
    for (const row of rows) {
      let card = cards.at(-1);
      if (card?.pageId !== row.page_id) {
        card = {
          pageId: row.page_id, savedAt: row.saved_at, status: asPageStatus(row.status),
          looksLike: asPageLook(row.looks_like), waitingLong: row.waiting_long === true,
          batchId: row.batch_id, positionInBatch: row.position_in_batch, recipes: [],
        };
        cards.push(card);
      }
      if (row.id !== null) {
        card.recipes.push({
          id: row.id, title: row.title ?? "", template: row.template ?? "",
          partOf: row.part_of, partOrder: row.part_order,
          sourceEntry: row.entry ?? null, fields: row.fields ?? null,
        });
      }
    }
    return cards;
  } catch {
    console.error("library: could not reach the database to list saved pages");
    return null;
  }
}

// A saved page as it is reopened: the page, and every recipe saved from it, in reading order.
// `fields` is passed on as stored; the browser rebuilds it defensively (`fromSavedFields`).
export type SavedPageData = {
  pageId: string;
  version: number;
  imageName: string;
  template: string;
  layout: string;
  // `partOf`: the first part of the joined document this one belongs to; null when it is not joined.
  recipes: { id: string; language: string; position: number; fields: unknown; partOf: string | null }[];
};

// The page a recipe was saved from, opened by one of its recipes' ids.
// Null if the recipe is not this owner's (or does not exist); undefined if the database
// could not be reached. Every statement names the owner.
export async function loadRecipePage(ownerId: number, recipeId: string): Promise<SavedPageData | null | undefined> {
  const sql = getDb();
  if (!sql) return undefined;
  try {
   return await sql.begin(async (tx): Promise<SavedPageData | null> => {
    // The recipe's page: the first one in its `source` (today a recipe has exactly one).
    // `for share` holds off a save of this page until both reads are done, so the version
    // and the recipes always belong together.
    const [page] = await tx<{ id: string; version: number; original_filename: string | null }[]>`
      select pages.id, pages.version, pages.original_filename
      from recipes join pages on pages.owner = recipes.owner
        and pages.id::text = recipes.source->0->>'page_id'
      where recipes.id = ${recipeId} and recipes.owner = ${ownerId}
      for share of pages
    `;
    if (!page) return null;

    const rows = await tx<
      { id: string; template: string; language: string | null; layout: string; fields: unknown; position: number | null; part_of: string | null }[]
    >`
      select recipes.id, recipes.template, recipes.language, recipes.layout, recipes.fields, recipes.part_of,
             (select (entry->>'position')::int from jsonb_array_elements(recipes.source) as entry
              where entry->>'page_id' = ${page.id} limit 1) as position
      from recipes
      where recipes.owner = ${ownerId} and recipes.source @> ${tx.json([{ page_id: page.id }])}
      order by position, recipes.created_at, recipes.id
    `;
    if (rows.length === 0) return null;

    return {
      pageId: page.id,
      version: page.version,
      imageName: page.original_filename ?? "",
      template: rows[0].template,
      layout: rows[0].layout,
      recipes: rows.map((row, index) => ({
        id: row.id,
        language: row.language ?? "",
        position: index + 1,
        fields: row.fields,
        partOf: row.part_of,
      })),
    };
   });
  } catch {
    console.error("library: could not reach the database to open a recipe");
    return undefined;
  }
}

// A joined document as it is reopened: its parts in order, and every page they are on, each
// page once (two parts of one document can sit on the same page), in part order.
export type JoinedDocumentData = {
  parts: { recipeId: string; pageId: string }[];
  pages: SavedPageData[];
};

// The joined document a recipe is part of, opened by any of its parts' ids. Read-only.
// Null if the recipe is not joined to anything, is not this owner's, or does not exist
// (the caller then opens it as a page of its own, which checks the owner again).
// Undefined if the database could not be reached, or the document changed while it was
// being read. Every statement names the owner.
export async function loadJoinedDocument(ownerId: number, recipeId: string): Promise<JoinedDocumentData | null | undefined> {
  const sql = getDb();
  if (!sql) return undefined;
  let parts: { recipeId: string; pageId: string }[];
  try {
    const rows = await sql<{ id: string; page_id: string | null }[]>`
      select part.id, part.source->0->>'page_id' as page_id
      from recipes opened join recipes part on part.part_of = opened.part_of and part.owner = opened.owner
      where opened.id = ${recipeId} and opened.owner = ${ownerId} and opened.part_of is not null
      order by part.part_order
    `;
    if (rows.length < 2) return null;
    if (rows.some((row) => row.page_id === null)) return undefined;
    parts = rows.map((row) => ({ recipeId: row.id, pageId: row.page_id as string }));
  } catch {
    console.error("library: could not reach the database to open a joined document");
    return undefined;
  }

  // Each page is read as it is for a page opened alone: with its version, and every
  // document saved from it, so a save from the joined view still sends the whole page.
  const pages: SavedPageData[] = [];
  for (const part of parts) {
    if (pages.some((page) => page.pageId === part.pageId)) continue;
    const page = await loadRecipePage(ownerId, part.recipeId);
    if (!page || page.pageId !== part.pageId) return undefined;
    pages.push(page);
  }
  // The pages were read one after another: make sure every part is still where it was.
  const stillThere = parts.every((part) =>
    pages.some((page) => page.pageId === part.pageId && page.recipes.some((recipe) => recipe.id === part.recipeId && recipe.partOf !== null)),
  );
  return stillThere ? { parts, pages } : undefined;
}

// Duplicate pages: the newest page this owner has already saved from exactly this image
// (the same sha-256, computed on the server from the uploaded bytes), with the recipe to
// open it by. Null if there is none. Owner-checked: one account never learns what another
// has saved. Only identical files match; a different photo of the same page does not.
// If the database cannot be reached the answer is also null: the check is a courtesy, and
// the steps after it (the free-page cap, the save) fail safely by themselves.
// `recipeId` is null while the page has not been read yet.
export type SavedCopy = { pageId: string; recipeId: string | null; savedAt: Date };

export async function findSavedCopy(ownerId: number, hash: string): Promise<SavedCopy | null> {
  const sql = getDb();
  if (!sql) return null;
  try {
    const [row] = await sql<{ page_id: string; recipe_id: string | null; saved_at: Date }[]>`
      select pages.id as page_id, first_recipe.id as recipe_id, pages.created_at as saved_at
      from pages
      left join lateral (
        select recipes.id from recipes
        where recipes.owner = pages.owner and recipes.source->0->>'page_id' = pages.id::text
        order by (recipes.source->0->>'position')::int, recipes.id
        limit 1
      ) as first_recipe on true
      where pages.owner = ${ownerId} and pages.image_hash = ${hash}
      order by pages.created_at desc
      limit 1
    `;
    return row ? { pageId: row.page_id, recipeId: row.recipe_id, savedAt: row.saved_at } : null;
  } catch {
    console.error("library: could not check for a saved copy");
    return null;
  }
}

// The answer both routes give when the page is already saved (status 409).
export function duplicateAnswer(copy: SavedCopy): Response {
  return Response.json(
    {
      error: "You've already saved this page.",
      duplicate: { pageId: copy.pageId, recipeId: copy.recipeId, savedAt: copy.savedAt.toISOString() },
    },
    { status: 409 },
  );
}

export type DeleteResult =
  | { ok: true; pageDeleted: boolean } // pageDeleted: its page and the page's images went too
  | { ok: false; reason: "not-found" | "unavailable" };

// Thrown inside the transaction to undo it when the recipe turns out to be gone.
class Gone extends Error {}

// Delete one recipe.
// 1. Read which page (or pages) it came from. Not this owner's, or not there: "not-found".
// 2. Move each of those pages to its next version. That locks the page, so this cannot
//    interleave with an auto-save, and another tab still editing the page gets the
//    "changed somewhere else" answer on its next save instead of bringing the recipe back.
// 3. Take it out of the joined document it is part of, if any, so the other parts keep
//    their order, then delete the recipe.
// 4. A page that no other recipe of this owner comes from is deleted too, and its batch
//    if that is now empty.
// 5. Database first, then storage: only after the transaction has committed are those
//    pages' images removed (print copy, thumbnail, model copy). If that fails the image is orphaned, not exposed: no row
//    points to it, so nothing can serve it. Its key is logged for a later clean-up.
export async function deleteRecipe(ownerId: number, recipeId: string): Promise<DeleteResult> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };

  let imageKeys: string[];
  try {
    imageKeys = await sql.begin(async (tx): Promise<string[]> => {
      const [recipe] = await tx<{ source: unknown }[]>`
        select source from recipes where id = ${recipeId} and owner = ${ownerId}
      `;
      if (!recipe) throw new Gone();
      const entries: unknown[] = Array.isArray(recipe.source) ? recipe.source : [];
      const pageIds = [
        ...new Set(
          entries
            .map((entry) => (typeof entry === "object" && entry !== null ? (entry as Record<string, unknown>).page_id : null))
            .filter(isUuid),
        ),
      ].sort(); // always in the same order, so two deletes cannot wait on each other

      if (pageIds.length > 0) {
        await tx`update pages set version = version + 1 where owner = ${ownerId} and id in ${tx(pageIds)}`;
      }
      await takeOutOfDocument(tx, ownerId, recipeId);
      const removed = await tx`delete from recipes where id = ${recipeId} and owner = ${ownerId} returning id`;
      if (removed.length === 0) throw new Gone(); // deleted elsewhere while this waited for the page

      const keys: string[] = [];
      for (const pageId of pageIds) {
        const [other] = await tx`
          select 1 from recipes
          where owner = ${ownerId} and source @> ${tx.json([{ page_id: pageId }])}
          limit 1
        `;
        if (other) continue;
        const [page] = await tx<PageFiles[]>`
          delete from pages where id = ${pageId} and owner = ${ownerId}
          returning image_key, thumb_key, model_key, batch_id
        `;
        if (!page) continue;
        keys.push(...fileKeys(page));
        await tx`
          delete from batches
          where id = ${page.batch_id} and owner = ${ownerId}
            and not exists (select 1 from pages where batch_id = ${page.batch_id})
        `;
      }
      return keys;
    });
  } catch (error) {
    if (error instanceof Gone) return { ok: false, reason: "not-found" };
    console.error("library: deleting a recipe failed");
    return { ok: false, reason: "unavailable" };
  }

  await removeFiles(imageKeys);
  return { ok: true, pageDeleted: imageKeys.length > 0 };
}

// ── Continued documents: parts joined into one document ──────────────────────

// Thrown inside the transaction to undo it when rows changed while it waited.
class Changed extends Error {}

// Postgres' code for "this would break a unique index".
function isUniqueViolation(error: unknown): boolean {
  return typeof error === "object" && error !== null && (error as { code?: unknown }).code === "23505";
}

// How many times the parts of a document are read while locking them (see below).
const MOST_PART_READS = 4;

// Take one part out of the joined document it belongs to; nothing happens if it is not in
// one. The row itself is left unlinked, with its text untouched, ready to stay or be deleted.
// 1. Lock every part of the document, always in the same order (by id). A join may commit
//    a new part while this waits for a lock, and the statement that waited does not see
//    it. So the parts are read again (a new statement sees what has committed) until two
//    reads in a row agree: then every part is seen and locked, and a later join has to
//    wait for this to finish. The lock is "for no key update": it holds off other changes
//    to these rows, but not the foreign-key check of a join that is already under way.
// 2. Clear this part's link.
// 3. No part left (it pointed at a document that is gone): done. One part left: it is no
//    longer a joined document, so its link is cleared too.
// 4. Otherwise close the gap: the parts left are renumbered from 1, one row at a time,
//    lowest place first, so the unique index never sees two rows in one place. If the part
//    taken out was the first, the next one becomes the first and the others point at it
//    (part_of has no cascade, so this happens before any delete).
async function takeOutOfDocument(tx: postgres.TransactionSql, ownerId: number, recipeId: string): Promise<boolean> {
  const [row] = await tx<{ part_of: string | null }[]>`
    select part_of from recipes where id = ${recipeId} and owner = ${ownerId}
  `;
  if (!row || row.part_of === null) return false;

  let parts: { id: string; part_order: number }[] = [];
  let seen: string | null = null;
  for (let read = 0; ; read += 1) {
    parts = await tx<{ id: string; part_order: number }[]>`
      select id, part_order from recipes
      where owner = ${ownerId} and part_of = ${row.part_of}
      order by id
      for no key update
    `;
    const ids = parts.map((part) => part.id).join(" ");
    if (ids === seen) break;
    if (read === MOST_PART_READS - 1) throw new Changed(); // it never settled: try again later
    seen = ids;
  }
  // It left the document, or the document changed, while this waited for the lock.
  if (!parts.some((part) => part.id === recipeId)) throw new Changed();

  await tx`update recipes set part_of = null, part_order = null where id = ${recipeId} and owner = ${ownerId}`;

  const left = parts.filter((part) => part.id !== recipeId).sort((a, b) => a.part_order - b.part_order);
  if (left.length === 0) return true;
  if (left.length === 1) {
    await tx`update recipes set part_of = null, part_order = null where id = ${left[0].id} and owner = ${ownerId}`;
    return true;
  }
  const first = left[0].id;
  for (const [index, part] of left.entries()) {
    await tx`
      update recipes set part_of = ${first}, part_order = ${index + 1}
      where id = ${part.id} and owner = ${ownerId}
    `;
  }
  return true;
}

export type JoinResult =
  | { ok: true; firstId: string; parts: number } // the document's first part, and how many it now has
  | {
      ok: false;
      // different-template: not the same kind of document. same-page: both are on one page.
      // already-joined: the rest is already part of a joined document. taken: the earlier
      // part already has a part after it.
      reason: "not-found" | "different-template" | "same-page" | "already-joined" | "taken" | "unavailable";
    };

type JoinRefusal = Exclude<JoinResult, { ok: true }>["reason"];

// Thrown inside the transaction to undo it when the join is refused.
class NoJoin extends Error {
  constructor(readonly reason: JoinRefusal) {
    super("no join");
  }
}

// Join `restId` (the part that carries on) onto `earlierId` (the part it follows). The
// visitor asked for this; nothing is ever joined without that.
// 1. Lock both rows, in the same order every time ("for no key update", as in
//    takeOutOfDocument). Both must be this owner's: fewer than two rows is "not-found",
//    the same answer as for ids that do not exist. If a take-out holds the earlier part,
//    this waits and then reads that part as the take-out left it.
// 2. Both must be the same kind of document, and on different pages.
// 3. The rest must not be in a joined document already, as its first part or a later one:
//    it is separated first.
// 4. The earlier part becomes the first part of a new joined document (it points at
//    itself, place 1), unless it is already in one. The rest takes the place after it.
//    Nothing else in either row changes: text, title and source stay as they are.
// 5. If the earlier part already has a part after it, that place is taken: the unique
//    index refuses, also when two joins arrive at once.
export async function joinDocuments(ownerId: number, restId: string, earlierId: string): Promise<JoinResult> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };
  if (restId === earlierId) return { ok: false, reason: "not-found" };

  try {
    return await sql.begin(async (tx): Promise<JoinResult> => {
      const rows = await tx<
        { id: string; template: string; part_of: string | null; part_order: number | null; page_id: string | null }[]
      >`
        select id, template, part_of, part_order, source->0->>'page_id' as page_id
        from recipes
        where owner = ${ownerId} and id in ${tx([restId, earlierId])}
        order by id
        for no key update
      `;
      const rest = rows.find((row) => row.id === restId);
      const earlier = rows.find((row) => row.id === earlierId);
      if (!rest || !earlier) throw new NoJoin("not-found");
      if (rest.template !== earlier.template) throw new NoJoin("different-template");
      if (rest.page_id !== null && rest.page_id === earlier.page_id) throw new NoJoin("same-page");
      if (rest.part_of !== null) throw new NoJoin("already-joined");

      const firstId = earlier.part_of ?? earlier.id;
      const place = (earlier.part_order ?? 1) + 1;
      if (earlier.part_of === null) {
        await tx`update recipes set part_of = ${firstId}, part_order = 1 where id = ${earlier.id} and owner = ${ownerId}`;
      }
      await tx`update recipes set part_of = ${firstId}, part_order = ${place} where id = ${rest.id} and owner = ${ownerId}`;
      return { ok: true, firstId, parts: place };
    });
  } catch (error) {
    if (error instanceof NoJoin) return { ok: false, reason: error.reason };
    if (isUniqueViolation(error)) return { ok: false, reason: "taken" };
    console.error("library: joining two documents failed");
    return { ok: false, reason: "unavailable" };
  }
}

export type SeparateResult =
  | { ok: true; separated: boolean } // separated: false if it was not part of a joined document
  | { ok: false; reason: "not-found" | "unavailable" };

// Take one part out of its joined document (Undo, "Separate them"). No row is deleted or
// rebuilt: every part is exactly as it was, with any edits made since. With two parts,
// both are on their own again; with more, the others stay joined, in order.
export async function separateDocument(ownerId: number, recipeId: string): Promise<SeparateResult> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };
  try {
    return await sql.begin(async (tx): Promise<SeparateResult> => {
      const [found] = await tx`select 1 from recipes where id = ${recipeId} and owner = ${ownerId}`;
      if (!found) return { ok: false, reason: "not-found" };
      return { ok: true, separated: await takeOutOfDocument(tx, ownerId, recipeId) };
    });
  } catch (error) {
    if (!(error instanceof Changed)) console.error("library: separating a document failed");
    return { ok: false, reason: "unavailable" };
  }
}

export type StandaloneResult = { ok: true } | { ok: false; reason: "not-found" | "unavailable" };

// Remember that the visitor said this is not the rest of something else ("Keep separate",
// "None of these"), so the question is not asked again: one key, `standalone`, in each
// entry of its `source` (lib/continuity.ts). Nothing else changes.
export async function markStandalone(ownerId: number, recipeId: string): Promise<StandaloneResult> {
  const sql = getDb();
  if (!sql) return { ok: false, reason: "unavailable" };
  try {
    const marked = await sql`
      update recipes set source = coalesce(
        (select jsonb_agg(entry || '{"standalone": true}'::jsonb) from jsonb_array_elements(source) as entry),
        source
      )
      where id = ${recipeId} and owner = ${ownerId}
      returning id
    `;
    return marked.length > 0 ? { ok: true } : { ok: false, reason: "not-found" };
  } catch {
    console.error("library: remembering a standalone document failed");
    return { ok: false, reason: "unavailable" };
  }
}
