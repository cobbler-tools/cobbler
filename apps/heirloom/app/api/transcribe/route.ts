// Transcribe step of the core pipeline. Template-agnostic: the template supplies
// the prompt, the JSON schema and the shape check.
// 1. Refuse early if the server has no model key or the visitor is not signed in.
// 2. Read the form: the page image and the template id.
// 3. Check the image's size and real type (by its first bytes, not the browser's claim).
// 3b. Duplicate check: if the visitor has already saved exactly this image (same sha-256,
//    computed here from the uploaded bytes), say so instead of transcribing: no model call,
//    no free page used. `again=1` skips the check ("Transcribe again anyway").
// 4. Usage cap: reserve one of the email's pages for today, or refuse. The email's plan
//    (free, comped, dev) sets its limit; it comes from the database, never from the request.
// 5. Send image + template prompt to the vision model, asking for schema-shaped JSON.
//    One call per page, also when the template allows several documents on a page:
//    then the answer is a list of documents, in reading order.
// 6. Use the answer only if the model finished normally and every document passes the shape check.
// 7. Return the documents (always a list), or give the reserved page back if anything failed.
//    The image is never stored: it lives in memory for this request only.
import { createHash } from "node:crypto";
import Anthropic from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import { MAX_PAGE_BYTES, MAX_PAGE_LABEL, PAGE_TYPES_LABEL, sniffPageType } from "../../../lib/pages";
import { getTemplate } from "../../../lib/templates";
import type { AutoParseableBetaOutputFormat } from "@anthropic-ai/sdk/lib/beta-parser";
import type { ObjectSchema } from "../../../lib/templates/types";
import { refundPage, reservePage, visitorId } from "../../../lib/free-pages";
import { duplicateAnswer, findSavedCopy } from "../../../lib/library";
import { fail } from "../../../lib/respond";
import { getSession } from "../../../lib/session";

// The SDK helper infers a TypeScript type from a literal schema. Ours comes from
// whichever template was asked for, so the answer is typed `unknown` and the
// template's own `parse` does the checking.
const toOutputFormat = betaJSONSchemaOutputFormat as unknown as (
  schema: ObjectSchema,
) => AutoParseableBetaOutputFormat<unknown>;

// For templates that allow several documents on one page: the model's answer must be
// an object at the top, so the list sits under this key.
const DOCUMENTS_KEY = "documents";

function listSchema(item: ObjectSchema): ObjectSchema {
  return {
    type: "object",
    properties: {
      [DOCUMENTS_KEY]: { type: "array", items: item, description: "One entry per document, in reading order." },
    },
    required: [DOCUMENTS_KEY],
    additionalProperties: false,
  };
}

// The documents in the model's answer, unchecked; null if the answer isn't a list of them.
function readDocuments(answer: unknown): unknown[] | null {
  if (typeof answer !== "object" || answer === null) return null;
  const list = (answer as Record<string, unknown>)[DOCUMENTS_KEY];
  return Array.isArray(list) ? list : null;
}

export const runtime = "nodejs";
export const maxDuration = 60;

// One place to change the model. To compare, swap between:
//   "claude-haiku-5-5"   cheapest; no server-side refusal fallback
//   "claude-sonnet-5-6"  middle price
//   "claude-opus-5-6"    most capable; needs 30-day data retention on the API organisation
const TRANSCRIBE_MODEL: string = "claude-sonnet-5-6";

// Server-side refusal fallback is a beta that only some models support; Haiku is not one of them.
const SUPPORTS_REFUSAL_FALLBACK = ["claude-opus-5-6", "claude-sonnet-5-6"].includes(TRANSCRIBE_MODEL);

