// A template is one kind of handwritten document: recipe, letter, journal...
// The core pipeline (upload → transcribe → review → layout → export) is the same for all;
// each template only defines what to pull out of the page and how to lay it out.
import type { ComponentType } from "react";

export type TemplateId = "recipe";

// The small subset of JSON Schema that templates use to describe their fields.
export type FieldSchema =
  | { type: "string"; enum?: string[]; description?: string }
  | { type: "boolean"; description?: string } // used only by the core's own fields (lib/transcribe.ts)
  | { type: "array"; items: FieldSchema; description?: string }
  | ObjectSchema;

export type ObjectSchema = {
  type: "object";
  properties: Record<string, FieldSchema>;
  required: string[];
  additionalProperties: false;
  description?: string;
};

// How one field is labelled and edited on the keepsake page. Plain data, so it can
// be handed to the browser. `key` is the field's name in the transcribed JSON.
export type FieldSpec =
  | {
      key: string;
      label: string;                 // shown above the input, e.g. "Title"
      kind: "text" | "longText";     // one line, or several lines
      heading?: boolean;             // shown as a heading (e.g. a title): a single full stop at its
                                     // end is not displayed or printed, though it stays in the text
      optional?: boolean;            // may be empty: not every page has it
    }
  | {
      key: string;
      label: string;                 // shown above the list, e.g. "Ingredients"
      kind: "list";                  // lines that can be edited, added, removed and reordered
      itemLabel: string;             // one line, e.g. "Ingredient" → "Ingredient 3", "Add ingredient"
      multiline?: boolean;           // lines are long (sentences), so give them a taller input
      optional?: boolean;
    }
  | {
      key: string;
      label: string;                 // names the field, e.g. "Sections"
      kind: "sections";              // parts of the document in the order written, each with an
                                     // optional label and blocks of lines (see lib/templates/sections.ts)
      sectionLabel: string;          // one part, e.g. "Section" → "Section 2"
      blocks: BlockSpec[];           // the kinds of block a section can hold
      optional?: boolean;
    };

// One kind of block inside a section, e.g. a recipe's ingredients or its method.
export type BlockSpec = {
  kind: string;                      // its name in the transcribed JSON, e.g. "ingredients"
  heading: string;                   // the heading a new block starts with, e.g. "Ingredients".
                                     // These are the template's words, not the writer's.
  addLabel: string;                  // the button that adds one to a section, in plain words:
                                     // e.g. "New ingredient list" (not the same as adding a line)
  itemLabel: string;                 // one line, e.g. "Ingredient"
  multiline?: boolean;               // lines are long (sentences)
  ordered?: boolean;                 // numbered lines
  role: "aside" | "main";            // styled as keepsake-aside or keepsake-main
};

// What a template's keepsake layout receives from the core: the editable pieces
// to place, by field key. The core owns the editing; the layout only decides where
// each field goes and under which heading.
export type LayoutProps = {
  Text: ComponentType<{ field: string }>;                     // a "text" or "longText" field
  List: ComponentType<{ field: string; ordered?: boolean }>;  // a "list" field, as <ul> or <ol>
  Sections: ComponentType<{ field: string }>;                 // a "sections" field: labels, blocks and lines
  Heading: ComponentType<{ field: string }>;                  // the heading above a field: starts as the
                                                              // field's label; the visitor can change or clear it
  isEmpty: (field: string) => boolean;                        // nothing to print for this field
};

// A template's layout is its typed content only, as semantic markup. The core
// wraps it in the frame that always shows the original page, and styles it
// through these shared class names, so every page style works for every template.
// Put data-empty="true" on a block whose field is empty: it is then not printed.
//   keepsake-heading  the top block      keepsake-title  the main title
//   keepsake-meta     a line under it
//   keepsake-aside    short reference material (e.g. ingredients)
//   keepsake-main     the main text (e.g. steps)
//   (a "sections" field puts keepsake-aside / keepsake-main on its blocks itself)
//   keepsake-note     closing remarks
export type Layout = ComponentType<LayoutProps>;

export type Template<Fields> = {
  id: TemplateId;
  label: string;          // shown to the user, e.g. "Recipe"
  description: string;    // one line, shown when picking a template
  prompt: string;         // tells the vision model which fields to return as JSON
  schema: ObjectSchema;   // the JSON shape the model's answer must follow
  parse: (value: unknown) => Fields | null; // checks the model's answer; null if the shape is wrong
  fields: FieldSpec[];    // how each field is labelled and edited on the keepsake page
  Layout: Layout;         // the typed content of the keepsake page
  empty: Fields;          // a blank set of fields, used before transcription
  // Set when one page may hold several of this document (e.g. three recipes on a card).
  // The core then asks for a list, in reading order; `schema`, `parse` and `fields`
  // still describe a single document.
  // The template's own words that print on the keepsake (block headings, field headings),
  // per language: { fr: { ingredients: "Ingrédients", notes: "Notes" } }. Keys are block
  // kinds and field keys. The model reports the page's language in a `language` field
  // (a two-letter code), which the template's schema must then ask for. A missing
  // language or word falls back to "en", then to the spec's own heading or label.
  words?: Record<string, Record<string, string>>;
  // Continued documents (lib/continuity.ts): the words writers of this kind of document use
  // for "this carries on", per language, added to the ones common to every document.
  //   markers  may begin the rest or end what came before: { en: ["continued"] }
  //   onward   only ever point to a page that follows: { en: ["see page"] }
  // A marker never changes a title: titles are shown and saved exactly as written.
  continuation?: { markers?: Record<string, string[]>; onward?: Record<string, string[]> };
  multiple?: {
    prompt: string;       // used instead of `prompt`: must say to return each document separately
    one: string;          // the noun the core uses for one document, e.g. "recipe"
    many: string;         // and for several, e.g. "recipes"
  };
};
