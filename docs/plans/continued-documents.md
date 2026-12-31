Heirloom: continued documents across pages

Context

A handwritten document often runs over several pages: a recipe finished on the back of the card,
a letter of four sheets. Today each page is read alone, so the second page becomes its own
document, often titled "(SUITE)" or with no title. This plan lets Heirloom notice that, ask
gently, and join the parts into one document, for any template. Recipes now; letters and
journals later. New code says "document"; words that belong to a kind of document (markers,
"recipe"/"letter") come from its template. Nothing is ever joined without the visitor saying so.

git status is clean at db5930a (phase 1 done).

Approved 2026-12-31, with amendments

Parts are not folded into one row's JSON. Every part stays its own row, linked by two new
columns on recipes, part_of and part_order (sql/006_document_parts.sql). Join sets the
link, Undo clears it; no row is deleted or rebuilt. Auto-save, delete and search stay per row;
the list groups parts under the first. The marker is shown on the keepsake. Everything else as
planned. The sections below are updated to match.

Amendments (Roger, 2026-12-31)

- recipes_part_of is a UNIQUE index on (part_of, part_order), so two joins at once can't take the same place.
- A join checks that every part involved belongs to the same owner and the same template, in one transaction with the rows locked.
- The add constraint line fails if 006 is run twice; it is run once.
- All 14 reviewer points on change 1 are fixed in change 1 before it is committed.
- Page number, total and date are stored in recipes.source, no new columns.
- An empty title alone never triggers the question. It needs another signal: a marker, the model's startsMidway, or a page number.
- "Clear" never preselects or joins. It only shows the two-button question; anything less certain shows the list. A page-number match counts as clear only within the same pick or with a matching title, and a different non-empty title counts against a candidate.
- Titles stay exactly as written for display and saving. The marker-stripped title is for comparing only.
- documentTitle in lib/review.ts is the one title definition.
- General markers live in the common list (suite, cont'd, see over, voir au verso, T.S.V.P., P.T.O., over, voir au dos, suite et fin, continued, à suivre). Templates add only their own.

Progress

- Change 1 is done and committed (d544451): lib/continuity.ts (new),
  continuation on Template in lib/templates/types.ts, the recipe's markers in
  lib/templates/recipe.ts. pnpm typecheck and pnpm build passed; the made-up-data test
  passed (105 checks).
- The test is in the repo: lib/continuity.test.mjs, run with pnpm test (plain node, no
  dependency).
- Reviewed three times. The first review's 14 points are fixed. Settled with Roger after
  the second review:
  - Markers are of two kinds. "markers" may begin the rest or end what came before
    (continued, cont'd, suite, suite et fin). "onward" only ever point to a page that
    follows (see over, voir au verso, T.S.V.P., P.T.O., over, à suivre, see page) and never
    make a title "start mid-way". The template field is continuation: { markers?, onward? };
    the recipe adds only onward "see page" / "voir page".
  - An onward marker in a title is ignored: it does not make the part end cut off.
  - End detection is as in section 2: the document's last written line is nothing but a
    marker, or closes with one in brackets. Lines and fields the visitor added
    are not the writer's and are left out.
  - A page number alone asks the question only if the part has no title, or shares its
    title with a part on another page.
  - For comparing, "Tarte au sucre (2)" is "Tarte au sucre": a page reference in brackets
    is dropped, like a marker. Never for showing or saving.
  - Clear match is as in section 3: cut off and the page just before in the same pick. The
    same title is a ranking reason, not enough to be clear.
  - A line over 200 characters is never searched for a marker.
- Change 2 is committed (1db384a); Roger read test pages with the new prompt.
- Change 4 is written and waits for Roger's review and commit: the question, the chooser,
  the joined line and Undo on My recipes.
  - Files: app/recipes/continuation.tsx (new), app/recipes/page.tsx (builds the parts on
    the server and hands the browser each document's question or joined line),
    app/recipes/library.tsx, app/recipes/delete-recipe.tsx (one more sentence when the
    part is joined), app/globals.css, lib/library.ts (listSavedPages also returns the
    page's pick and place in it, each document's source entry, and its saved text only
    when that entry holds no recorded continuity), lib/continuity.ts (section 5:
    continuityOf, questionsFor) and 11 more checks in lib/continuity.test.mjs.
  - pnpm typecheck, pnpm test (146 checks) and pnpm build pass. Not run: the interface in
    a browser, signed in. That is Roger's check under Verification.
  - No model call, no new route, no schema change. The question is worked out on the
    server each time the list is shown, from what is stored.
  - A joined document's parts are never asked about; a first part that itself looks like
    the rest of something is separated first (the join route refuses it otherwise).
  - Wording beyond the plan: with more than two parts the button is "Take this page out"
    (it takes one part out and the others stay joined); a later part's line is "Part of
    '<title>', which spans N pages."; after a step the row says "Kept separate.",
    "Separated. Each page is on its own again." or "Taken out. The other pages are still
    joined."
  - Buttons: "Join them" is tonal and "Keep separate" text, like the other actions on a
    card (no filled button on the cards).
  - After a step, focus goes to the document's own link on that row.
  - Reviewed once: blocker, fixed. What a row said after a step ("Joined…", Undo, or
    nothing at all) stayed when the same document was changed from another row, so a row
    could say the opposite of what was true. The row now keeps that only while the list
    still shows what the step led to. The fix passes typecheck and build; it was not
    reviewed again (one pass) and not tried in a browser.
  - Also fixed from that review: the saved text is sent whenever the entry lacks either
    flag as a boolean; step 11 of the check script carries the list query as it is now.
- The psql checks for change 3 are in the repo: apps/heirloom/sql/checks/006_document_parts.sql
  (how to run it is in its header; local database only). Step 11 was edited for change 4
  and the script has not been run since.
- Change 3 is committed (eae5c08): sql/006_document_parts.sql
  (approved with two added checks: places count from 1; only the first part points at
  itself), joinDocuments, separateDocument, markStandalone and takeOutOfDocument in
  lib/library.ts, the three routes under app/api/library/documents/[id]/, the link in the
  list, and saidStandalone in lib/continuity.ts. pnpm typecheck, pnpm build and pnpm test
  pass.
  - 006 has been run, locally and in Neon (Roger, 2026-12-31).
  - The rolled-back psql checks under Verification were run against the local database
    with made-up rows, the statements typed out by hand from lib/library.ts, and all gave
    the expected result: join sets the link and changes nothing else in either row;
    another owner finds no rows and changes none; a third part takes place 3; a join onto
    a part that already has one after it is refused by the unique index (23505); the three
    checks and the foreign key refuse the rows they should; taking out the middle part
    closes the gap; deleting the first part re-points the rest; separating one of two
    leaves both on their own and untouched; "keep separate" adds one key; a same-page merge
    drops what the read found and keeps position and standalone; the list query runs.
    Nothing was left behind after the rollback.
  - Not run: the functions themselves through the app, and the two-tab case (a join in
    one tab while another separates), which needs two sessions and committed rows.
  - This code needs 006 to have been run: without the two columns "My recipes" cannot
    load, and every delete, every save after a same-page merge, join and separate answers
    "try again".
  - A join refuses, as the rest, any part already in a joined document, its first part
    included (Roger, 2026-12-31). It is separated first.
  - A join also refuses two parts on the same page.
  - Only the two rows being joined are locked. A second join onto the same earlier part,
    or onto a part that is not the last of its document, is refused by the unique index.
  - Reviewed once: blocker, fixed. A join committing while a separate or delete on the
    same document waited for a lock could strand the new part. Taking a part out now
    reads the document's parts again after locking, until two reads agree, so a part
    joined meanwhile is seen and renumbered; it copes with no part left; and both
    functions lock with "for no key update", so a join's foreign-key check no longer
    deadlocks with a take-out. The fix was traced by hand, not run against a database
    and not reviewed again (the reviewer's rule is one pass).
  - After a same-page merge the kept document keeps `standalone` (the visitor's answer)
    and drops only what the read found.
  - Renumbering after a part is taken out updates one row at a time, lowest place first
    (Roger, 2026-12-31).
  - Separating takes one part out. With two parts both are on their own again; with more,
    the others stay joined in order.
  - A same-page merge drops the continuity keys of the document the other was merged
    into, so the saved text decides from then on (Roger, 2026-12-31). A document that goes
    in a merge is taken out of any joined document first.
  - The core's prompt takes the title field's name from the template (Roger, 2026-12-31).
    The prompt text changed slightly, so a made-up page should be read once more.
  - "Keep separate" on a page read before change 2 is one key in an entry with no other
    keys: saidStandalone reads it, beside continuityFromText.
- Change 2 (committed, 1db384a): lib/transcribe.ts (the
  { page, documents } answer, the core's prompt paragraph, the shape check),
  lib/continuity.ts (reading the answer, the keys kept in source and read back, the length
  cap on plain and readPageNumber that was "Later" 1), lib/library.ts (saveReadRecipes
  keeps the keys in source), the read route, and the boolean schema type.
  - Each entry under "documents" is { document, startsMidway, endsCutOff, startMarker?,
    endMarker? }: the template's own shape sits untouched under "document".
  - Titles and markers: a title that is nothing but a marker is left empty and the marker
    goes in startMarker (section 1). A title with words of its own is kept whole, marker
    included, and the marker is also copied to startMarker (titles stay as written). A
    marker at the end stays in the text and is also copied to endMarker.
  - In source, starts_midway and ends_cut_off are always written for a newly read page, so
    their presence says continuity was recorded; the other keys only when there is
    something to say. A document inserted later by auto-save (after undoing a same-page
    merge) has no keys and is treated like a page read before change 2.

Later (minor points left by the third review of change 1; not fixed, by Roger's decision)

1. (Moved into change 2: the length cap on plain and readPageNumber.)
2. "Tarte au sucre (2) (suite)" compares as "Tarte au sucre (2)": a page reference before
   the marker is not dropped. "(suite) (2)" works.
3. Any number in closing brackets is taken as a page reference when comparing: "Gateau
   (1972)" compares as "Gateau", "Biscuits (24)" as "Biscuits". No cap at 999 as in
   readPageNumber.
4. A title that is only an onward marker ("Over", "T.S.V.P.") compares as "", so it counts
   as no title, and a page number above 1 alone then asks the question.
5. startMarker loses a closing full stop when it comes from a title ("Cont." gives
   "Cont"), through documentTitle. Computed only, never saved.
6. An old page titled "Tarte au sucre (2)" is never asked about: pages read before change
   2 have no stored page number, and dropping the page reference is for comparing only.
   Intended for now (Roger, 2026-12-31).
7. A page reference is not dropped from a title that is over 200 characters only because
   of surrounding spaces. One comment line in continuity.ts is over-long.
8. "Makes 12 (see page 4)" as a last line reads as cut off; so does a bare "cont" or "Over".
9. Comments in lib/continuity.ts use recipe examples; no identifier or logic does.
10. Marker gaps from the second review: "See p. 4", "Turn over", "Please turn over",
    "Tournez s.v.p.", "see back", "Suite: tarte au sucre", "(suite) Tarte". Titles read as
    a marker: "Suite 16", "Cont 2", "Sugar, cont".
11. readPageNumber reads dates and fractions as page numbers ("12 mars", "1/2 cup"). Fine
    only while it is given nothing but the model's page-number field.
12. In one pick, a far page numbered 1 can be the clear match for an untitled page 2;
    nothing requires nearness. Several two-sided cards in one pick give no clear match.
13. (Change 3) An auto-save after a same-page merge can deadlock with a delete or separate
    on another page of the same joined document. Postgres stops one of the two; the rows
    stay consistent and the visitor is asked to try again. No retry is made for them.
14. (Done in change 4: saidStandalone is called by continuityOf.)
15. (Change 4) If a step goes through but the list cannot be read again (offline just
    then), that row's controls stay put away until the page is reloaded.
16. (Change 4) Pages offered in the chooser, and "The other part:", are named by their own
    title: several untitled ones read the same to a screen reader (the pictures are
    decorative), and a later part of a joined document is not named by its document.
17. (Change 4) A later part of a joined document is compared by its own title, often
    empty, so "same title" never counts for it as a page to follow.
18. (Change 4) "These appear to be two parts of one <noun>" is also the wording when the
    other document already spans two or more pages.
19. (Change 4) Sizes with no token in globals.css: 3rem by 4rem (small picture), 7rem
    (a page in the chooser), 1px borders.
- The boolean schema type was added in change 2, where it is first used.
- sql/006_document_parts.sql was written in change 3.

Decisions (all settled)

1. Schema change: two columns on recipes, in sql/006_document_parts.sql (see "Where
   things are stored").
2. No model call for matching in this version. Page numbers, dates, the flags from reading
   and upload order should settle most cases, and the visitor always confirms. The optional
   text-only call is described under "Matching" with its size; I could not reach the pricing
   docs from this session, so the price per call is not in this plan and I won't quote one
   from memory.
3. The prompt changes; the model does not. Each read asks for a few more small fields.
4. A marker found on a newly read page is shown on that page's keepsake, as written, in a
   small line above the part it belongs to. That is one small addition to the keepsake frame
   (core, not the recipe layout). Say if you'd rather keep it stored but not shown.
5. The question appears on the page's card in My recipes, not on the keepsake screen.

How it works

1. Detection when a page is read (core + template words)

- lib/transcribe.ts always asks for one object: { page, documents }. The core adds its own
  fields around the template's schema; the template's schema, parse and prompt rules are used
  as they are.
  - page: number and of (a page number or "page 2 of 3", as written on the paper) and
    date (a date as written), each optional.
  - per document: startsMidway (begins in the middle of a document), endsCutOff (stops
    before its end), startMarker and endMarker (a continuation marker, exactly as written).
- The core adds one paragraph to the prompt, built from the markers: a marker is never a title;
  it goes in startMarker / endMarker exactly as written; a part with no title of its own
  keeps an empty title.
- Markers: a short list for any document in lib/continuity.ts (continued, cont'd, à suivre …)
  plus the template's own, by language, in a new optional field on Template:
  continuation: { markers?: { en: [...] }, onward?: { fr: [...] } }. The general words
  (suite, cont'd, see over, T.S.V.P. …) are in the common list; the recipe adds only
  "see page" / "voir page"; a letter template would add only words of its own.
- FieldSchema gains { type: "boolean" } (core type, used only by the core's own fields).
- The answer's new parts are shape-checked by the core like everything else from the model.

2. Pages already read (no re-reading)

Worked out from the saved text whenever it is needed, never written back:
- continuation: the title is nothing but a marker (ignoring case, accents, brackets and a full
  stop), or ends with one set apart ("Tarte au sucre (suite)"). A missing title alone is
  not a sign;
- continues: the last written line of the document (last line of its last block, or of its
  long text) is nothing but a marker, or closes with one in brackets.
  The saved text is not touched: "(SUITE)" stays where it is on that page's keepsake.

3. Matching (lib/continuity.ts, pure functions, template-agnostic)

For a continuation, candidates are the visitor's other documents of the same template that are
the last on their page and not already continued. Ranked by, in order:
1. page numbers on the paper: the candidate's page is the one just before (and "of" agrees);
2. the same date as written;
3. the text: the candidate ends cut off or with a marker, this one starts mid-way or with one;
4. upload order: the page just before it in the same pick, then the nearest in time.

Clear match = exactly one candidate with rule 1, or with rules 3 and 4 together (cut off,
and the page just before it in the same pick). Anything else is a choice among the best five.

Optional model call (not in this version): one text-only request with the first lines of the
continuation and the last lines of up to five candidates, asking which follows on. Roughly 800
tokens in and 50 out per question, on the cheapest model. It would need its own server-side
cap, and the model is your choice.

4. Interface (My recipes, on the continuation page's card)

- Clear match: "These appear to be two parts of one recipe." [Join them] [Keep separate], with
  the other page's thumbnail and title. "recipe" is the template's own noun.
- Otherwise: "This looks like the rest of a page. Which one?" with the candidates' thumbnails
  (each a button, best guess first) and "None of these".
- After joining: "Joined. '<title>' now spans 2 pages." with Undo (role="status").
- A joined document always shows "Spans 2 pages" and "Separate them" on its cards, so the join
  can be undone at any time, not only right after.
- "Keep separate" and "None of these" are remembered, so the question is not asked again.
- Thumbnails come from the existing owner-only image route. Every control is a real button.

5. Joining and undoing

- Every part stays its own row with its own source, text, title and id. Joining B's part onto
  A's sets the link: A gets part_of = A.id, part_order = 1 (if it had none), B gets
  part_of = A.id, part_order = 2. Nothing else in either row changes.
- Each page's keepsake shows its own part, editable as today; auto-save is per row, unchanged.
- The document's title, where the whole document is named, is its first part's title.
- Undo clears B's link (and A's, if A is then alone). No row is deleted or rebuilt, so the
  parts are exactly as they were, with any edits made since.
- More than two pages: a third part gets part_order = 3; parts are listed in that order.
- Delete stays per row. Deleting a part closes the gap in the order; deleting the first part
  makes the next one first (the others are re-pointed in the same transaction, before the
  delete, because part_of has no cascade). A part left alone loses its link.
- The same-page "merge" control is off for a part of a joined document, with a line saying to
  separate it first, so an auto-save can never fold a linked row away.

Where things are stored (no new table, no rename)

- recipes.source (already "the pages a document came from, and its place on each"): its
  entry may also carry starts_midway, ends_cut_off, start_marker, end_marker,
  page_number, page_of, page_date, and standalone (the visitor said keep separate).
  The auto-save already rewrites only an entry's position and keeps its other keys.
- recipes.fields is not changed by joining.
- Two new columns, sql/006_document_parts.sql:

-- Continued documents: one document written over several pages.
-- Every part stays its own row. Joining links them; separating clears the link.
--   part_of     the id of the document's first part; null for a document that is not joined.
--               The first part points at itself.
--   part_order  this part's place in the document, from 1; null when part_of is null.
-- No cascade: a first part cannot be deleted while others point at it. The app moves the
-- link to the next part first, in the same transaction.
-- Run once, locally and in Neon (paste into the SQL editor there):
--   docker compose exec -T db psql -U keepsake -d keepsake < apps/heirloom/sql/006_document_parts.sql

alter table recipes add column if not exists part_of uuid references recipes (id);
alter table recipes add column if not exists part_order integer;

-- Both set, or neither.
alter table recipes add constraint recipes_part_link
  check ((part_of is null) = (part_order is null));

-- Places count from 1.
alter table recipes add constraint recipes_part_order_from_one
  check (part_order >= 1);

-- The first part, and only the first part, points at itself.
alter table recipes add constraint recipes_part_first
  check ((part_of = id) = (part_order = 1));

-- "The parts of this document, in order."
create unique index if not exists recipes_part_of on recipes (part_of, part_order) where part_of is not null;

- The list groups parts under the first: each page's card still lists its own part, and a
  joined part says which document it belongs to and how many pages that spans.

Files

New
- lib/continuity.ts: the common markers, marker matching, detection from saved text, ranking.
- app/api/library/documents/[id]/join/route.ts, …/separate/route.ts, …/standalone/route.ts:
  owner-checked, 404 for not-yours, same pattern as the existing library routes.
- app/recipes/continuation.tsx (client): the question, the chooser, the joined line with Undo.

Changed
- lib/templates/types.ts (continuation, boolean schema), lib/templates/recipe.ts (its markers).
- lib/transcribe.ts (the wrapper object, the prompt paragraph, the shape check).
- sql/006_document_parts.sql (new, above).
- lib/library.ts: saveReadRecipes stores the flags; joinDocuments, separateDocument,
  markStandalone (each sets or clears the link, or one key in source); the list returns each
  row's link; delete keeps the order whole. Load and auto-save are unchanged: they are per row.
- app/recipes/page.tsx, library.tsx, delete-recipe.tsx.
- app/keepsake-screen.tsx: the marker line, "Spans N pages", merge control off for a joined
  document. app/globals.css: the chooser, on M3 tokens.

Not touched: table and screen names, the recipe layout, the model, the caps.

Order of work (one change at a time, stop for your commit after each)

1. lib/continuity.ts and the template field: markers, detection from saved text, ranking.
   Pure code, with a made-up-data test. No behaviour change.
2. Reading: the wrapper, the prompt, flags saved in source. Old pages unaffected.
3. Storage: 006_document_parts.sql (Roger runs it), join, separate, standalone in
   lib/library.ts and the three routes; the list returns the link; delete keeps the order whole.
4. Interface on My recipes: the question, the chooser, the joined line and Undo.
5. Keepsake: marker line, "Spans N pages", merge control off for joined documents.

Verification

- pnpm typecheck and pnpm build after every change.
- Change 1: a node test with made-up documents in English and French: marker titles, no-title
  documents, page numbers, the ranking order, the clear-match rule.
- Change 3: every new statement in a rolled-back psql transaction with made-up rows: join
  sets the link, separate clears it and leaves both rows untouched, other owner gets nothing,
  deleting the first part re-points the rest, deleting a middle part closes the gap.
- Yours, signed in, with made-up pages: read a two-page document and see the question; join,
  open each page, edit each part, Undo and compare; "Keep separate" is remembered; an old
  "(SUITE)" page is offered without being re-read; free_pages unchanged by joining.
