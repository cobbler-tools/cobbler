// OpenNext adapter config for Cloudflare Workers.
// Defaults only: every route is rendered on demand, so no cache storage is configured.
import { defineCloudflareConfig } from "@opennextjs/cloudflare";

export default defineCloudflareConfig();
