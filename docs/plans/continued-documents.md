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
- Change 5 was replaced on 2026-12-31 by "a joined document is one document", in four
  steps 5a to 5d (see "Change 5" below). Roger approved it, but the text he was shown did
  not yet have the six points the reviewer raised on the plan: my edit that settled them
  was blocked. They are in "Change 5" below, marked, and touch 5b and 5d only. To be read
  by Roger before 5b is built.
- Step 5d is written and waits for Roger's review and commit: a joined document prints
  whole, with every page's original, and each page can be printed on its own. With it,
  change 5 is fully written.
  - Whole document: the text once and every original, each whole, across the top of the
    sheet in every layout: two share a row, more go three to a row and wrap. What is
    flipped to or shown side by side on screen makes no difference.
  - "Print page N only" (one text button per page, in the sidebar): that page's original
    alone, and only the text saved from that page, under the document's title, with the
    same markers left out as in the whole view. [R6] as built: lib/joined.ts composeOnly
    returns a document with no plan; while the print dialog is open the screen is given
    that document and an onChange that does nothing, so it never reaches splitParts, the
    pages on screen or an auto-save. afterprint puts the whole document back.
  - Files: lib/joined.ts (composeOnly), lib/joined.test.mjs (9 more checks, 78 in all),
    app/recipes/[id]/joined-keepsake.tsx, app/keepsake-screen.tsx (printImage),
    app/page-gallery.tsx, app/globals.css (print rules only).
  - A page that is not joined prints exactly as before.
  - pnpm typecheck, pnpm test (146 and 78 checks) and pnpm build pass. Not run: print
    preview in a browser.
  - Value with no token: max-height 40vh for the originals when three or more print,
    beside the 60vh and 30vh already there.
  - Reviewed once: minor, no blockers. Its points are Later 39 to 42. Later 37 is gone
    with this step.
  - Fixed after Roger's test of 5d (2026-12-31): in the dark theme the print preview
    came out dark. Cause: the dark theme's color-scheme stayed on <html> in print while
    the print rules take the backgrounds off body and the keepsake, so the browser's own
    dark page showed behind the ink. It was there before 5d and for a single page too.
    Fix, in the print rules of globals.css: the colour scheme goes back to light, and
    html has no background. Checked with made-up pages printed to PDF in headless
    Chrome, dark theme: the whole joined document, one page alone and a page that is not
    joined were all dark before and are on white paper after. Not checked: Safari and
    Firefox. Reviewed once: clean; its small points are Later 43 and 44.
- Step 5c is committed (36c30d4) and tested by Roger. As written then: a joined document shows
  every page's original, one at a time (Previous page / Next page, "Page 2 of 3") or
  side by side in a row that scrolls sideways, each with its own zoom.
  - Files: app/page-gallery.tsx (new), app/page-zoom.tsx (a page name for its labels;
    the hint can be left out), app/keepsake-screen.tsx (imageUrl / imageName became
    images; "The original" or "The originals"), app/recipes/[id]/saved-keepsake.tsx,
    app/recipes/[id]/joined-keepsake.tsx, app/globals.css.
  - A single page shows and prints exactly as before. Print for several pages came
    with 5d.
  - pnpm typecheck, pnpm test (146 and 69 checks) and pnpm build pass. Not run: the
    screen in a browser.
  - Values with no token, all as already used on the keepsake page: font-size 0.85rem
    and var(--font-ui) on the "Side by side" label; the 3px outline with 2px offset.
  - Reviewed once: minor, no blockers. Its points are Later 35 to 38.
