// The template registry: add a new document type here and nowhere else.
import { recipeTemplate } from "./recipe";

export const templates = [recipeTemplate] as const;
