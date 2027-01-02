# Heirloom phase 2: phone capture

## Context

Heirloom's direction is "collect on the phone, curate on desktop". Phase 1 made the library
come first: a photo is kept, then read, with nothing to press. But on a phone, My recipes is
still the desktop screen squeezed narrow: a small file input at the top, and cards carrying
delete, join and edit tools nobody wants while standing over a box of recipe cards.

This phase makes the phone a capture tool: a big camera button in thumb reach, snap after
snap, each photo kept and read on its own, and a plain read view when a page is tapped.
Desktop keeps everything it has. The first win stays the same: seeing the page kept and
read, with no decisions before it.

`git status` was clean at 5cbe130 when this plan was written.

## Decisions (Roger, 2026-12-31)

- The two buttons sit in a bar fixed at the bottom of the phone screen; pages scroll above it.
- On the phone, cards keep "Try reading again", "Remove", "Dismiss", "Add it again" and
  "Open it". Delete, the join question, "Separate them" and all editing are desktop only.
- While photos are on their way, a line says so, and a tap on a link is held with
  "Leave anyway". On the phone **and on desktop**.

## Approved 2026-12-31, with two changes pulled in from Later

1. Photos on their way show their own thumbnail (`makeCopies` already makes it), not a grey
   box, on phone and desktop. On a phone, seeing the snap appear is the first win.
2. Camera snaps taken during one visit to My recipes share one batch, in the order taken,
   so a card's front and back count as "next page in the same pick" for continued
   documents. This is change E.

So desktop changes in three agreed ways only: the line and held tap, the thumbnail of a
photo on its way, and nothing else.

## How it works

### Phone or desktop: by width, in CSS only

- "Phone" is `@media screen and (max-width: 44rem)`, the narrow breakpoint `globals.css`
  already uses for the keepsake. No user-agent sniffing, no JavaScript check, so nothing
  flickers when the page loads.
- Two helper classes in `globals.css`: `.phone-only` and `.desktop-only` (`display: none`
  on the other side). Hidden this way, a control is also out of the tab order and unseen by
  screen readers.
- One `Library` component and one queue serve both. Only what is shown differs.

### The capture bar (`app/recipes/library.tsx`, phone only)

- Fixed to the bottom of the screen. `main` gets bottom padding on the phone so the last
  card is never under it.
- **Take a photo** (big, the main action): `<input type="file" accept="image/*"
  capture="environment">`, one photo, opens the back camera directly.
- **Choose photos** (tonal, second): `<input type="file" accept="image/*" multiple>`, the
  photo library, several at once.
- Both are real `<label>` + `<input>` pairs, the input visually hidden but focusable, the
  label drawn as the button with the focus ring (`input:focus-visible + label`).
- Both call the existing `handlePick`. So every photo goes through the phase 1 pipeline
  untouched: `hashFile` and `makeCopies` (`lib/photo-copies.ts`), the duplicates check, the
  upload (`POST /api/library/pages`), the read (`POST /api/library/pages/[id]/read`).
  Nothing to press. No new model call path, caps as they are.
- The camera hands the photo back to the page and the bar is still there: snap, snap, snap.
  A photo taken while another is uploading joins the queue, as a second pick does today.
- The desktop "Add photos" label, hint and input are `.desktop-only`; they are unchanged.
- The gentle notice (`role="status"`: the Heirloom is full, the day's reading has run out,
  please sign in again) and the `aria-live` announcement ("Adding 3 photos.", "All done.")
  live in that section today. They move out of it, to where both sides show them: same
  place on desktop, inside the capture bar on the phone. A phone must never lose a photo
  without a word.
