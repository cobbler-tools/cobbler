// PreToolUse hook for Bash: blocks any shell command that touches a secrets file.
// Closes the gap where a Read deny doesn't stop `cat .env` in the shell.
// 1. read the tool call Claude Code sends as JSON on stdin
// 2. pull out the shell command
// 3. if it mentions .env (but not .env.example), block with exit code 2
let raw = "";
for await (const chunk of process.stdin) raw += chunk;
const command = JSON.parse(raw)?.tool_input?.command ?? "";
const touchesSecrets = /\.env(?!\.example)\b/.test(command) || /(^|\/)private\//.test(command);
if (touchesSecrets) {
  console.error("Blocked: this command touches a secrets file or private/. Use .env.example for key names.");
  process.exit(2);
}
process.exit(0);
