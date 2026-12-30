import { RecipeLayout } from "./recipe-layout";
import type { Template } from "./types";

// Fields the vision model returns for a handwritten recipe card.
export type RecipeFields = {
  title: string;
  servings?: string;
  ingredients: string[];
  steps: string[];
  notes?: string;
};

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.every((item) => typeof item === "string");
}

// The model's answer is untrusted: accept it only if it has exactly this shape.
function parseRecipe(value: unknown): RecipeFields | null {
  if (typeof value !== "object" || value === null) return null;
  const { title, servings, ingredients, steps, notes } = value as Record<string, unknown>;

  if (typeof title !== "string") return null;
  if (!isStringArray(ingredients) || !isStringArray(steps)) return null;
  if (servings !== undefined && typeof servings !== "string") return null;
  if (notes !== undefined && typeof notes !== "string") return null;

  return {
    title,
    ingredients,
    steps,
    ...(servings !== undefined && { servings }),
    ...(notes !== undefined && { notes }),
  };
}

export const recipeTemplate: Template<RecipeFields> = {
  id: "recipe",
  label: "Recipe",
  description: "A handwritten recipe card, turned into a clean cookbook page.",
  prompt:
    "Transcribe this handwritten recipe exactly as written. Return JSON with: title, servings (if shown), " +
    "ingredients (one string per line), steps (one string per step), notes (anything else). " +
    "Do not correct or modernize the wording. Mark anything you cannot read as [illegible].",
  schema: {
    type: "object",
    properties: {
      title: { type: "string" },
      servings: { type: "string", description: "Only if the page shows it." },
      ingredients: { type: "array", items: { type: "string" }, description: "One string per line." },
      steps: { type: "array", items: { type: "string" }, description: "One string per step." },
      notes: { type: "string", description: "Anything else written on the page." },
    },
    required: ["title", "ingredients", "steps"],
    additionalProperties: false,
  },
  parse: parseRecipe,
  fields: [
    { key: "title", label: "Title", kind: "text" },
    { key: "servings", label: "Servings", kind: "text", optional: true },
    { key: "ingredients", label: "Ingredients", kind: "list", itemLabel: "Ingredient" },
    { key: "steps", label: "Steps", kind: "list", itemLabel: "Step", multiline: true },
    { key: "notes", label: "Notes", kind: "longText", optional: true },
  ],
  Layout: RecipeLayout,
  empty: { title: "", ingredients: [], steps: [] },
  multiple: {
    prompt:
      "This handwritten page may hold one recipe or several. Transcribe every recipe on it exactly as written, " +
      "in reading order. Return each recipe separately: never merge two recipes into one, and keep each one's own title. " +
      "For each recipe return: title, servings (if shown), ingredients (one string per line), " +
      "steps (one string per step), notes (anything else that belongs to that recipe). " +
      "Do not correct or modernize the wording. Mark anything you cannot read as [illegible].",
    one: "recipe",
    many: "recipes",
  },
};
