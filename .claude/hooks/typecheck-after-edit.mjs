// PostToolUse hook for Edit/Write: type-checks the repo after every change.
// 1. run `pnpm typecheck` from the project root
// 2. pass: exit 0, nothing shown
// 3. fail: send the errors back to Claude (exit 2) so it fixes them before moving on
import { execSync } from "node:child_process";
const root = process.env.CLAUDE_PROJECT_DIR ?? process.cwd();
try {
  execSync("pnpm typecheck", { cwd: root, stdio: "pipe" });
  process.exit(0);
} catch (err) {
  const out = `${err.stdout ?? ""}${err.stderr ?? ""}`.slice(-4000);
  console.error(`Type-check failed after your edit. Fix these before continuing:\n${out}`);
  process.exit(2);
}