export async function POST(request: Request) {
  if (!process.env.ANTHROPIC_API_KEY) {
    return fail(503, "Transcription isn't configured on this server yet.");
  }

  // Free transcription is for signed-in visitors: the cap counts per verified email.
  const session = await getSession();
  if (!session) return fail(401, "Sign in with your email to transcribe.");

  // Refuse oversized bodies before buffering them (the form adds a little overhead).
  const declaredLength = Number(request.headers.get("content-length") ?? 0);
  if (declaredLength > MAX_PAGE_BYTES + 64 * 1024) {
    return fail(413, `That page is too large. The limit is ${MAX_PAGE_LABEL}.`);
  }

  let form: FormData;
  try {
    form = await request.formData();
  } catch {
    return fail(400, "The upload couldn't be read. Please try again.");
  }

  const page = form.get("page");
  const templateId = form.get("template");
  if (!(page instanceof File) || page.size === 0) return fail(400, "No page was sent.");

  const template = typeof templateId === "string" ? getTemplate(templateId) : undefined;
  if (!template) return fail(400, "Unknown document type.");

  if (page.size > MAX_PAGE_BYTES) {
    return fail(413, `That page is too large. The limit is ${MAX_PAGE_LABEL}.`);
  }

  const bytes = Buffer.from(await page.arrayBuffer());
  const mediaType = sniffPageType(bytes);
  if (!mediaType) return fail(415, `That file isn't a supported image. Use ${PAGE_TYPES_LABEL}.`);

  // Already saved by this visitor? Answer before anything is reserved or sent to the model.
  if (form.get("again") !== "1") {
    const copy = await findSavedCopy(session.emailId, createHash("sha256").update(bytes).digest("hex"));
    if (copy) return duplicateAnswer(copy);
  }

  // ───────────────────────────────────────────────────────────────────────
  // FREE-USE CAP. Everything past this point costs money, so a page is
  // reserved first and given back in `finally` unless the transcription succeeds.
  // ───────────────────────────────────────────────────────────────────────
  const ipHash = visitorId(request);
  const reservation = await reservePage(session.emailId, ipHash);
  if (!reservation.ok) {
    if (reservation.reason === "visitor") {
      return fail(429, `You've used today's ${reservation.limit} pages. Come back tomorrow.`);
    }
    if (reservation.reason === "network") {
      return fail(429, "Too many pages from this network today. Please come back tomorrow.");
    }
    if (reservation.reason === "global") {
      return fail(429, "Free transcription is paused for today. Please come back tomorrow.");
    }
    return fail(503, "Free transcription is unavailable right now. Please try again later.");
  }

  let succeeded = false;
  try {
    const client = new Anthropic(); // reads ANTHROPIC_API_KEY from the server environment
    const message = await client.beta.messages.parse({
      model: TRANSCRIBE_MODEL,
      max_tokens: 16000,
      // Where supported: if the model declines for policy reasons, the API retries on a fallback model.
      ...(SUPPORTS_REFUSAL_FALLBACK && {
        betas: ["server-side-fallback-2026-07-01" as const],
        fallbacks: "default" as const,
      }),
      output_config: {
        effort: "medium",
        format: toOutputFormat(template.multiple ? listSchema(template.schema) : template.schema),
      },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: mediaType, data: bytes.toString("base64") } },
            { type: "text", text: template.multiple?.prompt ?? template.prompt },
          ],
        },
      ],
    });

    if (message.stop_reason !== "end_turn") {
      console.error(`transcribe: model stopped with ${message.stop_reason}`);
      return fail(502, "The page couldn't be transcribed. Please try again.");
    }

    // The model's answer is untrusted until the template has checked its shape.
    // A template with one document per page still answers with a list, of one.
    const answered = template.multiple ? readDocuments(message.parsed_output) : [message.parsed_output];
    const documents = answered?.map((item) => template.parse(item)) ?? [];
    if (answered === null || documents.some((document) => document === null)) {
      console.error("transcribe: answer did not match the template's shape");
      return fail(502, "The transcription came back in an unexpected shape. Please try again.");
    }
    if (documents.length === 0) {
      console.error("transcribe: no document found on the page");
      return fail(502, "Nothing could be transcribed from this page. Please try another photo.");
    }

    succeeded = true;
    // `plan` is sent for display only. `freePagesLeft` is null when the plan has no per-person limit.
    return Response.json({
      template: template.id,
      documents,
      plan: reservation.plan,
      freePagesLeft: reservation.left,
    });
  } catch (error) {
    // Log status only: never the image, the transcription or the key.
    if (error instanceof Anthropic.RateLimitError) {
      console.error("transcribe: rate limited");
      return fail(429, "The cobbler is busy right now. Please try again in a minute.");
    }
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("transcribe: model key was rejected");
      return fail(500, "Transcription isn't working right now.");
    }
    if (error instanceof Anthropic.APIConnectionError) {
      console.error("transcribe: could not reach the model");
      return fail(502, "The transcription service couldn't be reached. Please try again.");
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`transcribe: model API error ${error.status}`);
      return fail(502, "The page couldn't be transcribed. Please try again.");
    }
    console.error("transcribe: unexpected error while reading the model's answer");
    return fail(502, "The page couldn't be transcribed. Please try again.");
  } finally {
    // A failed transcription doesn't use up a free page.
    if (!succeeded) await refundPage(session.emailId, ipHash, reservation.plan);
  }
}
