# Heirloom: magic-link sign-in alongside the email code

## Context

Signing in today means typing a 6-digit code from an email. On a phone, switching to the
mail app and back to type a code is the hardest step before the first page is kept. This
plan adds a "Sign in to Heirloom" link to the same email, so one tap signs in, and keeps
the code for people who read mail on another device. The gate's heading also changes to say
what signing in is for.

`git status` was clean at f981eac when this plan was written.

## Decisions (Roger, 2026-12-31)

- The link's address comes from a new `APP_URL` env var. Never from the request.
- The link is `APP_URL/sign-in#email=…&token=…`. The part after `#` is never sent to the
  server on GET, so a scanner's prefetch learns and uses nothing, and the address and token
  stay out of logs. The confirm page reads it in the browser and POSTs it.
- No schema change. No new dependency. No new email sends (same email, same caps).

## Approved 2026-12-31, with amendments

1. Using the link does **not** use up the code. The code stays valid until it expires, so
   someone signed in inside a mail app's built-in browser can still type it in their own
   browser. Using the code still ends the link. (This replaces "using either uses up both".)
2. The confirm page clears the `#…` from the address bar as soon as it has read it, not
   only after sign-in.
3. `verify-code` gets the same `Origin` check as `verify-link`.
4. `APP_URL = https://heirloom.cobbler.tools` goes in the `vars` of `wrangler.jsonc`.
5. Resend click tracking is confirmed off.

## How it works

### Storage: `email_codes`, reused as is (no sql file)

`email_codes` is "one pending secret per key": `email_hash` (primary key), `code_hash`,
`expires_at`, `attempts`. The link is a second row for the same address:

| Row | `email_hash` | `code_hash` | `expires_at` |
| --- | --- | --- | --- |
| code (as today) | `keyedHash("email", email)` | `keyedHash("code", "email:code")` | 10 min |
| link (new) | `"link:" + keyedHash("email", email)` | `keyedHash("link", "email:token")` | 15 min |

- The prefix follows `code_requests.key` (`email:<hash>`, `ip:<hash>`).
- Token: `randomBytes(32).toString("base64url")` from `node:crypto` (256 bits). Only its
  keyed hash is stored, and the hash includes the email, so a token works for no other address.
- A new request replaces both rows in one statement (two-row upsert), so an older link and
  code stop working together.
- `attempts` is not used for the link row: 256 bits cannot be guessed. The code keeps its 5.

### Single use

- Link: one statement deletes the link row, only if it matches and is live, and succeeds
  only if the row comes back. The code row is left alone (amendment 1).
  ```sql
  delete from email_codes
  where email_hash = ${linkKey} and code_hash = ${linkHash} and expires_at > now()
  returning email_hash
  ```
- Code: the existing steps stay (count the attempt, compare with `sameText`). The final
  delete becomes `where email_hash in (emailHash, linkKey) and (email_hash <> emailHash or
  code_hash = codeHash) returning email_hash` and must return the code row. Using the code
  ends the link. The `code_hash` guard is the reviewer's: if a new request replaced the
  rows a moment earlier, the old code signs nobody in.
- Two uses of the same link at once: the second delete waits for the first, finds the row
  gone, returns nothing.
- So one email can sign in at most twice: once by the link, once by the code, within the
  code's 10 minutes. That is the intent of amendment 1.

### Routes and pages

- `POST /api/auth/request-code` (unchanged contract): now also issues the token.
- `POST /api/auth/verify-code`: unchanged, apart from the `Origin` check (amendment 3).
- `POST /api/auth/verify-link` (new), body `{ email, token }`: normalise the email, check the
  allow-list again, `verifyLink`, `startSession`, answer `{ email }`. Same shape as
  `verify-code`, with its own sentences (see Wording). There is no GET handler: nothing
  signs in on GET.
- Both verify routes first refuse any POST whose `Origin` header is not `APP_URL`'s origin,
  so another site cannot post a link or code for its own account and skip the
  "Sign in as {email}" page.
