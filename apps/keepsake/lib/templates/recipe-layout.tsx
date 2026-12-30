// The recipe's content on the keepsake page: where each field goes, as semantic markup.
// The core supplies the editable Text and List pieces, the frame with the original image,
// the page layouts and the print rules, and styles this through the shared class names
// described in types.ts. Sections marked data-empty are faint on screen and not printed.
import type { LayoutProps } from "./types";

export function RecipeLayout({ Text, List, isEmpty }: LayoutProps) {
  const mark = (field: string) => (isEmpty(field) ? "true" : undefined);

  return (
    <>
      <header className="keepsake-heading">
        <h3 className="keepsake-title">
          <Text field="title" />
        </h3>
        <p className="keepsake-meta" data-empty={mark("servings")}>
          <Text field="servings" />
        </p>
      </header>

      <div className="keepsake-body">
        <section className="keepsake-aside" data-empty={mark("ingredients")}>
          <h4>Ingredients</h4>
          <List field="ingredients" />
        </section>
        <section className="keepsake-main" data-empty={mark("steps")}>
          <h4>Method</h4>
          <List field="steps" ordered />
        </section>
      </div>

      <section className="keepsake-note" data-empty={mark("notes")}>
        <h4>Notes</h4>
        <p>
          <Text field="notes" />
        </p>
      </section>
    </>
  );
}
