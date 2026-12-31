// PreToolUse hook for Bash: blocks shell commands that touch secrets, real family pages, or the guardrail files.
// Closes two gaps: a Read deny doesn't stop `cat .env`, and an Edit deny doesn't stop `sed`/`echo >` in the shell.
// 1. read the tool call Claude Code sends as JSON on stdin
// 2. pull out the shell command
// 3. if it touches .env (not .env.example), the repo's private/ folder, or .local-originals/, block with exit code 2
// 4. if it mentions .claude/ or CLAUDE.md, block with exit code 2 (the agent uses Read for those)
let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const command = JSON.parse(raw)?.tool_input?.command ?? "";
const touchesSecrets =
  // .env only as a file name: at the start, or after a space, slash, quote or =
  /(^|[\s\/'"=])\.env(?!\.example)\b/.test(command) ||
  // private/ only as the repo's own folder (not /private/tmp on a Mac)
  /(^|[\s'"])(\.\/)?private\//.test(command) ||
  // saved family pages in dev
  /\.local-originals\//.test(command);
if (touchesSecrets) {
  console.error("Blocked: this command touches a secrets file, private/ or .local-originals/. Use .env.example for key names.");
  process.exit(2);
}
const touchesGuardrails = /\.claude\//.test(command) || /CLAUDE\.md/.test(command);
if (touchesGuardrails) {
  console.error("Blocked: the shell can't touch .claude/ or CLAUDE.md. Use the Read tool to view them; only Roger edits them.");
  process.exit(2);
}
process.exit(0);
