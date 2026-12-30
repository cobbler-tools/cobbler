// The private-test allow-list, server-side only.
// ALLOWED_EMAILS is a comma-separated list of addresses that may sign in.
// Empty or unset means nobody: the gate fails closed.

// `email` must already be normalised (trimmed, lower-cased): see normaliseEmail.
export function isAllowedEmail(email: string): boolean {
  const allowed = (process.env.ALLOWED_EMAILS ?? "")
    .split(",")
    .map((entry) => entry.trim().toLowerCase())
    .filter((entry) => entry !== "");
  return allowed.includes(email);
}

export const NOT_ALLOWED_MESSAGE = "This is a private test. Ask Roger for access.";
