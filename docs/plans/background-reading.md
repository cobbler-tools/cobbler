# Phase 3: reading as a background job (Cloudflare Queues)

Branch: `background-reading` (the first plan under the branch-per-plan rule).
Approved by Roger 2027-01-01. Reviewer verdict on the first draft: **blocker** (five
plan-level points); all five are fixed below, using Roger's four answers.

## Context

Today the browser drives reading: after each upload it calls
`POST /api/library/pages/[id]/read` and waits 20 to 40 seconds per page. If the phone is
locked or the tab closed, the pages stay "waiting" until the next visit. Phase 3 moves
the read to the server: the upload puts the page on a queue, a queue consumer reads it,
and the browser only uploads and watches the status. Someone can snap ten pages, put the
phone away, and find them read later. The next-visit pick-up stays, as a fallback only.

Phase 3 goes before phone capture change D (Roger, 2027-01-01): once uploads enqueue,
D only needs the held tap while photos are uploading.

## Roger's decisions (2027-01-01)

- One model call is cut off at **90 seconds, with no SDK retries**.
- When the day's reading is used up, the library page **reads today's count** (read-only)
  to show the existing line. No schema change.
- The account is on **Workers Paid**.
- The queue reads **2 pages at once**.
- If the `globalThis` token check does not work on `cf:preview`: stop and ask.

## How it works

1. **One read, two callers.** The body of the read route moves into `lib/read-page.ts`:
   `readKeptPage(ownerId, pageId, ipHash, who)`. Same steps, same order:
   `claimPageForReading` → `reservePage` → `getOriginal` → `transcribePage` →
   `saveReadRecipes` / `setPageAside` → `refundPage` / `returnPageToPerson` /
   `endReading`. Caps and refunds are the same code, not a copy. It returns one of:
   `ready`, `set_aside`, `needs_look`, `waiting` (why: `cap`, `busy-model`,
   `unavailable`), `reading` (someone else holds it), `done` (nothing to read: already
   ready, set aside, needing a look, or no model copy), `gone`. The existing route
   becomes a thin caller (session, then the words for each answer).
2. **The claim tells its cases apart, and the queue claims less.**
   `claimPageForReading` (`lib/library.ts`) gains `who: "person" | "queue"`:
   - person (the read route: "Try reading again" and the fallback): as today, claims
     `waiting`, `needs_look`, or a `reading` older than `READING_TIMEOUT`.
   - queue: claims only `waiting` or a timed-out `reading`. It never re-reads a page
     that says "Needs a look"; that is for the person pressing the button. So a delayed
     message cannot cause unasked, uncounted reads.
   - When nothing is claimed, one more select says which: `reading`, `done` or not found.
3. **A hard limit on the model call.** `lib/transcribe.ts`: the client is made with
   `timeout: 90_000` and `maxRetries: 0`, for both callers. 90 s is half of
   `READING_TIMEOUT` (3 minutes), so a page cannot be claimed again while its call is
   still running and be paid for twice. The read route's `maxDuration` goes from 60 to
   100 to match. The model, provider and prompt are unchanged.
4. **The consumer runs inside the same Worker.** A new `custom-worker.ts` becomes the
   Worker's `main` (the way OpenNext documents): it re-exports OpenNext's `fetch` and
   adds `queue(batch, env, ctx)`. For each message the queue handler calls OpenNext's
   own handler with a made-up request, `POST https://<APP_URL host>/api/internal/read-page`,
   whose route calls `readKeptPage(…, "queue")`. The read then runs in a normal Next
   request context, so `lib/db.ts` (Hyperdrive), `lib/originals.ts` (R2) and
   `process.env` work as they do now.
5. **The internal route cannot be called from outside. No new secret.**
   - The real guard is a token. For each call the queue handler makes a random token,
     adds it to a **set** of live tokens on `globalThis`, sends it in a header, and
     removes it when the call ends. (A set, because two calls can share one isolate.)
     The route answers 404 unless the header is present **and** in the set. No set, an
     empty set or no header is always 404, which is the case under `next dev` and
     `next start`.
   - The extra: `custom-worker.ts`'s `fetch` answers 404 to any outside request whose
     decoded, lower-cased, normalised path starts with `/api/internal/`.
6. **The message** is `{ pageId, ownerId, ipHash }`, made by the server at upload. The
   owner is the session's email id; `ipHash` is `visitorId(request)` of the upload,
   because the consumer has no visitor and `reservePage` needs the network count.