- `/sign-in` (new page): a server page with a small client component. It reads
  `location.hash`, keeps the email and token in memory, and at once drops the `#…` from the
  address (`history.replaceState`). It shows "Sign in as name@example.com" and one filled
  **Sign in** button. The button POSTs to `verify-link`; on success it goes to `/recipes`.
  Nothing is sent until the button is pressed. Reloading the page loses the token; the
  person opens the link from the email again.

### `APP_URL`

- Read in one small server-only helper (`lib/app-url.ts`), used by `lib/email.ts` and the
  two verify routes. Accepted only if `new URL()` parses it and it is `https:` (or any
  `http:` address in development, so a phone on the same network can be used); its
  `.origin` is used.
- Missing in development: `http://localhost:3010`, and the link is printed to the console
  beside the code, as the code is today.
- Missing or wrong in production: the email is sent with the code only, and one
  `console.error` line says so. The `Origin` check then refuses every sign-in, so
  `APP_URL` must be set in production **before Change B is deployed** (see Change B, step 5).
- `.env.example` gains `APP_URL=` with an empty value. Roger sets local values; I do not
  read or edit `.env` files. It is an address, not a secret, so production's value lives in
  `wrangler.jsonc` `vars`.

## Wording

### Email (was: subject "Your Heirloom sign-in code", text only)

Subject: **Sign in to Heirloom**

Plain-text part:

```
Sign in to Heirloom

Open this link to sign in. It works once, for 15 minutes:
https://…/sign-in#email=…&token=…

Or type this code on the page where you asked for it: 123456
The code works for 10 minutes.

If you didn't ask for this, you can ignore this email.
```

HTML part (new; Resend takes `html` beside `text`), same words:

- `<h1>` Sign in to Heirloom
- A button-like link, **Sign in to Heirloom**, then "This link works once, for 15 minutes."
- "Or type this code on the page where you asked for it:" then the code, large and spaced.
  "The code works for 10 minutes."
- "If you didn't ask for this, you can ignore this email."

("Using one uses up the other." is gone: after amendment 1 it is no longer true.)

The button is an `<a>` with inline `padding`, `border: 1px solid` and `border-radius`, and
**no colour at all**: it takes the mail app's own link colour, so it works in light and dark
and copies nothing from the theme. Email cannot use our CSS variables, so its few sizes
(padding, radius, code size) are raw values; they will be listed in the report. The email
and the code are escaped before going into the HTML.

### Gate (`app/email-gate.tsx`)

| Where | Now | After |
| --- | --- | --- |
| Heading | Sign in to transcribe | Sign in to keep your recipes |
| Email hint | We'll email you a 6-digit code. Your email address is all we keep. | We'll email you a sign-in link and a 6-digit code. Your email address is all we keep. |
| Send button | Email me a code / Sending… | Email me a sign-in link / Sending… |
| Code hint | Sent to {email}. It expires in 10 minutes. | Sent to {email}. Open the link in that email, or type its code here. The code works for 10 minutes. |
| Status (screen readers) | Code sent. Check your email. | Sent. Check your email. |

"recipes" comes from the template: `keptNoun` in `lib/templates/index.ts` is
`templates[0].multiple?.many ?? "pages"`, and the three pages that show the gate pass it
down through `SignIn` to `EmailGate` as a `noun` prop (plain text, safe to hand to the browser). The server's own messages in
`request-code` ("Too many codes requested…") stay as they are.

### Confirm page (`/sign-in`)

- Heading: Sign in to Heirloom. Text: "Sign in as {email}". Button: Sign in / Signing in…
- Link used, run out or replaced: "That link has been used or has run out. Ask for a new
  one." with a link to the home page, where the gate is.
- Opened without a usable `#…`: the same sentence and link. No "error", "failed" or "invalid".
- Sign-in unavailable (503): "Sign-in is unavailable right now. Please try again later."
  The link is still good, so the button stays.
