# Design: Material 3 by tokens

- Colour comes only from `--md-sys-color-*`. The Material Theme Builder export in
  `apps/heirloom/app/theme/` is the source; never edit it by hand and never copy its
  values elsewhere. To change colours, replace the export.
- Light and dark must both work. Use a colour with its `on-` partner
  (`primary` with `on-primary`, `surface` with `on-surface`).
- Type, corners and shadows use `--md-sys-typescale-*`, `--md-sys-shape-corner-*` and
  `--md-sys-elevation-*` from `globals.css`. Spacing uses `--space-*`. Heights M3 fixes
  for a component are `--md-comp-*`.
- No hex, rgb or named colours, and no raw font sizes or radii, outside the token
  definitions. If a value has no token, use it and list it in the report.
- No Material component libraries and no new dependencies. Components are our own CSS
  on the tokens: `.button` (`-filled`, `-tonal`, `-text`, `-danger`), cards, `.text-field`,
  `.chip`, the top app bar.
- One filled button per group, for the main action; tonal for the second; text for the rest.
- A button that is working keeps its colour, shows a working label ("Saving…") and sets
  `aria-disabled` and `data-busy`. The grey disabled look is only for "not available yet".
- Native elements first. Every control shows the focus ring and works by keyboard.
- The keepsake page (`.keepsake`) is not Material. It keeps its paper colours and radius
  (`--keepsake-*`), its own fonts and the written vs added ink, in every theme and in
  print. It may use `--space-*` only. A shared class used on the page needs a
  `.keepsake` rule that puts it back on paper colours.
- The app shell is `screen-only`; printing shows the keepsake page alone.
