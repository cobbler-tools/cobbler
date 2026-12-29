import type { Template } from "./types";

// Fields the vision model returns for a handwritten recipe card.
export type RecipeFields = {
  title: string;
  servings?: string;
  ingredients: string[];
  steps: string[];
  notes?: string;
};

export const recipeTemplate: Template<RecipeFields> = {
  id: "recipe",
  label: "Recipe",
  description: "A handwritten recipe card, turned into a clean cookbook page.",
  prompt:
    "Transcribe this handwritten recipe exactly as written. Return JSON with: title, servings (if shown), " +
    "ingredients (one string per line), steps (one string per step), notes (anything else). " +
    "Do not correct or modernize the wording. Mark anything you cannot read as [illegible].",
  empty: { title: "", ingredients: [], steps: [] },
};
