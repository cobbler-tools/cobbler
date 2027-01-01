// Free-use limits. Each free page is a paid model call, so these bound what free use can cost.
// Days are UTC days.

// Each verified email has a plan (the `plan` column of `emails`, set by hand: see
// sql/003_plans.sql). The plan is always read from the database, never from the browser.
export const PLANS = ["free", "comped", "dev"] as const;
export type Plan = (typeof PLANS)[number];

export function isPlan(value: unknown): value is Plan {
  return typeof value === "string" && (PLANS as readonly string[]).includes(value);
}

// How many pages one verified email can transcribe in a day, by plan.
// null means no per-person limit; the global budget below still applies to everyone.
export const PAGES_PER_DAY_BY_PLAN: Record<Plan, number | null> = {
  free: 5,
  comped: 50,
  dev: null,
};

// Backstop: how many free pages one network address can transcribe in a day,
// across every email used from it. Only for the plans listed: an invited or
// development account is trusted by its email alone.
export const FREE_PAGES_PER_IP_PER_DAY = 20;
export const PLANS_WITH_NETWORK_BACKSTOP: readonly Plan[] = ["free"];

// How many pages everyone together, on every plan, can transcribe in a day.
// This is the hard ceiling on cost. Past it, transcription pauses until the next day.
export const FREE_PAGES_GLOBAL_PER_DAY = 100;

// What a person reads when the day's reading is used up and pages are left waiting.
export const READING_USED_UP_WORDS =
  "That's all the reading for today. The rest are safely kept, and they'll be read the next time you visit.";

// The library: saved pages (sql/004_library.sql). Saving makes no model call, so it never
// uses up free pages; these limits bound storage instead.

// Which plans may save. All of them during the private test; narrow it here later.
export const PLANS_THAT_CAN_SAVE: readonly Plan[] = ["free", "comped", "dev"];

// How many pages one account can keep saved, by plan.
// null means no per-account limit; the global ceiling below still applies to everyone.
export const SAVED_PAGES_BY_PLAN: Record<Plan, number | null> = {
  free: 25,
  comped: 500,
  dev: null,
};

// How many pages can be saved in total, across every account. Past it, saving pauses.
export const SAVED_PAGES_GLOBAL = 5000;

// The largest `fields` JSON accepted for one saved recipe. A long handwritten recipe is a
// few kilobytes; this is far above that and well below anything that would strain a row.
export const MAX_RECIPE_FIELDS_BYTES = 256 * 1024;

// How many recipes one saved page can hold, and the largest JSON for all of them together.
// Both only bound what one request can make the server read and store.
export const MAX_RECIPES_PER_PAGE = 30;
export const MAX_PAGE_RECIPES_BYTES = 1024 * 1024;

// Sign-in codes.
export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;

// Sign-in links: sent in the same email as the code, so they add no email and no request.
export const LINK_TTL_MINUTES = 15;

// Code requests, so the gate cannot be used to flood an inbox.
export const CODE_REQUESTS_PER_EMAIL_PER_MINUTE = 1;
export const CODE_REQUESTS_PER_EMAIL_PER_HOUR = 3;
export const CODE_REQUESTS_PER_IP_PER_HOUR = 10;

// Code emails per day in total. The email service's free tier allows 100 a day.
export const CODE_EMAILS_GLOBAL_PER_DAY = 80;

// How long a sign-in lasts.
export const SESSION_DAYS = 30;
