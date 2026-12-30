// The recipe's content on the keepsake page: where each field goes, as semantic markup.
// The core supplies the editable Text and Sections pieces, the frame with the original image,
// the page layouts and the print rules, and styles this through the shared class names
// described in types.ts. Parts marked data-empty are faint on screen and not printed.
import type { LayoutProps } from "./types";

export function RecipeLayout({ Text, Sections, Heading, isEmpty }: LayoutProps) {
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

      {/* Ingredients and method, section by section, in the order the writer put them. */}
      <Sections field="sections" />

      <section className="keepsake-note" data-empty={mark("notes")}>
        <h4>
          <Heading field="notes" />
        </h4>
        <p>
          <Text field="notes" />
        </p>
      </section>
    </>
  );
}
