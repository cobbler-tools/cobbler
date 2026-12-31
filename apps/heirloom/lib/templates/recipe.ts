import { RecipeLayout } from "./recipe-layout";
import { parseSections, sectionsSchema, type TranscribedSection } from "./sections";
import type { BlockSpec, Template } from "./types";

// Fields the vision model returns for a handwritten recipe.
// Family recipes are often written in parts ("Pâte.", "Surface."), and a part may
// put its method before its ingredients. `sections` keeps that exactly as written;
// a plain recipe is one unlabeled section.
export type RecipeFields = {
  language: string; // the language the recipe is written in, e.g. "fr"
  title: string;
  servings?: string;
  sections: TranscribedSection[];
  notes?: string;
};

// The two kinds of block a recipe section can hold.
const RECIPE_BLOCKS: BlockSpec[] = [
  { kind: "ingredients", heading: "Ingredients", addLabel: "New ingredient list", itemLabel: "Ingredient", role: "aside" },
  { kind: "method", heading: "Method", addLabel: "New method", itemLabel: "Step", multiline: true, ordered: true, role: "main" },
];

// The model's answer is untrusted: accept it only if it has exactly this shape.
function parseRecipe(value: unknown): RecipeFields | null {
  if (typeof value !== "object" || value === null) return null;
  const { language, title, servings, sections, notes } = value as Record<string, unknown>;

  if (typeof language !== "string" || typeof title !== "string") return null;
  if (servings !== undefined && typeof servings !== "string") return null;
  if (notes !== undefined && typeof notes !== "string") return null;
  const parsedSections = parseSections(sections, RECIPE_BLOCKS);
  if (parsedSections === null) return null;

  return {
    language,
    title,
    sections: parsedSections,
    ...(servings !== undefined && { servings }),
    ...(notes !== undefined && { notes }),
  };
}

// What to return for one recipe. Shared by the one-recipe and several-recipes prompts.
const RECIPE_RULES =
  "For each recipe return: language (the language it is written in, as a two-letter code such as \"en\" or \"fr\"), " +
  "title, servings (if shown), sections, notes (anything else that belongs to that recipe). " +
  "A recipe is written in one or more sections; a plain recipe is a single section. " +
  "Keep the sections and their order exactly as written. " +
  "A section label (for example a word like \"Pâte.\" or \"Icing:\" set apart above a part of the recipe) is a heading: " +
  "put it in that section's label exactly as written, never as an ingredient line or a step, and never joined onto one. " +
  "Never invent a label: a part the writer did not label stays without one. " +
  "For a section without a label you may give suggestedLabel, a short label of your own in the language of the page; " +
  "never give suggestedLabel when the section has a label. " +
  "Inside a section, return blocks in the order they appear on the page: an \"ingredients\" block (one string per line) " +
  "or a \"method\" block (one string per step). If the method is written before the ingredients, the method block comes first. " +
  "A method line belongs to the section it is written in, never to the whole recipe: do not move it to another section. " +
  "Do not correct or modernize the wording. Mark anything you cannot read as [illegible].";

export const recipeTemplate: Template<RecipeFields> = {
  id: "recipe",
  label: "Recipe",
  description: "A handwritten recipe card, turned into a clean cookbook page.",
  prompt: "Transcribe this handwritten recipe exactly as written. " + RECIPE_RULES,
  schema: {
    type: "object",
    properties: {
      language: { type: "string", description: "The language the recipe is written in: a two-letter ISO 639-1 code, e.g. \"fr\"." },
      title: { type: "string" },
      servings: { type: "string", description: "Only if the page shows it." },
      sections: sectionsSchema(RECIPE_BLOCKS, {
        sections: "The parts of the recipe, in the order written. A plain recipe has one.",
        label: "The section's heading exactly as written. Leave out if the writer gave none.",
        suggestedLabel: "Only for a section without a label: a short label of your own, in the language of the page.",
        blocks: "The section's content, in the order it appears on the page.",
        kind: "\"ingredients\" for a list of ingredients, \"method\" for instructions.",
        lines: "One string per ingredient line, or one per step.",
      }),
      notes: { type: "string", description: "Anything else written for this recipe." },
    },
    required: ["language", "title", "sections"],
    additionalProperties: false,
  },
  parse: parseRecipe,
  fields: [
    { key: "title", label: "Title", kind: "text", heading: true },
    { key: "servings", label: "Servings", kind: "text", optional: true },
    { key: "sections", label: "Sections", kind: "sections", sectionLabel: "Section", blocks: RECIPE_BLOCKS },
    { key: "notes", label: "Notes", kind: "longText", optional: true },
  ],
  Layout: RecipeLayout,
  empty: { language: "en", title: "", sections: [] },
  // The headings the template adds to the page, in the recipe's own language.
  words: {
    en: { ingredients: "Ingredients", method: "Method", notes: "Notes" },
    fr: { ingredients: "Ingrédients", method: "Préparation", notes: "Notes" },
  },
  // How a recipe book points to where a recipe carries on: "see page 12", "voir page 2".
  // The words common to every document ("suite", "cont'd", "T.S.V.P.") are in lib/continuity.ts.
  continuation: {
    onward: {
      en: ["see page"],
      fr: ["voir page"],
    },
  },
  multiple: {
    prompt:
      "This handwritten page may hold one recipe or several. Transcribe every recipe on it exactly as written, " +
      "in reading order. Return each recipe separately: never merge two recipes into one, and keep each one's own title. " +
      "Parts of one recipe (its sections) stay inside that recipe: they are not separate recipes. " +
      RECIPE_RULES,
    one: "recipe",
    many: "recipes",
  },
};