- Step 5b is committed (64a8603) and tested by Roger: one text, edits land on their own
  page and survive separate and rejoin. As written then: opening a joined document
  shows one title and one continuous text, saved back to each row. R1 to R6 were approved
  by Roger (2026-12-31) before it was built.
  - Files: lib/joined.ts (new: composeParts, splitParts), lib/joined.test.mjs (new, 67
    checks, run by pnpm test), app/recipes/[id]/joined-keepsake.tsx (new),
    app/recipes/[id]/page.tsx (any part's id opens the joined view), lib/library.ts
    (loadJoinedDocument; loadRecipePage also returns each document's part_of),
    app/recipes/[id]/saved-keepsake.tsx, app/keepsake-screen.tsx (a slot in the sidebar;
    no merge beside a part), app/recipes/continuation.tsx (the joined controls can wait),
    package.json (the test script).
  - pnpm typecheck, pnpm test (146 and 67 checks) and pnpm build pass. Not run: the
    screen in a browser, and the psql check under "Verification for change 5".
  - No schema change, no new route, no model call, no dependency.
  - How it differs from the plan's wording, all within R1 to R6:
    - The document on screen is the edited document itself, with a plan of where each
      piece is stored that follows each edit. It is not rebuilt from the parts after every
      edit: that would make a section jump while its label is being retyped. Reloading
      composes afresh, and may group the same text differently (Later 28).
    - R1 as built: the items whose parts never go back, in the order now shown, keep
      their rows (the longest such run). Reordering lines inside one page therefore never
      moves anything across. When two neighbours change places across the boundary,
      either could be the one that moved: the later page's line goes to the earlier page.
    - R5 as built: a marker line is hidden only when it is physically the last line of
      its part's last block (or the first of its first), and the part has a page after it
      (before it). Otherwise it is shown like any line.
    - R4 as built: a later title shown as a heading stays that part's title while it
      heads that part. Moved, it becomes an ordinary label in the row it now sits in and
      that part is left without a title; removed, the title is cleared.
    - R2 as built: if text moves from page A to B and then from B to A before either is
      saved, the first wait stands (Later 29).
    - "Merge with the ... above" is off when either of the two documents is a part.
    - "Separate them" in the sidebar reuses the card's control; it waits while changes
      are unsaved.
  - Reviewed once: blocker, fixed. A wait left from an earlier, already saved move came
    back to life when a later edit moved a line the other way, so the page giving the
    line was saved first. Waits are now dropped once their receiving page is saved. Also
    fixed from that review: a marker line given a block of its own got new ids on every
    edit, which saved its page each time (two more checks, 69 in all); and the merge line
    on the keepsake screen no longer names "My recipes". The fixes pass typecheck, test
    and build; not reviewed again (one pass). The reviewer ran 4,000 chains of random
    edits against lib/joined.ts and found no line lost, doubled or out of order, and no
    marker dropped. Its other points are Later 32 to 34.
- Step 5a is committed (16732be) and tested by Roger: one card per joined
  document on My recipes.
  - Files: app/recipes/page.tsx, library.tsx, continuation.tsx (the question, and the
    controls on the joined card), delete-recipe.tsx, app/globals.css. lib/ is untouched.
  - pnpm typecheck, pnpm test (146 checks) and pnpm build pass. Not run: the interface in
    a browser. That is Roger's check under "Verification for change 5".
  - Reviewed once: minor, no blockers. Its points are Later 23 to 27.
  - Until 5b is built, the joined card's title opens the first page's keepsake as before.
  - "Delete" on a page's last listed document deletes the page only if the page holds no
    other document at all, parts included.
  - "Joined." and "Undo" are on the joined card (the row that asked is gone once joined).
- Change 4 is committed (6048d4d) and tested by Roger: join, undo, separate, keep separate
  and two tabs work. It covered the question, the chooser,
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
20. (Change 5, from the review of its plan) Markers inside long text and at the end of a
    line with other words stay visible in the joined view. A bare "Over" or "cont" line
    is hidden there until Separate.
21. (Change 5) Clearing a one-line field shown from one part lets the next part's show.
    Long text shown from several parts takes one ink.
22. (Change 5) With more than two parts only the last page can be taken out from the card.
23. (5a) A page offered in the question that is a later part of a joined document is
    named by its own part title, which the list no longer shows anywhere.
24. (5a) The joined card's button has a fuller name for screen readers, which hides its
    working label "Separating…" from them.
25. (5a) "Joined." and "Undo" stay on the card until the page is reloaded, not only right
    after the join. Separating two documents in a row announces the same sentence, so the
    second may not be read out.
26. (5a) "Take the last page out" sends the last part this tab knows. If another tab added
    a page since, a middle page is taken out. No text is lost.
27. (5a) Sizes with no token: 6rem for the row of pictures on a joined card, and its 3 to
    4 picture shape.
28. (5b) Reloading a joined document can group the same text differently from how it
    stood while editing: a later part's first section that lost its label runs on into
    the section before it; a later title moved from the head of its part is an ordinary
    label; blocks added under a later title's heading come back as a section after it.
    No text is lost or changes row.
29. (5b) Text moved from page A to B and then from B to A within the save delay: only the
    first move is protected against a save that doesn't go through.
30. (5b) A later part's title is shown as a heading only in a template with a sections
    field. Clearing the first title when it carries a marker stores the marker alone.
31. (5b) The joined view shows only the joined document: other documents on its pages
    are reached from their own cards. They are still sent, unchanged, with each save.
32. (5b) Deleting page 1's notes together with the line break after them stores page
    2's notes in page 1's row. Merging the two notes can also hide page 2's closing
    marker line on the next open, since that page then no longer ends in notes.
33. (5b) The line shown when a joined document cannot be opened as one says "My recipes".
34. (5b) A part whose row names no page makes the joined document answer "can't be
    opened right now" each time, with no Separate on that screen (My recipes has it).
35. (5c) The page shown in the gallery is not brought back in range if the list of
    pages gets shorter while it is open. Cannot happen today: the pages are fixed per load.
36. (5c) Side by side, each page is half the column with no least width: small in the
    classic layout and on a phone, before zooming.
37. (5c) Settled by 5d: every original now prints under "The originals".
38. (5c) The label "Page shown" on the page count may be read in place of "Page 2 of
    3" by some screen readers; the "Page 2" line side by side repeats the zoom group's name.
39. (5d) If the browser never says the print dialog has closed, the screen stays on the
    one-page view, where typing does nothing, until a reload. Needs a way back and a
    check in mobile Safari.
40. (5d) Clicking "Print page N only" straight from an empty section just added can run
    that section's tidy-up against the print view: "Empty ... removed." is announced but
    the section stays.
41. (5d) With three or more pages the modern layout prints its originals taller (40vh)
    than with two (30vh).
42. (5d) Seven or more pages make the originals taller than one sheet, so they break
    across sheets; a single original has no rule of its own against being cut.
43. (print) The print rule that puts the colour scheme back to light wins over .dark
    only because it comes later in globals.css. A theme rule written as html.dark, or
    placed after the print rules, would bring dark print back.
44. (print) The comment in lib/themes.ts on adding a theme does not say that
    globals.css also needs a color-scheme line for it.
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
4. (Replaced 2026-12-31: in a joined document's reading view markers are hidden, and stay
   stored as written. See "Change 5".) Was: a marker found on a newly read page is shown on that page's keepsake, as written, in a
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

(As built in change 4. Change 5a replaces the lines about a joined document's cards: it
gets one card of its own. The question itself stays as described here.)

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
5. A joined document is one document (replaces "marker line, Spans N pages, merge control
   off"). Four steps, a stop for commit after each; see "Change 5" below.
   5a. My recipes: one card per joined document.
   5b. Opening it: one title, one continuous text, markers hidden, saved back to each row.
   5c. Images: all pages, flip between them or side by side.
   5d. Print: the whole document with all page images; "Print page N only".

Change 5: a joined document is one document (approved 2026-12-31)

Why: change 4 works, but joining changes nothing on screen: the parts are still separate
cards and separate keepsakes. To the visitor a joined document must be one document: one
card, one title, one continuous text, all its page images, one printed keepsake.
Behind the scenes nothing changes. Every part stays its own row, linked by part_of and
part_order. No schema change, no new dependency, no model call, no new route, no new cap.

Settled with Roger (2026-12-31)
- Four steps, 5a to 5d, a stop for review and commit after each.
- The joined card has no Delete. Separate first, then delete the page meant.
- A line or section moved past the point where one page's text ends and the next begins
  is saved in the row of the page it now sits in. Otherwise each line saves to the row it
  came from.

Lines marked [R1] to [R6] settle the reviewer's blockers on this plan. They were not in
the text Roger approved.

5a. My recipes: one card per joined document

- A joined document gets one card of its own: the thumbnails of its pages in part order
  (decorative, from the owner-only image route), its title (the first part's, linking to
  the first part's id), "N pages", and "Separate them" (two parts) or "Take the last page
  out" (more). "Undo" right after a join, as now.
- [R3] One page can hold two parts of one document (part 1 on page A, part 2 on page B,
  part 3 on page A: a join only refuses the same page for the two rows joined). So: one
  thumbnail per distinct page, and "N pages" counts distinct pages.
- Its parts are not listed anywhere else. A page whose only documents are parts has no
  card of its own. A page that also holds other documents keeps its card, listing only those.
- The joined card sits where its first part's page would be in the list.
- The join question stays on the card of the page that looks like the rest. After a join
  that row leaves and the joined card appears; focus goes to the joined card's title link
  and "Joined. '<title>' now spans N pages." is announced with Undo on that card. Undo
  sends the id of the part that was just joined, not "the last part" (another tab may
  have added one since).
- After Separate or Undo the pages are their own cards again; focus goes to the page heading.
- Files: app/recipes/page.tsx (group parts by part_of, in part_order), library.tsx (two
  kinds of card; the "just joined" notice is kept here, since the row that asked is gone
  after the refresh, and is dropped as soon as the list shows something else),
  continuation.tsx (the question, and a small control for the joined card),
  delete-recipe.tsx (the joined sentence goes: a joined part has no Delete), globals.css.
  lib/library.ts: no change expected.

5b. Opening it: one title, one continuous text

Loading
- lib/library.ts: loadJoinedDocument(ownerId, recipeId): if the recipe is a part, the ids
  of all parts in order (one owner-checked query), then the existing loadRecipePage once
  per distinct page. Read-only. Any part's id opens the joined view; a document that is
  not joined opens as today.
- [R3] Pages are keyed by page id everywhere: one state, one version and one auto-save
  per page, however many parts it holds.

Composing and splitting (new, pure, tested): lib/joined.ts
composeParts builds the one document shown; splitParts puts an edit back into the parts.
Template-agnostic, by field kind.
- Title (the first text field): the first part's. [R4] For a later part, one of two cases:
  1. Its title is empty, nothing but a marker, or the same as the first part's once
     markers are dropped (titleWithoutMarker, plain): the title is not shown, and the
     seam rule below applies.
  2. Its title names something else: it is shown, as written, as a heading of its own
     just before that part's sections (a label-only section, as mergeIntoPrevious does
     for a same-page merge). An edit to that heading is saved to that part's title field.
     The seam rule does not apply to that part: its sections follow as they are.
     Nothing written is hidden.
- sections: the parts' sections one after another. Seam rule: when a later part (case 1)
  starts with an unlabeled section, its blocks go into the previous part's last section;
  if its first block is the same kind as that section's last block, its lines carry on
  in that block (no second heading, numbering runs on). Its model suggestion is not offered.
- list: the parts' lines one after another.
- Other text fields: the first part that has one; an edit goes to that part.
- longText: the parts' texts one after another, a line break between. An edit goes to the
  part whose text it falls in (worked out from the unchanged start and end of the text);
  an edit that runs across two parts' texts puts the changed stretch in the earlier.
- Markers. Only the writer's own text is ever hidden (origin "written").
  - In the first part's title ("Tarte au sucre (voir au verso)"): the marker is not shown
    and is put back, exactly as it was, after whatever the visitor types. A later title
    that carries a marker is case 1 and is not shown at all.
  - A line that is nothing but a marker, as the last written line of a part ("T.S.V.P.")
    or the first written line of a later part: left out of what is shown.
  - [R5] Such a line is anchored: an end marker is always saved as the last line of its
    part, a start marker as the first, whatever the visitor adds, moves or removes around
    it. If its block or section is removed, or the part is emptied, the marker line is
    kept in its row in a block of the kind it was in. The visitor never deletes text they
    cannot see. Hidden lines are seen again after Separate, on the page's own keepsake.
  - Not hidden in this change (Later): a marker closing a line that has other words
    ("Cuire 30 min. (suite au verso)"), and markers inside long text such as notes.
- Splitting.
  - It starts from each part's stored value and replaces only what the edit changed, so
    everything not shown is kept as it was: the unoffered suggestion, a continuing
    section's own (empty) label, the ids and headings of blocks that were run together,
    later titles, hidden markers, white space in long text.
  - A part the edit did not touch is returned as the very same object, and a page none of
    whose documents changed as the very same list: auto-save compares by identity, so
    only pages that changed are saved.
  - [R1] Per field. Every section, block and line is remembered by id with the part it
    came from. The boundary between two parts is fixed by the items that did not move:
    the longest run of original items still in their original order keeps its rows. Only
    an item that was moved out of that order, or is new, takes the row of where it now
    sits: the row of the nearest unmoved item before it (or, at the very start, after
    it). So moving one page-2 line up into page 1 moves that one line to row 1 and
    nothing else.
  - A section or block that holds items of two parts is stored as two, the later one
    under the id, label and heading it had before, so composing again gives the same thing.
- unwritten, blended: per part, for the fields that part owns. Field headings (e.g.
  "Notes"): the first part's, saved there.
- Tests, lib/joined.test.mjs, made-up text, run by pnpm test:
  - compose then split with no edit returns every part as the same object, for 2 and 3
    parts, with and without a seam, with markers in titles and as lines, with a later
    title of its own, with two parts on one page;
  - an edit to one line changes only its part; a line added at the seam, before and after;
  - one line moved up across the seam: every other line keeps its row; the same moving
    down; a whole section moved across;
  - hidden markers: a line added after the last shown line of part 1 (marker still last);
    every shown line of the marker's block removed; that block removed; that section
    removed; the part emptied. The marker line is still in its row each time;
  - an edit to a later part's own title goes to that part's title; an edit to the first
    title keeps its marker.

The screen
- app/recipes/[id]/joined-keepsake.tsx (client): holds each page as today (all of the
  page's documents, so a save still sends every document of that page), shows
  KeepsakeScreen with the one composed document, and on change calls splitParts and
  updates the pages that changed.
- Auto-save per distinct page, through a small renderless component per page; the status
  line is the worst of them. The leave warning covers any page.
  - [R2] A move across the boundary changes two pages, saved by two requests (one
    transaction and one version per page). The page that receives text is saved first,
    and the page that gives it up is held back until that save has succeeded. If the
    second never happens the line is in both rows, never in neither.
  - [R2] A conflict on any page stops saving on every page of the document, with the one
    reload notice.
  - Layout: the view opens in the first part's stored layout and compares each page with
    its own stored layout, so opening changes nothing. A layout the visitor picks is
    saved to every page of the document.
- app/keepsake-screen.tsx: small, generic additions only: a line in the sidebar ("N
  pages, joined" with "Separate them" / "Take the last page out", waiting until nothing
  is unsaved), and no "Merge with the ... above" for a document that is a part, with a
  quiet line saying to separate it first. This also covers a page opened for another
  document that shares a page with a part.
- 5b shows the first page's image only; 5c brings the rest.

5c. Images: all pages

- app/page-gallery.tsx (client, new). One page: exactly today's PageZoom. Several: "Page 1
  of N" with Previous / Next (real buttons, the count in an <output>), and a "Side by
  side" checkbox that shows them all in a row that scrolls sideways, each in its own
  PageZoom. Keyboard works throughout.
- app/keepsake-screen.tsx: imageUrl / imageName become images; the caption is "The
  original" or "The originals". globals.css: the gallery, in --keepsake-* and --space-* only.

5d. Print

- Whole document (default): the composed text once, and every page image, each whole, in
  a row (2) or wrapping (3 or more). Flip and side-by-side do not affect print.
- "Print page N only": one button per page in the sidebar. Prints that page's image and
  only the text saved from that page, under the document's title.
- [R6] Render-only: while the print dialog is open the screen shows a second, read-only
  composition of that page's parts, which never reaches splitParts or the auto-save
  state; afterprint puts the full document back, as printing one document does today.

Verification for change 5 (Roger, signed in, made-up pages)
- 5a: join two pages: one card, two thumbnails, "2 pages"; the parts are no longer
  listed; Undo and "Separate them" bring both cards back; a page holding a part and
  another recipe still lists the other recipe; two tabs.
- 5b: open it from either part's old link: one title, text runs on with no second
  "Method" heading and numbering continuing; "(suite)" and "T.S.V.P." not shown; edit a
  line from page 1 and one from page 2, reload, separate, and check each edit is in its
  own page and the markers are still there; move a line across and check where it lands;
  two tabs give the reload notice.
- 5c: flip between pages, side by side, zoom each, keyboard only.
- 5d: print preview of the whole document (all images, text once) and of "page 2 only";
  light and dark themes print the same.
- psql: select id, part_of, part_order, title, fields from recipes, before and after
  opening and closing the joined view without editing: no row changed.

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
