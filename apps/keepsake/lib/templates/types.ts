// A template is one kind of handwritten document: recipe, letter, journal...
// The core pipeline (upload → transcribe → review → layout → export) is the same for all;
// each template only defines what to pull out of the page and how to lay it out.
export type TemplateId = "recipe";

export type Template<Fields> = {
  id: TemplateId;
  label: string;          // shown to the user, e.g. "Recipe"
  description: string;    // one line, shown when picking a template
  prompt: string;         // tells the vision model which fields to return as JSON
  empty: Fields;          // a blank set of fields, used before transcription
};