7. **How each outcome ends the message** (`max_batch_size: 1`, `max_retries: 3`):

   | Outcome | Message | Page |
   | --- | --- | --- |
   | ready, set aside, needs a look | ack | as the read left it |
   | `done`, `gone` | ack | untouched |
   | waiting: cap | ack (a full day must not loop) | waiting; fallback later |
   | waiting: model busy | retry after 60 s | waiting |
   | waiting: unavailable (database, no model key) | retry after 60 s | waiting |
   | `reading` (held by another caller) | retry after 240 s | untouched |
   | the handler threw, or any answer that is not one of the above (a 404 from the guard, non-JSON, a 5xx) | retry after 240 s | as it is; a cut-off `reading` is claimable after 3 min |
   | retries used up | dropped (no dead-letter queue) | waiting; the fallback takes it |

   Only a recognised outcome is ever acked, with one exception: a message that is not in
   the expected shape is acked and logged, since it could never be read.
8. **Upload enqueues.** `app/api/library/pages/route.ts`, after `keepPage` succeeds:
   send the message through the `READING_QUEUE` binding (read with
   `getCloudflareContext`, like `lib/db.ts`). The answer gains
   `reading: "queued" | "browser"`. No binding (local dev) or a send that did not work:
   `"browser"`. In the browser, anything but `"queued"` (missing too: an older server
   after a rollback) means "read it yourself", as today. So `pnpm dev` works with no queue.
9. **The browser watches.** `app/recipes/library.tsx`: when the answer says `queued`,
   no read call. The existing watch (`router.refresh()` every `WATCH_EVERY_MS` while a
   page is "reading") also runs while a page is waiting and new, and stops after 5
   minutes without a change. The line shown after uploads must not say everything is
   done while reads are still running; its words are checked in change C.
10. **The day's reading used up.** `lib/free-pages.ts` gains a read-only
    `readingLeftToday(emailId)`: the person's plan limit and the global ceiling against
    today's counts. It changes nothing. `app/recipes/page.tsx` passes the result down;
    when pages are waiting and nothing is left, the list shows the existing line
    ("That's all the reading for today…") and does not try the fallback.
11. **Fallback pick-up.** `listSavedPages` adds `waitingLong`: status `waiting` and
    `created_at` more than 5 minutes ago (`created_at`, not `status_at`, which moves
    each time a page goes back to waiting). The pick-up takes only those, once per page
    per visit rather than once per visit, so a page whose message was dropped is read
    during the same visit once it turns `waitingLong`. It calls the read route as today;
    the claim makes a race with the queue harmless. "Try reading again" stays a direct
    call: the person is there and pressed it.

## Cap and cost notes

- No limit changes. Same `reservePage`, `refundPage`, `returnPageToPerson`, same numbers.
- The network count uses the address the page was **uploaded** from. The hashed address
  sits in the queue message until it is read (at most 4 days, then it expires).
- Reads were paced by one browser, one at a time; now up to 2 at once, for everyone
  together. The daily caps bound the total either way.
- A consumer that stops after the model call and before the refund leaves that page
  counted (never the other way round).
- No schema change. No new dependency (the few Worker types needed are written by hand).

## Cost (Cloudflare's pricing and limits pages, read 2027-01-01)

- Workers Paid: 1,000,000 queue operations a month included, then $0.40 per million;
  messages kept 4 days.
- One page is 3 operations (write, read, delete), plus 1 per retry. With the global
  ceiling of 100 reads a day and every upload enqueued, that is some hundreds of
  operations a day, far inside what is included: **$0 extra**.
- Consumer limits: 15 minutes wall-clock, 30 s CPU by default; waiting on the model
  call does not count as CPU.

## Setup Roger does himself

1. Create the queue, once, **before** deploying change B (a deploy that names a missing
   queue does not go through): `pnpm exec wrangler queues create heirloom-reading`, in
   `apps/heirloom`, or Queues → Create in the dashboard.
2. Nothing secret to set. The bindings come from `wrangler.jsonc`, edited in change B:
   ```jsonc
   "main": "./custom-worker.ts",
   "queues": {
     "producers": [{ "queue": "heirloom-reading", "binding": "READING_QUEUE" }],
     "consumers": [{ "queue": "heirloom-reading", "max_batch_size": 1,
                     "max_batch_timeout": 0, "max_retries": 3, "max_concurrency": 2 }]
   }
   ```
