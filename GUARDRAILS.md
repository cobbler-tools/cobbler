# Guardrails

How agents are kept on track in this repo. Two kinds of rules:

- **Guidance** (the model reads it and usually follows it): CLAUDE.md, `.claude/rules/`, skills
- **Deterministic** (software enforces it, the model gets no vote): permissions, hooks, CI

| Layer | File | Kind | Status |
| --- | --- | --- | --- |
| Core rules | `CLAUDE.md` | Guidance, always loaded | ✅ |
| Scoped rules | `.claude/rules/next-app-router.md` | Guidance, loads on matching files | ✅ |
| Permissions | `.claude/settings.json` | Deterministic, checked before every tool call | ✅ |
| Hooks | `.claude/hooks/block-secrets-in-shell.mjs`, `typecheck-after-edit.mjs` | Deterministic, your scripts on events | ✅ |
| Subagents | `.claude/agents/` | Guidance, separate context (coder, tester, reviewer) | Planned |
| Skills | `.claude/skills/` | Guidance, loads when the task matches | Planned |
| CI | `.github/workflows/` | Deterministic, blocks merges | Planned |

## Where does a rule go?

1. Must it never happen? → permission deny or hook
2. Must code always pass a check? → hook after edit + CI
3. Applies to almost every task? → `CLAUDE.md` (keep it short)
4. Only for certain files? → `.claude/rules/` with `paths:`
5. A recipe for one kind of job? → skill

## Known gotchas

- A `Read` deny blocks the Read tool, not `cat` in the shell. `block-secrets-in-shell.mjs` closes that gap.
- Deny always beats allow. `Read(.env.*)` would also block `.env.example`, so rules name `.env` and `.env*.local`.
- `Bash(git *)` would allow `git push`. Allow rules name exact commands.
- Loaded is not followed. Anything critical lives in the deterministic layer.
