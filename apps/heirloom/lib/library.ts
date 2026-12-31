// The library: saved pages and their recipes, server-side only. Never import this from
// client code. Tables: sql/004_library.sql. Limits: lib/limits.ts.
// Every statement names the owner (the signed-in email's id, from the session, never from
// the request), so one account can never read or change another's rows.
import type postgres from "postgres";
import { getDb } from "./db";
import { isPlan, PLANS_THAT_CAN_SAVE, SAVED_PAGES_BY_PLAN, SAVED_PAGES_GLOBAL, type Plan } from "./limits";
import { deleteOriginal, originalKey, putOriginal } from "./originals";
import type { PageType } from "./pages";
import type { SavedFields } from "./review";

// One recipe to store. The caller has already rebuilt `fields` defensively and checked its size.
export type NewRecipe = { title: string; language: string; fields: SavedFields };

export type NewPage = {
  ownerId: number;
  bytes: Uint8Array;
  type: PageType; // found from the image's bytes, not the browser's claim
  filename: string | null;
  hash: string; // sha-256 of the image, hex
  template: string;
  layout: string;
  recipes: NewRecipe[]; // in reading order; never empty
};

type Refusal =
  | { ok: false; reason: "plan" | "global" | "unavailable" } // plan: this plan cannot save
  | { ok: false; reason: "account"; limit: number }; // the account's saved pages are used up

export type SaveResult = { ok: true; pageId: string; version: number; recipeIds: string[] } | Refusal;

// Thrown inside the transaction to undo it when a limit says no.
class Refused extends Error {
  constructor(readonly refusal: Refusal) {
    super("refused");
  }
}

// Whether this account may save one more page: null if so, or why not.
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

// Save one page and the recipes found on it.
// 1. Refuse early if the plan or a limit says no, before storing anything.
// 2. Ask the database for the page's id, so the image's key is known.
// 3. Store the image in private storage.
// 4. One transaction: re-check the limits (one save at a time, so simultaneous saves
//    cannot slip past them), then insert the batch (of one), the page (version 1) and the recipes.
// 5. If the transaction fails, remove the image again: no row means nothing could serve it.
// Saving makes no model call and never counts against free pages.
export async function savePage(page: NewPage): Promise<SaveResult> {
  const sql = getDb();
  if (!sql || page.recipes.length === 0) return { ok: false, reason: "unavailable" };

  let pageId: string;
  try {
    const refusal = await refusalFor(sql, page.ownerId);
    if (refusal) return refusal;
    [{ id: pageId }] = await sql<{ id: string }[]>`select gen_random_uuid() as id`;
  } catch {
    console.error("library: could not reach the database to save a page");
    return { ok: false, reason: "unavailable" };
  }

  const key = originalKey(page.ownerId, pageId);
  if (!(await putOriginal(key, page.bytes, page.type))) return { ok: false, reason: "unavailable" };

  try {
    return await sql.begin(async (tx): Promise<SaveResult> => {
      // One save at a time across the app, for the length of this short transaction.
      await tx`select pg_advisory_xact_lock(hashtext('heirloom:saved-pages'))`;
      const refusal = await refusalFor(tx, page.ownerId);
      if (refusal) throw new Refused(refusal);

      const [batch] = await tx<{ id: string }[]>`
        insert into batches (owner) values (${page.ownerId}) returning id
      `;
      const [saved] = await tx<{ version: number }[]>`
        insert into pages (id, batch_id, owner, image_key, image_type, original_filename, position_in_batch, image_hash)
        values (${pageId}, ${batch.id}, ${page.ownerId}, ${key}, ${page.type}, ${page.filename}, 1, ${page.hash})
        returning version
      `;

      const recipeIds: string[] = [];
      for (const [index, recipe] of page.recipes.entries()) {
        const source = [{ page_id: pageId, position: index + 1 }];
        const [row] = await tx<{ id: string }[]>`
          insert into recipes (owner, template, title, fields, language, layout, source)
          values (
            ${page.ownerId}, ${page.template}, ${recipe.title},
            ${tx.json(recipe.fields as unknown as postgres.JSONValue)},
            ${recipe.language || null}, ${page.layout}, ${tx.json(source)}
          )
          returning id
        `;
        recipeIds.push(row.id);
      }
      return { ok: true, pageId, version: saved.version, recipeIds };
    });
  } catch (error) {
    if (!(await deleteOriginal(key))) console.error(`library: orphaned image ${key}`);
    if (error instanceof Refused) return error.refusal;
    console.error("library: saving a page failed");
    return { ok: false, reason: "unavailable" };
  }
}
