// Text on the keepsake page, with any [illegible] the visitor left in marked gently:
// still there to read, but quiet on a printed page.
import { Fragment } from "react";

export function IllegibleText({ text }: { text: string }) {
  // Splitting on a captured group keeps the markers in the result, at the odd positions.
  const parts = text.split(/(\[illegible\])/i);
  return (
    <>
      {parts.map((part, index) =>
        index % 2 === 1 ? (
          <span key={index} className="keepsake-illegible">
            {part}
          </span>
        ) : (
          <Fragment key={index}>{part}</Fragment>
        ),
      )}
    </>
  );
}
