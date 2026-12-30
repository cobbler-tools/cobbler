// For client components: the server's error text, if the response carries one
// in the expected shape ({ error: string }); otherwise the fallback.
export async function readError(response: Response, fallback: string): Promise<string> {
  try {
    const body: unknown = await response.json();
    if (typeof body === "object" && body !== null && "error" in body && typeof body.error === "string") {
      return body.error;
    }
  } catch {
    // not JSON: use the fallback
  }
  return fallback;
}
