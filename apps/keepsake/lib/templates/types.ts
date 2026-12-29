// A template is one kind of handwritten document: recipe, letter, journal...
// The core pipeline (upload → transcribe → review → layout → export) is the same for all;
// each template only defines what to pull out of the page and how to lay it out.
export type TemplateId = "recipe";

// The small subset of JSON Schema that templates use to describe their fields.
export type FieldSchema =
  | { type: "string"; description?: string }
  | { type: "array"; items: FieldSchema; description?: string }
  | ObjectSchema;

export type ObjectSchema = {
  type: "object";
  properties: Record<string, FieldSchema>;
  required: string[];
  additionalProperties: false;
  description?: string;
};

// How one field is shown and edited on the review screen. Plain data, so it can
// be handed to the browser. `key` is the field's name in the transcribed JSON.
export type FieldSpec =
  | {
      key: string;
      label: string;                 // shown above the input, e.g. "Title"
      kind: "text" | "longText";     // one line, or several lines
      optional?: boolean;            // may be empty: not every page has it
    }
  | {
      key: string;
      label: string;                 // shown above the list, e.g. "Ingredients"
      kind: "list";                  // lines that can be edited, added, removed and reordered
      itemLabel: string;             // one line, e.g. "Ingredient" → "Ingredient 3", "Add ingredient"
      multiline?: boolean;           // lines are long (sentences), so give them a taller input
      optional?: boolean;
    };

export type Template<Fields> = {
  id: TemplateId;
  label: string;          // shown to the user, e.g. "Recipe"
  description: string;    // one line, shown when picking a template
  prompt: string;         // tells the vision model which fields to return as JSON
  schema: ObjectSchema;   // the JSON shape the model's answer must follow
  parse: (value: unknown) => Fields | null; // checks the model's answer; null if the shape is wrong
  fields: FieldSpec[];    // how the review screen shows and edits each field, in order
  empty: Fields;          // a blank set of fields, used before transcription
};
