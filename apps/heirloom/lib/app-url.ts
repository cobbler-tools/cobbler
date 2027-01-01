// The site's own address, server-side only. It comes from APP_URL and never from the
// request, whose Host header a sender can forge.
// 1. appOrigin: the checked origin ("https://heirloom.example"), or null when APP_URL is
//    missing or not an https address. Callers must then refuse.
// 2. Development only: a missing APP_URL means the local dev server, and http is allowed
//    (for example a phone on the same network).
// 3. fromThisSite: whether a request was sent by one of this site's own pages. Sign-in
//    routes use it so another site cannot sign a visitor in to an account of its choosing.

const DEV_ORIGIN = "http://localhost:3010";

export function appOrigin(): string | null {
  const development = process.env.NODE_ENV === "development";
  const value = process.env.APP_URL?.trim();
  if (!value) return development ? DEV_ORIGIN : null;

  try {
    const url = new URL(value);
    if (url.protocol === "https:" || (development && url.protocol === "http:")) return url.origin;
  } catch {
    // not an address: refuse below
  }
  return null;
}

// Browsers send Origin with every POST a page makes with fetch. A request without it, or
// with another site's, is not from our pages.
export function fromThisSite(request: Request): boolean {
  const origin = appOrigin();
  if (!origin) {
    console.error("app-url: APP_URL is not set to an https address");
    return false;
  }
  return request.headers.get("origin") === origin;
}

export const NOT_FROM_THIS_SITE_MESSAGE = "Sign-in only works from Heirloom's own pages. Open Heirloom and try again.";
