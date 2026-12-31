// The model call of the transcribe step, server-side only. Never import this from client
// code: it reads the model key from the server environment.
// Template-agnostic: the template supplies the prompt, the JSON schema and the shape check.
// 1. Send image + template prompt to the vision model, asking for schema-shaped JSON.
//    One call per page, also when the template allows several documents on a page:
//    then the answer is a list of documents, in reading order.
// 2. Use the answer only if the model finished normally and every document passes the shape check.
// 3. Return the documents (always a list), or why not, as a status and a message for the visitor.
// The caller reserves a page against the free-use cap before calling this and gives it back
// if the answer is not ok. Nothing is stored here: the image is only passed on to the model.
import Anthropic from "@anthropic-ai/sdk";
import { betaJSONSchemaOutputFormat } from "@anthropic-ai/sdk/helpers/beta/json-schema";
import type { AutoParseableBetaOutputFormat } from "@anthropic-ai/sdk/lib/beta-parser";
import type { PageType } from "./pages";
import type { ObjectSchema, Template } from "./templates/types";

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

// One place to change the model. To compare, swap between:
//   "claude-haiku-5-5"   cheapest; no server-side refusal fallback
//   "claude-sonnet-5-6"  middle price
//   "claude-opus-5-6"    most capable; needs 30-day data retention on the API organisation
const TRANSCRIBE_MODEL: string = "claude-sonnet-5-6";

// Server-side refusal fallback is a beta that only some models support; Haiku is not one of them.
const SUPPORTS_REFUSAL_FALLBACK = ["claude-opus-5-6", "claude-sonnet-5-6"].includes(TRANSCRIBE_MODEL);

// Whether this server has a model key at all.
export function transcriptionConfigured(): boolean {
  return Boolean(process.env.ANTHROPIC_API_KEY);
}

export type Transcription =
  | { ok: true; documents: unknown[] } // each one has passed the template's shape check; never empty
  | { ok: false; status: number; message: string };

export async function transcribePage(
  template: Template<unknown>,
  bytes: Buffer,
  mediaType: PageType,
): Promise<Transcription> {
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
      return { ok: false, status: 502, message: "The page couldn't be transcribed. Please try again." };
    }

    // The model's answer is untrusted until the template has checked its shape.
    // A template with one document per page still answers with a list, of one.
    const answered = template.multiple ? readDocuments(message.parsed_output) : [message.parsed_output];
    const documents = answered?.map((item) => template.parse(item)) ?? [];
    if (answered === null || documents.some((document) => document === null)) {
      console.error("transcribe: answer did not match the template's shape");
      return { ok: false, status: 502, message: "The transcription came back in an unexpected shape. Please try again." };
    }
    if (documents.length === 0) {
      console.error("transcribe: no document found on the page");
      return { ok: false, status: 502, message: "Nothing could be transcribed from this page. Please try another photo." };
    }

    return { ok: true, documents };
  } catch (error) {
    // Log status only: never the image, the transcription or the key.
    if (error instanceof Anthropic.RateLimitError) {
      console.error("transcribe: rate limited");
      return { ok: false, status: 429, message: "The cobbler is busy right now. Please try again in a minute." };
    }
    if (error instanceof Anthropic.AuthenticationError) {
      console.error("transcribe: model key was rejected");
      return { ok: false, status: 500, message: "Transcription isn't working right now." };
    }
    if (error instanceof Anthropic.APIConnectionError) {
      console.error("transcribe: could not reach the model");
      return { ok: false, status: 502, message: "The transcription service couldn't be reached. Please try again." };
    }
    if (error instanceof Anthropic.APIError) {
      console.error(`transcribe: model API error ${error.status}`);
      return { ok: false, status: 502, message: "The page couldn't be transcribed. Please try again." };
    }
    console.error("transcribe: unexpected error while reading the model's answer");
    return { ok: false, status: 502, message: "The page couldn't be transcribed. Please try again." };
  }
}