3. Deploy as usual (`cf:deploy`). Try it locally first with `cf:preview`, which
   simulates the queue.
4. To undo: change `main` back and remove the `queues` block. Uploads then answer
   `"browser"` and everything works as before; messages still queued expire unread and
   their pages are read by the fallback.

## Changes (each its own, with typecheck, test, build and the reviewer)

- **A. One read function, the call limit, the claim's cases.** `lib/read-page.ts`,
  `lib/transcribe.ts` (90 s, no retries), `lib/library.ts` (`who`, distinct answers),
  the read route. Nothing the visitor sees changes. Checks: the claim's cases in a
  rolled-back transaction on the local database; Roger reads one made-up page as today.
- **B. The consumer, inert.** `custom-worker.ts`, `app/api/internal/read-page/route.ts`,
  `wrangler.jsonc`, and `tsconfig.json` if needed so `pnpm typecheck` and `next build`
  pass on a clean tree (the generated `.open-next/worker.js` does not exist then).
  Nothing enqueues yet. Checks: read AGENTS.md's Next docs for route handlers first;
  on the dev server the internal route answers 404 with and without a made-up header.
  Roger runs `cf:preview` and confirms: the site loads, the internal path is 404 from
  the browser (also written `/api/%69nternal/…`), and `scripts/strip-bundled-env.mjs`
  still finds its file. Optional: send one message by hand from the queue's dashboard.
- **C. Upload enqueues, the browser watches, the day's line.** Upload route,
  `lib/free-pages.ts` (`readingLeftToday`), `page.tsx`, `library.tsx`. Checks: Roger, on
  `cf:preview` then deployed: snap a made-up page, lock the phone, come back to find it
  read; a page of another kind is set aside; a sixth page on a free account stays
  waiting and the day's line shows.
- **D. Fallback only for long-waiting pages.** `lib/library.ts` (`waitingLong`),
  `page.tsx`, `library.tsx`. Check in a rolled-back transaction on the local database.

## Not verified yet (found out in change B, on `cf:preview`)

- That OpenNext's `fetch` can be called from the `queue` handler with the queue's
  `env` and `ctx`. Its docs show this shape for `scheduled`, not for `queue`.
- That `globalThis` is shared between `custom-worker.ts` and the Next route (same
  isolate, so it should be). If it is not, every queue call gets a 404 and is retried,
  never acked: stop and ask.
- That the local queue simulation runs the consumer under `cf:preview`.

## Later

- A dead-letter queue, if dropped messages ever need looking at.
- "Try reading again" through the queue.
- Telling the person by email when a large pick has been read.
- `max_concurrency` and the retry delays are first guesses.
- From the review of change A:
  - (Done in change B.) With no SDK retries, an overloaded model, a 5xx or a dropped
    connection ended at once as "Needs a look".
  - A call cut off at 90 s ends as "Needs a look" with the page given back, though the
    call may still be billed. Its log line says "could not reach the model", not that it
    was cut off.
- From the review of change B:
  - Until change C, the browser still reads pages itself, and a busy model now answers
    "waiting", which pauses reading for the rest of that run of uploads (before, only
    that page said "Needs a look"). The pages are read on the next visit. Gone with C.
  - A busy outcome is refunded in full. A connection dropped after the request was sent,
    or a 5xx after the model had worked, may still be billed: up to 4 such calls per
    message (first delivery and 3 retries), bounded but uncounted.
  - 408 and 499 from the model end as "Needs a look"; 408 could count as busy.
  - On the dev server, OPTIONS on the internal route gets Next's automatic 204.
- From the review of change C:
  - A page held back only by the network backstop, or whose message was dropped (no
    model key, retries used up), gets no line: the tab watches for 5 minutes, then
    "Waiting to be read" stays until the next visit. Change D shortens this (the watch
    is now 7 minutes and the tab reads a page itself after 5).
  - `readingUsedUp` is fixed when the list is rendered: it can stay past midnight UTC
    until the next refresh, and a reservation in flight at that moment can hide the
    pick-up for one visit.
- From the review of change D:
  - A fallback try can sit behind photo uploads or other reads in the tab; if the queue
    marks the page "Needs a look" meanwhile, the tab's read (a person's claim) reads it
    again unasked: one extra paid call, once per page per visit.
  - In a large upload the tab becomes a third reader beside the queue's two, since late
    pages pass 5 minutes while their messages are still queued. More chance of a busy
    model; each page is still paid for once.
  - One busy-model answer to a fallback try shows the "next time you visit" line and
    stops the remaining fallback tries, though the queue is still retrying those pages.
  - `WATCH_FOR_MS` (library.tsx) must stay longer than `WAITING_LONG` (lib/library.ts);
    only comments hold the two together.
