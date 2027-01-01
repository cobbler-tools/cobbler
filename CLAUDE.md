# Cobbler

Small tools that turn messy originals into clean, usable output. "Take it to the cobbler."
Public repo. Built mostly by agents under the guardrails in this repo; Roger reviews every change.

## Layout (pnpm monorepo)

| Path | What | Port |
| --- | --- | --- |
| apps/heirloom | Heirloom: family recipes and other handwritten pages → a kept, shareable library and printable keepsake pages (Next.js App Router) | 3010 |

## Commands

- Install: `pnpm install`
- Run Heirloom: `pnpm dev`
- Type-check everything: `pnpm typecheck`
- Build everything: `pnpm build`

## Heirloom direction

- Library first: collect on the phone, curate on desktop, make a keepsake only when wanted.
- Users may be grieving. The first win is seeing the page kept and read, with no decisions before it.
- Interface words stay gentle: no "error", "failed" or "illegible" in what users read.

## Heirloom architecture: one core, many templates

- The core pipeline is the same for every document: upload → keep → read → library → curate → keepsake.
- Each document type is a template in `apps/heirloom/lib/templates/` (fields, model prompt, layout). Recipe is the first.
- Build core features generically. New code says "document", not "recipe"; template-specific words come from the template.
- Adding a document type = a new template file + one line in `templates/index.ts`.
- Transcription is faithful: keep the writer's words, spelling and order; mark unreadable parts as [illegible] in the data.

## Security (never break these)

- Never read, print or edit `.env` or `.env*.local`. `.env.example` lists keys with empty values.
- Model keys stay server-side: route handlers only, never `NEXT_PUBLIC_`, never in client code.
- This repo is public. Never commit real personal data: no real handwritten pages, names or addresses. Real originals live in `private/` (git-ignored). Use made-up samples for demos and tests.
- Every free feature that costs money (model calls) must be capped server-side.

## How to work

1. Before starting a new plan, run git status. If there are uncommitted changes, stop and tell me to commit them first.
2. Plan first: list the steps as numbered comments before writing code.
3. Keep changes small: one feature or fix per change.
4. Use semantic HTML and native elements first; every control works by keyboard.
5. Style with the CSS variables in `globals.css`; don't hard-code colours or spacing.
6. After editing, run `pnpm typecheck` and report the result.
7. After writing a plan, and after every change before reporting, run the reviewer subagent once. Fix its blockers, file its minor points in the plan's Later section without asking me, and start every report with its verdict (clean / minor / blocker). A report without a verdict is not done.
8. Never commit, push, or rewrite git history. Roger reviews and commits.
9. Save every approved plan to docs/plans/<name>.md and keep its Progress section up to date. After a restart, read it before doing anything.
10. Each plan gets its own branch named after it (git switch -c <plan-name>) before any code changes. Roger commits on that branch and merges to main when the plan is done. Deploy only from main.

## When to stop and ask

- A new dependency
- Anything touching keys, auth, billing or free-tier caps
- Moving code into `packages/`
- Schema changes: show the SQL before writing the file
- Requirements are unclear
- Choosing or changing an AI model, provider or tier (cost and data retention are my call)
