// The shape of a "sections" field, shared by every template that uses one.
// A document is kept as the writer laid it out: sections in the order written, each
// with its label (if the writer gave it one) and its blocks of lines in the order
// they appear. The template names the kinds of block and supplies the wording;
// the core owns the shape, so review, layout and editing work for every template.
import type { BlockSpec, FieldSchema } from "./types";

// What the model returns for one section.
export type TranscribedSection = {
  label?: string;          // the heading as written; absent if the writer gave none
  suggestedLabel?: string; // the model's own idea for an unlabeled section: never the writer's words
  blocks: { kind: string; lines: string[] }[];
};

// Wording for the model, in the template's own terms.
export type SectionsWording = {
  sections: string;
  label: string;
  suggestedLabel: string;
  blocks: string;
  kind: string;
  lines: string;
};

// The JSON schema for a sections field with these kinds of block.
export function sectionsSchema(blocks: BlockSpec[], wording: SectionsWording): FieldSchema {
  return {
    type: "array",
    description: wording.sections,
    items: {
      type: "object",
      properties: {
        label: { type: "string", description: wording.label },
        suggestedLabel: { type: "string", description: wording.suggestedLabel },
        blocks: {
          type: "array",
          description: wording.blocks,
          items: {
            type: "object",
            properties: {
              kind: { type: "string", enum: blocks.map((block) => block.kind), description: wording.kind },
              lines: { type: "array", items: { type: "string" }, description: wording.lines },
            },
            required: ["kind", "lines"],
            additionalProperties: false,
          },
        },
      },
      required: ["blocks"],
      additionalProperties: false,
    },
  };
}

// The model's answer is untrusted: accept sections only if they have exactly this shape.
export function parseSections(value: unknown, blocks: BlockSpec[]): TranscribedSection[] | null {
  if (!Array.isArray(value)) return null;
  const kinds = blocks.map((block) => block.kind);
  const sections: TranscribedSection[] = [];

  for (const item of value) {
    if (typeof item !== "object" || item === null) return null;
    const { label, suggestedLabel, blocks: rawBlocks } = item as Record<string, unknown>;
    if (label !== undefined && typeof label !== "string") return null;
    if (suggestedLabel !== undefined && typeof suggestedLabel !== "string") return null;
    if (!Array.isArray(rawBlocks)) return null;

    const parsedBlocks: TranscribedSection["blocks"] = [];
    for (const rawBlock of rawBlocks) {
      if (typeof rawBlock !== "object" || rawBlock === null) return null;
      const { kind, lines } = rawBlock as Record<string, unknown>;
      if (typeof kind !== "string" || !kinds.includes(kind)) return null;
      if (!Array.isArray(lines) || !lines.every((line) => typeof line === "string")) return null;
      parsedBlocks.push({ kind, lines });
    }

    sections.push({
      blocks: parsedBlocks,
      ...(label !== undefined && { label }),
      ...(suggestedLabel !== undefined && { suggestedLabel }),
    });
  }
  return sections;
}