- A list / grid toggle for My recipes (the compact list is the only view for now).
- From the review of the compact list:
  - The row's focus ring and hover tint rely on `:has`; the link's own outline is removed
    without an `@supports` guard.
  - A ready page with no document left is a row with its picture and day, nothing to
    open and no Remove.
  - A long "couldn't be deleted" line at a row's end can squeeze the title.
  - Joined rows no longer show the pictures of pages after the first; the Saved date is
    on wider screens only.
  - A page set aside right after upload goes from "Reading…" on top into the closed
    "Other pages" group with nothing said; its gentle line shows only once the group
    is opened. With only set-aside pages, the screen is "Add photos" and the closed group.
  - After Remove inside "Other pages", focus goes up to the heading; the group's summary
    would be nearer while pages remain.
  - The set-aside line: a second page of the same kind set aside while the line shows
    changes nothing on screen and is not spoken again; removing the page it speaks of
    leaves the line while another set-aside page remains; its "Other pages" link is a
    text-height tap target on a phone.
  - Comments in `continuation.tsx`, `library.tsx` (1d) and `globals.css` still say "card";
    `.page-card-delete` could be renamed.
- Storing why a page waits (a column), if reading today's count proves too coarse.

## Progress

- 2027-01-01: plan approved; branch `background-reading` created from c8b28d4.
- Change A done, not yet committed: `lib/read-page.ts` (`readKeptPage`), the read route
  as a thin caller, `claimPageForReading(…, who)` with `reading` / `done` answers, the
  model call limit (90 s, no SDK retries). typecheck, test and build passed; the claim's
  cases were checked in a rolled-back transaction. Reviewed: minor (every exit of the
  route answers as before; points in Later). **No model call was made**: Roger reads one
  made-up page to see a read still works with the new limit.
- Change A committed (b982c9d). The queue `heirloom-reading` exists (Roger).
- Roger, 2027-01-01, added to B: an overloaded model, a 5xx from the model and a dropped
  connection are "busy" (page back to waiting, the queue retries after 60 s), not "Needs
  a look", which is only for a real problem with the page.
- Change B done, not yet committed:
  - `custom-worker.ts` (the Worker's `main`), `lib/internal-call.ts` (the token set, the
    path check, the message shape, outcome → ack or retry),
    `app/api/internal/read-page/route.ts`, `wrangler.jsonc` (`main`, `queues`).
  - `lib/transcribe.ts`: failures say whether the model was only `busy` (rate limit,
    5xx incl. overloaded, dropped connection). The 90 s cut-off stays "Needs a look":
    that call may have been billed, and a busy outcome is refunded in full.
  - typecheck, test and build passed. Checked with a script: the path check (encoded,
    twice encoded, case, backslash, doubled slashes), outcome → ack/retry, the token set.
    On the dev server the internal route answers 404 to POST and GET, with and without
    a made-up header. Reviewed: minor (points in Later).
  - **Not verified, Roger's `cf:preview`:** the bundle builds with the new `main`; the
    site loads; `/api/internal/read-page` and `/api/%69nternal/read-page` are 404 from
    the browser; `strip-bundled-env` still finds its file. The queue path itself (OpenNext
    called from `queue()`, `globalThis` shared, the header passed through) can only be
    seen with a message: send `{"pageId":"<a waiting page's id>","ownerId":<its owner's
    email id>,"ipHash":"<64 hex characters>"}` as JSON from the queue's dashboard page or
    wait for change C. If the read answers 404 there, stop and ask (as planned).
- Change B committed (be86a3e). Roger's `cf:preview`: the site loads and both internal
  paths are 404. The queue path itself has not carried a message yet.
