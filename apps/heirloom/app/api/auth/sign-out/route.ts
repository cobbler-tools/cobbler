// Email gate: sign out by clearing the session cookie.
import { endSession } from "../../../../lib/session";

export const runtime = "nodejs";

export async function POST() {
  await endSession();
  return Response.json({ signedOut: true });
}
