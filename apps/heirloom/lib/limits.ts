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

// Sign-in codes.
export const CODE_TTL_MINUTES = 10;
export const CODE_MAX_ATTEMPTS = 5;

// Code requests, so the gate cannot be used to flood an inbox.
export const CODE_REQUESTS_PER_EMAIL_PER_MINUTE = 1;
export const CODE_REQUESTS_PER_EMAIL_PER_HOUR = 3;
export const CODE_REQUESTS_PER_IP_PER_HOUR = 10;

// Code emails per day in total. The email service's free tier allows 100 a day.
export const CODE_EMAILS_GLOBAL_PER_DAY = 80;

// How long a sign-in lasts.
export const SESSION_DAYS = 30;