- The big button is a new component, our own CSS on tokens: an M3 extended FAB
  (`.capture-button`): `primary-container` with `on-primary-container`, corner `large`,
  elevation level 3, and one new token in the `globals.css` token block,
  `--md-comp-extended-fab-container-height: 3.5rem` (M3's 56dp). The bar itself is
  `surface-container` with `on-surface`. Light and dark both.

### The list on the phone (same cards, fewer things on them)

- Order as today: photos on their way on top, in the order taken; then every kept page,
  newest first.
- Status, in the words already there: "Waiting its turn", "Getting ready…", "Uploading…",
  "Reading…", "Waiting to be read", "Needs a look". One new word, phone only: a read page
  says **Ready** above its titles.
- Wrapped in `.desktop-only`: `DeleteRecipe`, `Continuation` (the join question) and
  `JoinedControls` ("Separate them", Undo). A joined document still shows as its one card.
- Each title is two links, one shown per side: the desktop link as today
  (`/recipes/{id}`, keeping its `id` for focus), and a `.phone-only` link to the read view
  (`/recipes/{id}/read`). On the phone the page's picture is a link to the read view too
  (first document on the page), so "tap the page" works. The picture has no words, so that
  link is for touch only (`aria-hidden`, `tabindex="-1"`): keyboard and screen readers use
  the title link beside it. The `document-…` and `joined-…` ids stay on the desktop links;
  only desktop-only controls move focus to them.
- Camera photos all arrive named "image.jpg" on iOS, so on the phone the file name of a
  photo on its way is hidden; its picture and status are what matter.

### The picture of a photo on its way (phone and desktop; amendment 1)

- `makeCopies` returns the thumbnail copy with the others. Once a photo's copies are made
  ("Uploading…" onwards, and for "kept" until the list shows its page), its card shows that
  thumbnail through an object URL. Before that ("Waiting its turn", "Getting ready…") the
  box stays empty: opening every queued photo early would cost a phone its memory.
- A photo that is skipped, already kept or not kept shows its thumbnail if it got that far.
- Each object URL is revoked when its card leaves the list, and all of them when the page
  is left. Decorative (`alt=""`): the status beside it says what it is.

### The read view (`/recipes/[id]/read`, new)

- A server page, no editing code sent to the phone. It loads exactly what
  `app/recipes/[id]/page.tsx` loads, with the same owner checks: `loadJoinedDocument` and
  `loadRecipePage` (`lib/library.ts`). Signed out: the gate (`SignIn` with `keptNoun`).
  Not the visitor's or not there: back to `/recipes`, same answer either way.
- Shows the original picture (every page, for a joined document) as plain `<img>` from the
  owner-checked image route, then each document on the page in reading order, not edited,
  on the keepsake's paper (`.keepsake` classes). The documents keep their order; the one
  tapped is reached by a `#` anchor, not by reordering.
- **Written and added stay apart**, as on the keepsake: the static pieces put `data-added`
  on anything the visitor added, under the same rules as `FieldText`, `FieldHeading` and
  the sections (origin, blend, unwritten fields, changed headings via `displayHeading`),
  and the article carries `keepsake-additions-marked`. A title's single closing full stop
  is not shown, as on the keepsake. `[illegible]` is marked as it is there.
- New `app/read-view.tsx`, a server component: static `Text`, `List`, `Sections` and
  `Heading` pieces handed to the template's own `Layout` (`LayoutProps`,
  `lib/templates/types.ts`), so every template gets a read view for free. The editable
  pieces find their document through React context, which a server component does not
  have, so the static pieces are made per document, as closures over it.
- It reuses what has no client code: `fromSavedFields`, `asSections`, `asLines`,
  `fieldIsEmpty`, `documentTitle`, `wordFor` and the heading rules in `lib/review.ts`,
  `lib/illegible-text.tsx`, and for joined documents `composeParts` in `lib/joined.ts` with
  `allMarkers` from `lib/continuity.ts`. It does not use `toSavedPage`, `PageGallery` or
  `PageZoom`: those are in client files. The few lines of `toSavedPage` it needs are
  written again on the server side.
- Template-agnostic: the code says "document", and the gate's line and the "can't be
  opened right now" line take the template's noun.
- No sidebar, no merge, no move, no layout picker, no inputs.
- One line under it, phone only: "To fix anything or print a keepsake, open Heirloom on a
  computer." On desktop widths the same spot holds a link, "Edit this page"
  (`/recipes/{id}`).
- `/recipes/{id}` itself is not changed. A phone that lands there (an old link, "Open it"
  on a duplicate) gets today's screen.

### Leaving while photos are on their way (phone and desktop)

- "On their way" is what `useLeaveWarning` already watches: queued, getting ready or
  uploading. Pages only being read are safe: the server has them.