- Change C done, not yet committed:
  - `lib/reading-queue.ts` (`enqueueRead`); the upload route enqueues after a page is
    kept and answers `reading: "queued" | "browser"`.
  - `lib/free-pages.ts` `readingLeftToday` (read-only); `lib/limits.ts`
    `READING_USED_UP_WORDS`; `page.tsx` works out `readingUsedUp`.
  - `library.tsx`: no read call when queued; the watch also runs while a page waits
    (visible tab only, stops after 5 minutes without a change); the day's line; no
    pick-up when the day is used up; "Done adding photos." after a queued run.
  - typecheck, test and build passed; the count query was checked in a rolled-back
    transaction. Reviewed: minor (points in Later).
  - **Not verified:** nothing ran on Cloudflare; under `pnpm dev` the answer is always
    `"browser"`. Roger, on `cf:preview` then deployed: snap a made-up page, lock the
    phone, come back to find it read; a page of another kind is set aside; a sixth page
    on a free account stays waiting and the day's line shows. This is also the first
    time a message goes through the consumer: if pages stay "Waiting to be read" and the
    Worker's log shows "the read answered 404", stop and tell me (the token case).
- 2027-01-01, asked by Roger so `cf:preview` can sign in: `lib/app-url.ts` accepts an
  http `APP_URL` for `localhost` or `127.0.0.1` in any mode (other http addresses still
  development only). Checked in production mode for accepted and refused forms.
  Reviewed: minor. Not committed. Things that can still get in the way on `cf:preview`:
  the session cookie is `Secure` in production mode (Chrome and Firefox keep it on
  http://localhost, Safari may not); the email needs a working Resend key and sender
  there (the printed-code fallback is development only); the address opened must match
  `APP_URL` exactly (localhost and 127.0.0.1 are different origins).
- `cf:preview` sign-in (2027-01-01): the local dev server took the origin from the route
  in `wrangler.jsonc` and rewrote the browser's `Origin` to `http://heirloom.cobbler.tools`,
  which never equals `APP_URL`. The `cf:preview` script now passes
  `--infer-origin-from-routes=false`, so the app sees `http://localhost:8787`; `.dev.vars`
  sets `APP_URL=http://localhost:8787`. The production check is unchanged. Not yet
  confirmed by Roger on the preview. The flag has no config-file key, so a preview
  started any other way than `pnpm cf:preview` rewrites the origin again. Whether the
  installed dev tool (4.177.0) knows the flag is unverified until the first run.
- C committed by Roger; on `cf:preview` the queue read a page with the tab closed (so the
  token guard, OpenNext's `fetch` from `queue()` and the local queue all work there).
- **D written (2027-01-01), not committed.** `listSavedPages` marks `waitingLong` (listed
  as waiting, and kept more than 5 minutes ago); the library page asks for the read of
  those only, once per page per visit, looked at each time the list is read again.
  `WATCH_FOR_MS` went from 5 to 7 minutes so a missed page turns long-waiting while the
  tab still watches. Checked: the `waiting_long` expression on six cases in a rolled-back
  transaction (hand-copied, not through the app), typecheck, tests, build. Not checked:
  the browser, or a dropped message end to end.
- **Added to D at Roger's request (2027-01-01), not committed: My recipes is a compact
  list.** One row per document (3rem square picture, title, one status line such as
  "1 page · Ready"), on phone and desktop; a page with no document yet has its own row
  ("Saved <date>", where it stands, "Try reading again" / "Remove" where needed). The
  title's link is stretched over the row. `.page-card*` styles became `.library-row*`.
  Checked: typecheck, tests, build. Not checked: any browser, light or dark.
- Rows changed at Roger's request (2027-01-01), not committed: a done document's row is
  its picture and title only (wider screens add "Saved <date>"); a joined document shows
  a small pages mark with its number (read out as "N pages"); status text and buttons
  appear only on rows still in progress (uploading, waiting, reading, needs a look, set
  aside), which are grouped on top until done. D's fallback is committed and merged
  (`cf4c080`, `623ae11`); this list work sits uncommitted on the branch `compact-list`, recorded here because it
  began as an addition to D (it has no plan file of its own).
- Roger confirmed the readings (desktop curation stays on done rows). Changed at his
  request: pages set aside are no longer on top; they sit under the list in a closed
  native `<details>`, "Other pages (N)". The top group is only things in motion
  (uploading, waiting, reading, needs a look). Not committed; not seen in a browser.
- Added at Roger's request: when a page is set aside while My recipes is open, a line
  above the list says so ("This looks like a letter. It's kept in Other pages."), seen
  and spoken alike; "Other pages" in it is a link that opens the group; it stays until
  the next photo or "Dismiss". Not committed; not seen in a browser or heard in a
  screen reader.
- Next: Roger looks at the list on phone and desktop; then phone-capture D and E.
