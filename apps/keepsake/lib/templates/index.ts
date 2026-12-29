// The template registry: add a new document type here and nowhere else.
import { recipeTemplate } from "./recipe";
import type { Template } from "./types";

export const templates = [recipeTemplate] as const;

// Look a template up by an id that came from outside (e.g. a request), so it may not exist.
export function getTemplate(id: string): Template<unknown> | undefined {
  return templates.find((template) => template.id === id);
}