- While any are, a line shows (in the capture bar on the phone, under "Add photos" on
  desktop): "3 photos are still on their way. Keep this page open until they're kept."
  ("1 photo is still on its way.")
- New `useHoldLinks(active)` beside `useLeaveWarning` in `app/use-auto-save.ts`: while
  active, a click on any link in the page (cards, app bar) does not leave. The line takes
  focus, is announced, and gains a text button, **Leave anyway**, which goes where the tap
  was going. When the photos are kept, the line goes away.
- It listens in the capture phase, so Next's `<Link>` sees the click already refused and
  does not navigate. Clicks that open a new tab (modifier keys, middle button,
  `target="_blank"`) are left alone: they do not leave this page. "Leave anyway" uses
  `router.push`.
- "Open it" on an already-kept photo dismisses its card when clicked today. It will
  dismiss only when the tap really leaves.
- The browser's own warning on closing or reloading the tab stays (it cannot carry our
  words, and phones often skip it, which is why the line is always visible).

### Camera snaps share one batch (amendment 2)

- Today each pick is one batch on the server (`batches` in `library.tsx`: pick → the
  server's batch id, sent with each later photo of that pick), and continued documents
  use "same pick" and "next page in the pick" (`lib/continuity.ts`).
- Every photo from **Take a photo** during one visit to My recipes (until the page is
  left or reloaded) belongs to one pick, in the order taken. So the back of a card,
  photographed right after its front, is the next page in the same pick.
- **Choose photos** is unchanged: each choosing is its own pick.
- Before writing it: read how the server places a page within a batch and whether a batch
  has a size limit (`keepPage` in `lib/library.ts`, `app/api/library/pages/route.ts`). If
  this needs anything on the server beyond what a long pick already does, stop and show
  Roger first; a schema change is not expected.

## Changes (one at a time; typecheck, then the reviewer, after each)

### Change A: the read view
1. Read the Next.js guides for pages and server components first (`AGENTS.md`).
2. `app/read-view.tsx` (new): the static pieces and the document list.
3. `app/recipes/[id]/read/page.tsx` (new): load, owner-check, render.
4. `globals.css`: `.phone-only`, `.desktop-only`; any `.keepsake` rule the static pieces need.
5. Nothing links to it yet; it is opened by typing its address.

### Change B: the capture bar
1. `globals.css`: the FAB height token, `.capture-bar`, `.capture-button`, phone padding on `main`.
2. `app/recipes/library.tsx`: the bar with its two inputs; the "Add photos" label, hint
   and input become `.desktop-only`; the notice and the announcement move out so both
   sides show them.

### Change C: the cards
1. `app/recipes/library.tsx`: `.desktop-only` around delete, the join question and the
   joined controls; the phone links to the read view; the picture as a link; "Ready";
   the file name hidden on the phone.
2. `app/recipes/library.tsx`: the thumbnail of a photo on its way, with its object URL
   made and revoked (phone and desktop).
3. `globals.css`: card rules for the phone (touch-size targets, spacing).

### Change D: the gentle line and the held tap
**Waits for phase 3** (Roger, 2027-01-01; `docs/plans/background-reading.md`, branch
`background-reading`). Once uploads enqueue their own read, leaving only matters while
photos are still uploading, so D needs just the held tap and the line for that case.
1. `app/use-auto-save.ts`: `useHoldLinks`.
2. `app/recipes/library.tsx`: the line, its count, "Leave anyway", focus and announcement.

### Change E: camera snaps share one batch
1. Read the server's batch handling (see above); stop and ask if it does not fit.
2. `app/recipes/library.tsx`: one pick for the camera input per visit.
3. A made-up-data check that two snaps in a row are "next page in the same pick".

## Checks

- `pnpm typecheck`, `pnpm test`, `pnpm build` after each change.
- In a desktop browser at 390px wide and at full width, light and dark, keyboard only:
  1. Full width: My recipes and `/recipes/{id}` look and behave exactly as before, apart
     from the line and held tap of change D and the thumbnail of a photo on its way.
  2. 390px: the bar is fixed at the bottom; the last card clears it; no delete, join
     question or "Separate them"; "Try reading again", "Remove" and "Dismiss" are there.
  3. Tapping a title or picture opens the read view: picture, every document, no inputs,
     `[illegible]` shown as on the keepsake. A joined document shows all its pages. A
     made-up document with an added note, a changed heading and a title ending in a full
     stop shows them as the keepsake does (added ink, the changed heading, no full stop).
  3b. 390px, with the made-up account's saved-page limit reached: "Choose photos" shows the
     gentle notice in the bar; nothing disappears silently.
  4. The read view of another account's id, or a made-up id, goes back to `/recipes`.
     Signed out, it shows the gate.
  5. "Choose photos" with several made-up pages: each is kept and read in turn, statuses
     change, each shows its own picture once it is uploading, the list updates, nothing to press.
  6. While they upload: the line shows with the right count; tapping a card is held;
     "Leave anyway" leaves; when the photos are kept the line goes.
- On a real phone (Roger; the camera cannot be driven from here), over the local network
  with `APP_URL` set to the address the phone opens:
  7. "Take a photo" opens the back camera directly; after "Use Photo" the page is back,
     the photo is on its way with its picture, and the button is ready for the next one.
     Three in a row.
  8. Front then back of a made-up card with "see over": the join question on desktop
     names the front as the clear match (change E).
  9. iPhone Safari and Android Chrome if both are to hand.
- Made-up pages only, never real family pages.

## Later

- On an iPhone short of memory, the browser can reload the page while the camera is open;
  photos not yet sent are then lost. Each photo starts uploading as soon as it is taken,
  so at most the ones still queued are at risk. A reload also starts a new camera batch.
- A locked phone stops uploads until it is unlocked. A screen wake lock would help; it
  needs no dependency, but is its own change.
- From the review of change A (the read view):
  - The originals have no reserved height and later ones load lazily, so a link to one
    document on a page of several can land a little off once the pictures load. Matters
    from change C; look at it there.
  - Several untitled documents on one page are all named "Untitled recipe" for screen
    readers; the keepsake screen tells them apart ("Recipe 2").
  - `documentsOf` and `styleOf` in the read page repeat `toSavedPage`. A shared helper in
    `lib/` would stop them drifting; it means touching the desktop file.
  - A joined document's originals stack in one column if the read view is printed.
- From the review of change B (the capture bar):
  - A notice long enough to wrap makes the bar taller than the room left for it, so the
    last card is partly covered until the next pick clears the notice.
  - "Choose photos" is 2.5rem tall, under the 48px touch size. For change C, with the
    other touch targets.
  - On a phone, screen readers meet the name "Add photos" twice: the now-empty section
    and the bar.
- From the review of change C (the cards):
  - The touch size, 3rem (M3's 48dp), is written out three times in `globals.css`. A
    `--md-comp-*` token in the token block would be tidier.
  - After "Add it again", a card shows its earlier picture while it waits its turn.
  - The link to one document on a page of several is now live (`readHref`); the small
    drift once pictures load, noted under change A, is not yet dealt with.
- Set-aside pages are not read again. When a template for their kind exists (a letter
  template, say), a change is needed to read the pages whose `looks_like` is that kind,
  from the copies already kept: `claimPageForReading` does not claim `set_aside` today.
- A set-aside page counts toward the account's saved pages like any other.
- From the review of "pages of another kind":
  - True before this change too: a read that ends in "Needs a look" after the model call
    is refunded in full, global total included, so "Try reading again" on such a page is
    a paid call that counts against nothing.
- **Required before family sharing** (security audit, L3): the site sends no
  Content-Security-Policy and no frame protection. Add a policy, with `frame-ancestors
  'none'`; the one inline script (the theme) needs a hash or nonce. Its own change.
- From the security audit, M2: on Cloudflare the adapter (OpenNext, `converter: "edge"`)
  reads the whole request body before any route runs, so the upload route's byte count
  cannot stop an oversize body there; only Cloudflare's own request-size limit does. A
  real limit has to sit in front of the adapter (a Cloudflare rule, or a custom worker
  entry): deploy configuration, Roger's call.
- From the security audit, L2 (skipped by Roger): "really a JPEG" is its first three bytes.
- The held tap covers links, not "Sign out" (a button) or the browser's back button.
- No icon on the camera button: words only, as everywhere in the app.
- Reading with no page open at all still waits for Queues (as noted in `library.tsx`).

- From the review of the camera-style capture bar:
  - The round buttons' pressed look uses `:active` on a label; iOS Safari may not apply it without
    a touch listener. To be seen on a phone.
  - The branches `capture-bar` and `capture-bar-round` are recorded in this plan rather
    than in plans of their own.
  - Until the bar has told its height, the room kept for it is 5.5rem, which is short
    by the safe-area inset on phones where that is more than 0.5rem.
  - A browser without `color-mix` shows the pressed shrink but not the tint.

## Progress

- Plan written and reviewed 2026-12-31. The review found three blockers in the plan, all
  fixed in it: the notice and announcements stay visible on the phone; the read view keeps
  written and added apart; the read view's server-side limits are spelled out. Its minor
  points are folded in (link hold details, "Open it", the picture link, anchors, nouns).
- Approved by Roger 2026-12-31 with the two amendments above; plan updated to match.
- Change A is done, not yet committed: `app/read-view.tsx` and
  `app/recipes/[id]/read/page.tsx` (new), `.phone-only` / `.desktop-only` and the
  `.keepsake-read` rules in `globals.css`. typecheck, test and build passed; signed out,
  the address shows the gate. Not yet seen signed in, in a browser: check 3 (and 4) under
  Checks is Roger's to run, by typing `/recipes/{id}/read` for a made-up document.
  Reviewed: minor, no blockers. Fixed from it: an empty heading no longer leaves a gap;
  the phone/desktop rule works in older Safari. The rest is in Later.
- Raw values in change A: 1px and 3px border widths on the paper, as the print rules use.
- Change A committed (514f3ca); Roger tested the read view on his phone.
- Asked by Roger with "go with B" (2026-12-31), its own small change, not yet committed:
  the image route takes `?size=read` and sends the 1600px copy kept for reading
  (owner-checked like the rest; the original when a page has no such copy), and the read
  view uses it. Files: `app/api/library/pages/[id]/image/route.ts`,
  `app/recipes/[id]/read/page.tsx`. Reviewed: clean.
- Change B is done, not yet committed: the capture bar in `app/recipes/library.tsx`, its
  token and rules in `globals.css`. typecheck, test and build passed. Not seen in a
  browser or on a phone: checks 2, 3b and 7 are Roger's to run. Reviewed: minor, no
  blockers; one point fixed (a card reached by keyboard scrolls clear of the bar), the
  rest in Later.
- Raw value in change B: `z-index: 2` on the bar (no token for stacking).
- The size option and change B committed together (66a99ea).
- Change C (the cards) is done, not yet committed: `app/recipes/library.tsx` (curating
  tools desktop only, phone links and picture link to the read view, "Ready", the picture
  of a photo on its way), `globals.css` (`.curate-tools`, phone touch sizes),
  `lib/read-anchor.ts` (new; `readAnchor` moved out of `app/read-view.tsx`). typecheck,
  test and build passed. Not seen in a browser or on a phone: checks 1, 2, 3 and 5 are
  Roger's to run. Reviewed: minor, no blockers. Fixed from it: phone title links are
  finger-sized; no picture is made for a photo once the page has been left. Rest in Later.
- Raw value in change C: 3rem touch size (no token).
- Asked by Roger with "go with C" (2026-12-31): pages that hold no document of the
  template's kind say what they look like ("This looks like a letter…"). NOT started: it
  needs a schema change (`pages` has no `source` column, and the status check allows four
  values) and a decision on the free-page cap. SQL and question put to Roger; waiting.
- Change C committed and deployed (485a13c); Roger tested it on his phone.
- Roger's decisions on the addition (2026-12-31): a plain text column, `pages.looks_like`
  (not jsonb); `drop constraint if exists` for the status check; a set-aside read gives the
  page back to the person but still counts toward the global daily ceiling; its own change.
- "Pages of another kind" is done, not yet committed:
  - `sql/007_page_set_aside.sql`: `looks_like`, and status `set_aside`. Run on the local
    database (twice, to show it is safe to repeat). **Roger runs it in Neon before
    deploying this change**: the list reads `looks_like`.
  - `lib/pages.ts`: the kinds (letter, journal, list, photo, screen, other).
  - `lib/transcribe.ts`: the answer may hold no documents and a `looksLike`; one more
    paragraph in the prompt. A kind with its own template is never offered for that
    template's pages. The model is unchanged.
  - `lib/free-pages.ts`: `returnPageToPerson` moves the page from the person's row to
    `email:set-aside`, which the global total counts.
  - `lib/library.ts`: `setPageAside`; the list carries `looksLike`.
  - `app/api/library/pages/[id]/read/route.ts`: sets the page aside, answers `set_aside`.
  - `app/recipes/library.tsx`, `page.tsx`: the gentle line and Remove on the card (phone
    and desktop); no "Try reading again".
  - typecheck, test and build passed; the new statements were checked in a rolled-back
    transaction. **No page has been read with the new prompt**: a read is a paid model
    call, so that check is Roger's (a made-up letter, a screenshot, and a made-up recipe
    to see that recipes are still read as before).
  - Reviewed: blocker, one, fixed: the prompt could have set aside a page that is only
    part of a document (ingredients only, steps only), with no way back but Remove. The
    prompt now says such a page holds a document, and "when in doubt, it is one". Roger's
    paid check must include an ingredients-only page and a steps-only page. The cap, the
    route, the SQL and the status handling held up. Minor points are in Later or put to Roger.
  - Roger's answers after the review (2026-12-31), applied: a set-aside read keeps the
    network count (only the person's own count is given back); a photograph says "This
    looks like a photograph. It's kept safe." and only a screen says "This doesn't look
    like a family page."; journal and list say "It's kept safe." with no "soon" (letters
    keep it). typecheck and build passed after these.
- "Pages of another kind" committed and deployed (f77351f).
- Security audit, read-only, 2026-12-31 (before change D). Roger chose: fix M1, M2 and L1,
  each its own change; skip L2; L3 in Later as required before family sharing. Done, not
  yet committed, one file each:
  - M1, `lib/transcribe.ts`: the prompt now ends by saying all text in the photo is
    content, never a direction. Reviewed: minor; wording tightened after it. No page has
    been read with it: Roger's paid check (a made-up recipe; a page with a written
    instruction; worth adding a "cont'd" page, to see a marker-only title still stays out
    of the title, and that method steps are still filed as method).
  - M2, `app/api/library/pages/route.ts`: the body is counted as it is read and dropped
    past the limit. Reviewed: minor, and it found that this only stops a large body under
    `next dev` / `next start`; on Cloudflare the adapter has already buffered it (see
    Later). Not closed for production. No real upload has gone through the new path yet.
  - L1, `app/api/library/pages/[id]/image/route.ts`: `nosniff` on every answer the route
    builds. Reviewed: minor. Seen on a signed-out 404 on the dev server.
