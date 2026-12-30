// The recipe's typed content on the keepsake page: markup only.
// The core supplies the frame (original image + this), the page styles and the print rules,
// and styles this content through the shared class names described in types.ts.
import { IllegibleText } from "../illegible-text";
import { fieldLines, fieldText } from "../review";
import type { LayoutProps } from "./types";

export function RecipeLayout({ values }: LayoutProps) {
  const title = fieldText(values, "title");
  const servings = fieldText(values, "servings");
  const ingredients = fieldLines(values, "ingredients");
  const steps = fieldLines(values, "steps");
  const notes = fieldText(values, "notes");

  return (
    <>
      <header className="keepsake-heading">
        <h3 className="keepsake-title">{title ? <IllegibleText text={title} /> : "Untitled recipe"}</h3>
        {servings && (
          <p className="keepsake-meta">
            <IllegibleText text={servings} />
          </p>
        )}
      </header>

      <div className="keepsake-body">
        {ingredients.length > 0 && (
          <section className="keepsake-aside">
            <h4>Ingredients</h4>
            <ul>
              {ingredients.map((ingredient, index) => (
                <li key={index}>
                  <IllegibleText text={ingredient} />
                </li>
              ))}
            </ul>
          </section>
        )}
        {steps.length > 0 && (
          <section className="keepsake-main">
            <h4>Method</h4>
            <ol>
              {steps.map((step, index) => (
                <li key={index}>
                  <IllegibleText text={step} />
                </li>
              ))}
            </ol>
          </section>
        )}
      </div>

      {notes && (
        <section className="keepsake-note">
          <h4>Notes</h4>
          <p>
            <IllegibleText text={notes} />
          </p>
        </section>
      )}
    </>
  );
}
