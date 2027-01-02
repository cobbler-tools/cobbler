# Top bar: fixed, with a one-press theme button

Branch: `top-bar`. Asked for by Roger on 2027-01-02 as one direct change.

## What was asked

- The top bar like the bottom (capture) bar: fixed to the top on all screens, the same
  surface colour and elevation, a similar height; the page keeps room under it so
  nothing hides.
- The theme dropdown replaced by one icon button: a moon in the light theme, a sun in
  the dark one, one press to switch, named "Switch to dark theme" / "Switch to light
  theme".
- A first visit follows the device; after a press the choice is remembered.
- The before-first-paint script stays, so there is no flash.

## How it works

1. `app/globals.css`: `.app-bar` is `position: fixed` at the top, `surface-container`
   with elevation level 2 (as `.capture-bar`), M3's small top app bar height (4rem) plus
   the top safe area, kept in `--app-bar-height`. On screen, `body` has that much top
   padding and `html` that much `scroll-padding-top`; print is untouched (the bar is
   `screen-only`). The keepsake sidebar's sticky `top` and height allow for the bar.
2. `app/theme-toggle.tsx` (was `theme-picker.tsx`): one `<button>`. Both marks and both
   names are in the page; the class on `<html>` shows the one that fits, so the button
   is right before React runs. A press applies the other theme and saves it under the
   same storage key as before. With nothing saved, the theme follows the device, also
   when the device's setting changes while the page is open.
3. `lib/themes.ts`: the script and the key are unchanged; only comments.

## Progress

- Written 2027-01-02, not committed. Checked: typecheck, tests, build. Not checked: any
  browser, light or dark, phone or desktop, or print.

## Later

- The "Match device" choice is gone: once a theme is chosen there is no control to go
  back to following the device (clearing the site's storage does it).
- From the review:
  - The bar is one fixed row and no longer wraps: with the browser's text size at about
    200% on a 320px phone, the theme button is pushed off the right edge.
  - A phone held sideways on My recipes: the top bar and the capture bar together take
    about 9rem of a short screen.
  - Where storage is unavailable, a pressed theme is overridden if the device's setting
    changes during the visit.
