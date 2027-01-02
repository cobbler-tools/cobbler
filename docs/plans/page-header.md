# My recipes: less above the list

Branch: `page-header`. Asked for by Roger on 2027-01-02, from the table of what sits
above the first page of My recipes (rows 4, 5, 6, 9, 10, 11, 12 and 15 of that table).

## What was asked

- 4: the "My recipes" heading is hidden, kept in the page for focus and screen readers.
- 5 and 6: "Signed in as <email>" and "Sign out" move into an account button at the
  right of the top bar: a 3rem circle with the first initial (a person mark if none),
  opening a menu; `aria-expanded`; Escape or a press outside closes it; focus returns.
- 9 and 10: on desktop, one filled "Add photos" button above the list; its hint only in
  the empty state.
- 11 and 12: the gentle notice and the set-aside line share one banner slot above the list.
- 15: "Remove" on a row in motion moves into a ⋯ menu on the row.
- The theme button and "My recipes" stay in the top bar for now.

## How it works

1. `app/use-menu.ts`: one hook for both menus. A button (`aria-expanded`,
   `aria-controls`) shows and hides a panel of ordinary controls; Escape closes and
   refocuses the button; a press outside closes (and refocuses the button if the press
   left focus nowhere); tabbing out closes.
2. `app/account-menu.tsx`, rendered by `app/app-bar.tsx` only while signed in. The bar
   is now an async server component that reads the session and the visitor's own
   address on every page, so every page is rendered per request. "Sign out" is the
   existing `recipes/sign-out.tsx`.
3. `app/recipes/page.tsx`: the `h1` is `visually-hidden`; the account line is gone.
4. `app/recipes/library.tsx`: the desktop file input is hidden and its label is the
   filled button; the hint shows under the empty-state line; one banner slot (desktop:
   the notice, else the set-aside line; phone: the set-aside line, the notice staying
   in the capture bar); `app/recipes/row-menu.tsx` holds "Remove" on rows in motion.
   Set-aside rows in "Other pages" keep their visible "Remove".

## Progress

- Written 2027-01-02, not committed. Checked: typecheck, tests, build. Not checked: any
  browser, keyboard or screen reader; signing out from the menu; the bar's width on a
  320px phone.

- Roger confirmed: on wider screens the notice wins the banner slot over the set-aside
  line. Fixed at his request: "It couldn't be removed" shows on the row itself and stays
  after the menu closes; each row's ⋯ button is named after its row. The rows that have
  the button are not read yet and have no title, so the name is "More for the page
  saved <date>". Not committed; not tried in a browser.

## Later

- The account menu's other items (theme, plan) and the chips / search row.
- From the review:
  - A row that turns from waiting to reading closes an open menu and drops focus.
  - Two rows saved on the same day have the same ⋯ name; the name's date changes once
    after the page loads (UTC to local).
  - The menu's list of "controls" counts a `tabindex="-1"` element, so a press on one
    does not send focus back to the menu's button.
  - A row's open panel can paint over the fixed top bar when scrolled under it.
  - After Remove or Dismiss, focus goes to the hidden heading: a sighted keyboard user
    sees no focus mark until the next Tab.
  - In the empty state the hint nearly repeats "Nothing here yet…".
  - Opening one menu while another is open: to be tried on iOS Safari.
  - Raw values: 3rem (round buttons), 1.5rem (their marks), 10rem and 20rem (panel
    widths), z-index 2, the marks' SVG numbers.
