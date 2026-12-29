// Small helpers shared by the route handlers.

// Every error leaves a route in the same shape: { error: "message for the visitor" }.
export function fail(status: number, error: string): Response {
  return Response.json({ error }, { status });
}

// The request body as a plain object, or null if it is not JSON or not an object.
export async function readJsonObject(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body: unknown = await request.json();
    if (typeof body !== "object" || body === null || Array.isArray(body)) return null;
    return body as Record<string, unknown>;
  } catch {
    return null;
  }
}
