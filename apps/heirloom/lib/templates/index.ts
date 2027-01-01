// The template registry: add a new document type here and nowhere else.
import { recipeTemplate } from "./recipe";
import type { Template } from "./types";

export const templates = [recipeTemplate] as const;

// What the library keeps, in the first template's words ("recipes"), for sentences the core
// writes before any document is open, such as the sign-in heading. Plain text.
export const keptNoun: string = templates[0].multiple?.many ?? "pages";

// Look a template up by an id that came from outside (e.g. a request), so it may not exist.
export function getTemplate(id: string): Template<unknown> | undefined {
  return templates.find((template) => template.id === id);
}
