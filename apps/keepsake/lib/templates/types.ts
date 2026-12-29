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

export type Template<Fields> = {
  id: TemplateId;
  label: string;          // shown to the user, e.g. "Recipe"
  description: string;    // one line, shown when picking a template
  prompt: string;         // tells the vision model which fields to return as JSON
  schema: ObjectSchema;   // the JSON shape the model's answer must follow
  parse: (value: unknown) => Fields | null; // checks the model's answer; null if the shape is wrong
  empty: Fields;          // a blank set of fields, used before transcription
};
