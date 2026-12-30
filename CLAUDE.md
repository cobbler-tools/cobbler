# Cobbler

Small tools that turn messy originals into clean, usable output. "Take it to the cobbler."
Public repo. Built mostly by agents under the guardrails in this repo; Roger reviews every change.

## Layout (pnpm monorepo)

| Path | What | Port |
| --- | --- | --- |
| apps/keepsake | Keepsake: precious handwritten pages → book-worthy layouts (Next.js App Router) | 3010 |
| packages/ | Shared code, added only when a second tool needs it | |

## Commands

- Install: `pnpm install`
- Run Keepsake: `pnpm dev`
- Type-check everything: `pnpm typecheck`
- Build everything: `pnpm build`

## Keepsake architecture: one core, many templates

- The core pipeline is the same for every document: upload → transcribe → review → layout → export.
- Each document type is a template in `apps/keepsake/lib/templates/` (fields, model prompt, layout). Recipe is the first.
- Build core features generically. Never hard-code recipe-specific logic into the core; put it in the template.
- Adding a document type = a new template file + one line in `templates/index.ts`.
- Transcription is faithful: keep the writer's words and spelling, mark unreadable parts as [illegible].

## Security (never break these)

- Never read, print or edit `.env` or `.env*.local`. `.env.example` lists keys with empty values.
- Model keys stay server-side: route handlers only, never `NEXT_PUBLIC_`, never in client code.
- This repo is public. Never commit real personal data: no real handwritten pages, names or addresses. Real originals live in `private/` (git-ignored). Use made-up samples for demos and tests.
- Every free feature that costs money (model calls) must be capped server-side.

## How to work

1. Plan first: list the steps as numbered comments before writing code.
2. Keep changes small: one feature or fix per change.
3. Use semantic HTML and native elements first; every control works by keyboard.
4. Style with the CSS variables in `globals.css`; don't hard-code colours or spacing.
5. After editing, run `pnpm typecheck` and report the result.
6. Never commit, push, or rewrite git history. Roger reviews and commits.

## When to stop and ask

- A new dependency
- Anything touching keys, auth, billing or free-tier caps
- Moving code into `packages/`
- Requirements are unclear
- Choosing or changing an AI model, provider or tier (cost and data retention are my call)
- Before starting a new plan, run git status. If there are uncommitted changes, stop and tell me to commit them first.