- Audit fixes committed (c8b28d4).
- 2027-01-01: phase 3 (background reading) goes before change D; D is narrowed as noted
  under "Change D" above. Next here: D, after phase 3.
- **Capture bar drawn like a phone's camera (2027-01-02, branch `capture-bar`, at Roger's
  request, not committed).** The shutter is centred: a solid circle in a ring, no words,
  named "Take a photo", drawing in a little when pressed. On its left a 3rem rounded
  square shows the last photo added (one on its way, else the newest kept page, else a
  picture mark) and opens "Choose photos". The bar tells the styles its height, so a
  notice in it no longer puts a row behind it. Checked: typecheck, tests, build. Not
  checked: any phone or browser. "Kept and read" and a duplicate notice by the bar came
  from a mockup, not the app: Roger said to ignore both, and the duplicate row stays
  as it is.
- **Capture bar changed again at Roger's request (2027-01-02, branch `capture-bar-round`,
  not committed):** the main
  button is a big filled circle with a camera mark (it opens the camera; named "Take a
  photo"); the last-photo square is gone, replaced by a smaller tonal circle with a
  photo-library mark (named "Choose photos"), centred between the bar's left edge and
  the camera button. Both draw in a little and tint when pressed. Checked: typecheck,
  tests, build. Not checked: any phone or browser.