- Not on the allow-list (403): the existing "This is a private test. Ask Roger for access."
- Signed in: the page says "Signed in as {email}." before moving to `/recipes`, so someone
  in a mail app's built-in browser can see where they are signed in.
- Busy button keeps its colour, sets `aria-disabled` and `data-busy`; the message is
  `role="alert"`; progress goes to an `aria-live` line, as in the gate.

## Changes (one at a time; typecheck, then the reviewer, after each)

### Change A: gate heading and noun
0. `lib/templates/index.ts`: export `keptNoun`.
1. `app/email-gate.tsx`: `noun` prop; heading "Sign in to keep your {noun}".
2. `app/recipes/sign-in.tsx`: pass `noun` through.
3. `app/page.tsx`, `app/recipes/page.tsx`, `app/recipes/[id]/page.tsx`: pass the template's noun.

### Change B: the link on the server (nothing visible yet)
1. `lib/limits.ts`: `LINK_TTL_MINUTES = 15`.
2. `lib/app-url.ts` (new): the checked origin from `APP_URL`, and "is this request from it".
3. `lib/email-codes.ts`: in `requestCode`, make the token and upsert both rows; new
   `verifyLink(email, token)` returning the existing `VerifyResult`; `verifyCode`'s final
   delete clears both rows and must return the code row. Reuse `keyedHash`, `sameText`
   (`lib/session.ts`) and `normaliseEmail`.
4. `app/api/auth/verify-link/route.ts` (new) and `app/api/auth/verify-code/route.ts`: the
   `Origin` check; `verify-link` as described above, reusing `isAllowedEmail`, `fail`,
   `readJsonObject`, `startSession`.
5. `.env.example`: `APP_URL=`. `wrangler.jsonc` `vars`: `APP_URL = https://heirloom.cobbler.tools`.
   Roger asked for the `wrangler.jsonc` line in Change C; it is here because the `Origin`
   check on `verify-code` (amendment 3) needs it in production as soon as B is deployed.
   Roger confirmed the move.
6. The email is not changed yet, so no link is sent to a page that does not exist.

### Change C: confirm page and the email
1. Read the Next.js guides in `node_modules/next/dist/docs/` for pages and client
   components first (`AGENTS.md`).
2. `app/sign-in/page.tsx` and `app/sign-in/confirm.tsx` (client), styled with existing
   classes (`.picker`, `.gate`, `.button-filled`) and tokens only.
3. `lib/email.ts`: `sendCode(email, code)` becomes `sendSignIn(email, code, token)`; builds
   the link from `APP_URL`; sends `text` and `html` with the wording above. The email goes
   into the link through `encodeURIComponent` (a `+` address must survive); the link is
   HTML-escaped in the `href`.
4. Gate wording from the table above (hint, button, code hint, status).

## Checks

- `pnpm typecheck`, `pnpm test`, `pnpm build` after each change.
- By hand in development (no email service needed: the link and code print to the console),
  with a made-up allow-listed address:
  1. Code alone still signs in, exactly as before.
  2. Link → confirm page → Sign in → `/recipes`. The `#…` is gone from the address bar as
     soon as the confirm page shows.
  3. Fetching the link with GET (what a scanner does) signs nobody in, and the link still works after.
  4. The same link a second time: gentle message, not signed in.
  5. Link used, then the code within its 10 minutes: signs in (amendment 1). Code used,
     then the link: refused.
  6. A second request makes the first link and code stop working.
  7. Set the link row's `expires_at` back in the local database: refused.
  8. An address taken off `ALLOWED_EMAILS` after the email was sent: refused.
  9. A token sent with a different email: refused.
  10. A POST to `verify-link` or `verify-code` with another site's `Origin`, or none: refused.
  11. Keyboard only, light and dark, on the confirm page.
- After each change: `email_codes` holds only hashes (`select * from email_codes`).

## Later

