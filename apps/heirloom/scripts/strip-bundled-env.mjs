// Run between `opennextjs-cloudflare build` and `deploy`.
// The OpenNext build copies the values from local env files into
// .open-next/cloudflare/next-env.mjs, which is bundled into the Worker and used
// as a fallback for anything not set in Cloudflare. For production we want
// neither: local secrets must not be uploaded, and a missing secret must fail
// closed instead of quietly using a local value.
// 1. Replace the file with empty exports.
// 2. Read it back and stop the deploy if it is not exactly what we wrote.
// Never prints the file's contents.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const appDir = join(dirname(fileURLToPath(import.meta.url)), "..");
const target = join(appDir, ".open-next", "cloudflare", "next-env.mjs");
const EMPTY = "export const production = {};\nexport const development = {};\nexport const test = {};\n";

if (!existsSync(target)) {
  // The adapter's layout may have changed: do not deploy on a guess.
  console.error(`strip-bundled-env: ${target} not found. Run the build first, or check where the adapter now writes env values.`);
  process.exit(1);
}

writeFileSync(target, EMPTY);

if (readFileSync(target, "utf-8") !== EMPTY) {
  console.error("strip-bundled-env: could not empty the bundled env file. Deploy stopped.");
  process.exit(1);
}

console.log("strip-bundled-env: bundled env values removed; the Worker will use only what is set in Cloudflare.");
