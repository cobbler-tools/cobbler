# Cobbler

**Take it to the cobbler.** Small tools that turn messy originals into clean, usable output.

[cobbler.tools](https://cobbler.tools)

## Tools

| Tool | What it does | Status |
| --- | --- | --- |
| [Heirloom](apps/heirloom) | Family recipes and other handwritten pages → printable keepsake pages | In progress |

Naming: Cobbler is the toolbox, Heirloom is the app, and a keepsake is the printable page it makes.

## Heirloom: the plan

1. **Upload** a photo or scan of a handwritten page
2. **Read** it with a vision model, returned as structured JSON shaped by the page's template (a recipe gives title, ingredients, steps, notes)
3. **Review** the text beside the original and fix mistakes
4. **Lay out** a book-worthy page: original facing clean text, clean text over a faded original, or text only
5. **Export** a web image and a print-ready PDF

One core pipeline, many templates: recipes first, then letters and journals. Free use is capped per verified email. Real family originals never go in this repo.

## Run it

```bash
pnpm install
cp apps/heirloom/.env.example apps/heirloom/.env.local   # add your key
pnpm dev                                              # http://localhost:3010
```

## How it's built

A pnpm monorepo: each tool is an app in `apps/`, and shared code moves into `packages/` the first time a second tool needs it.

Most code is written by AI agents working inside the guardrails described in [GUARDRAILS.md](GUARDRAILS.md): written rules, enforced permissions and checks. Every change is reviewed by a person before it's committed.

## License

All rights reserved. The source is public to read, not licensed for reuse. See LICENSE.