- Old rows in `email_codes` are only cleared when replaced or used (true of codes today).
- The confirm page does nothing without JavaScript (true of the gate today).
- Anyone can email an allow-listed person a link to their own account; showing
  "Sign in as {email}" before the button, and the `Origin` check, are the guards.
- `request-code` and `sign-out` accept a POST from any origin. Neither signs anyone in;
  the same check could be added for tidiness.
- `app/recipes/[id]/page.tsx`: "Sign in with your email to open this recipe." now sits
  right above the heading "Sign in to keep your recipes": two sign-in sentences, stacked.
  The hard-coded "recipe" there is older than this plan.
- From the review of Change B:
  - If a new request lands while an old code's delete is in flight, the new link row can be
    deleted with it. Nobody is signed in wrongly and the new code still works.
  - `cf:preview` can no longer sign in: it runs as production with `APP_URL` from `vars`,
    so a post from `http://localhost:8787` is refused.
  - In development with `APP_URL` unset, only `http://localhost:3010` can sign in;
    `127.0.0.1` or a network address needs `APP_URL` set (said in `.env.example`).
  - When a code runs out or its 5 attempts are spent, only the code row is cleared; the
    link stays good for its own 15 minutes.
- From the review of Change C:
  - On the confirm page, when the Sign in button goes away (link used, or signed in),
    keyboard focus drops to the page body. The message is still announced.
  - The confirm page shows the address as written in the link, not the tidied one the
    server answers with.
  - The gate's "Send a new code" button names only the code, though it sends the link too.
  - `/recipes` is written out in `app/sign-in/confirm.tsx`.
- `keptNoun` reads the first template. With a second template the heading still says
  "recipes"; revisit when one is added.

## Progress

- Plan written and reviewed 2026-12-31: minor, no blockers. Folded in: the replaced-code
  guard in the code path's delete, the `Origin` check, `verify-link`'s own sentences, link
  encoding and escaping.
- Approved by Roger 2026-12-31 with the five amendments above; plan updated to match.
- Change A is done, not yet committed: `keptNoun` in `lib/templates/index.ts`, the `noun`
  prop on `EmailGate` and `SignIn`, passed by the three pages. `pnpm typecheck` passed.
  Reviewed: minor, no blockers; its points are in Later or fixed in this file.
- Roger confirmed 2026-12-31: the `wrangler.jsonc` `APP_URL` line goes in Change B, not C.
- Change A committed (f419f1a).
- Change B is done, not yet committed: `lib/app-url.ts` (new), `LINK_TTL_MINUTES`,
  `lib/email-codes.ts` (token, two-row upsert, `verifyLink`, guarded code delete),
  `verify-link` route (new), `Origin` check on `verify-code`, `APP_URL` in `.env.example`
  and `wrangler.jsonc`. typecheck, test and build passed; the statements were checked in a
  rolled-back transaction on the local database; both verify routes refuse a missing or
  foreign `Origin` on the dev server. The link itself cannot be tried end to end until
  Change C sends it. Reviewed: minor, no blockers; points are in Later.
- Change B committed (c78a060).
- Change C is done, not yet committed: `app/sign-in/page.tsx` and `confirm.tsx` (new),
  `lib/email.ts` (`sendSignIn`, link, text and HTML parts), `lib/email-codes.ts` (calls
  it), gate wording. typecheck, test and build passed; the email was printed from a scratch
  script with a made-up address and matches the wording above; `/sign-in` answers 200.
  Not yet tried in a browser: checks 2 to 9 and 11 under Checks are for Roger to run by
  hand with the link from the dev terminal, above all that the `#…` stays gone (check 2).
  Reviewed: minor, no blockers; points are in Later.
- Raw values in the email HTML (no token possible there): 16px and 22px and 28px type,
  1.5 line height, 12px 24px padding, 1px border, 24px radius, 4px letter spacing.
- In production the `APP_URL` in `wrangler.jsonc` is live from Change B's deploy; nothing
  more to set before deploying C.
