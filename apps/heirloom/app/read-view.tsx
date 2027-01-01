// The read view: a kept page shown to be read, not edited. A server component, so no
// editing code is sent to the phone. Template-agnostic: the template's own Layout places
// the fields, exactly as on the keepsake screen; only the pieces it is handed differ.
// 1. The original first: the page, or every page of a document written over several, as
//    plain images from the owner-checked image route.
// 2. Then each document in reading order, on the keepsake's paper. Each is its own
//    <section> with an id, so a link can point at one.
// 3. The pieces (Text, List, Sections, Heading) are plain text. They are made for one
//    document at a time: the editable ones find their document through React context,
//    which server components do not have.
// 4. Written and added stay apart, as on the keepsake: what the visitor added (and did not
//    blend in) carries data-added and shows in lighter ink. A heading's single closing
//    full stop is not shown. [illegible] is marked.
// 5. Nothing empty is shown: an empty field, heading, block or line is left out, the way
//    the printed keepsake leaves it out.
import type { KeepsakeStyleId } from "../lib/keepsake-styles";
import { IllegibleText } from "../lib/illegible-text";
import {
  asLines,
  asSections,
  displayHeading,
  fieldIsEmpty,
  wordFor,
  type ReviewDocument,
  type ReviewLabel,
  type ReviewLine,
  type Words,
} from "../lib/review";
import type { FieldSpec, Layout, LayoutProps } from "../lib/templates/types";

// What the read view needs of a document. A ReviewDocument fits.
export type ReadDocument = Pick<ReviewDocument, "id" | "language" | "values" | "unwritten" | "blended" | "headings">;

// The id of a document's section, for links: /recipes/{id}/read#document-{id}.
export function readAnchor(documentId: string): string {
  return `document-${documentId}`;
}

// One piece of text. `added`: not the writer's words, and not blended in.
function Shown({ text, added, heading }: { text: string; added: boolean; heading?: boolean }) {
  return (
    <span className="read-text" data-added={added ? "true" : undefined}>
      <IllegibleText text={heading ? displayHeading(text) : text} />
    </span>
  );
}

function shownLabel(label: ReviewLabel, heading?: boolean) {
  return <Shown text={label.text} added={label.origin === "added" && !label.blend} heading={heading} />;
}

function Lines({ lines, ordered }: { lines: ReviewLine[]; ordered?: boolean }) {
  const written = lines.filter((line) => line.text.trim() !== "");
  if (written.length === 0) return null;
  const ListTag = ordered ? "ol" : "ul";
  return (
    <ListTag>
      {written.map((line) => (
        <li key={line.id}>
          <Shown text={line.text} added={line.origin === "added" && !line.blend} />
        </li>
      ))}
    </ListTag>
  );
}

// The pieces a template's Layout is handed, for this one document.
function piecesFor(document: ReadDocument, fields: FieldSpec[], words: Words | undefined): LayoutProps {
  const { values } = document;
  const specOf = (field: string) => fields.find((candidate) => candidate.key === field);

  function Text({ field }: { field: string }) {
    const spec = specOf(field);
    const value = values[field];
    if (!spec || (spec.kind !== "text" && spec.kind !== "longText")) return null;
    if (typeof value !== "string" || value.trim() === "") return null;
    // The writer left this field blank, so its text is the visitor's.
    const added = document.unwritten.includes(field) && !document.blended.includes(field);
    return <Shown text={value} added={added} heading={spec.heading} />;
  }

  function Heading({ field }: { field: string }) {
    const spec = specOf(field);
    if (!spec) return null;
    // The template's word, in the document's language, unless the visitor changed it.
    const heading: ReviewLabel = document.headings[field] ?? {
      text: wordFor(words, document.language, field, spec.label),
      origin: "added",
    };
    return heading.text.trim() === "" ? null : shownLabel(heading);
  }

  function List({ field, ordered }: { field: string; ordered?: boolean }) {
    const spec = specOf(field);
    if (!spec || spec.kind !== "list") return null;
    return <Lines lines={asLines(values[field])} ordered={ordered} />;
  }

  function Sections({ field }: { field: string }) {
    const spec = specOf(field);
    if (!spec || spec.kind !== "sections") return null;
    const sections = asSections(values[field]);
    const several = sections.length > 1;

    return (
      <div className="keepsake-sections">
        {sections.map((section, index) => {
          const labelled = section.label.text.trim() !== "";
          return (
            <section
              key={section.id}
              className="keepsake-section"
              aria-label={several ? displayHeading(section.label.text).trim() || `${spec.sectionLabel} ${index + 1}` : undefined}
            >
              {labelled && (
                <div className="keepsake-section-head">
                  <h4 className="keepsake-section-label">{shownLabel(section.label, true)}</h4>
                </div>
              )}
              <div className="keepsake-section-blocks">
                {section.blocks.map((block) => {
                  const blockSpec = spec.blocks.find((candidate) => candidate.kind === block.kind);
                  // A block with no text is left out, heading and all.
                  if (!blockSpec || block.lines.every((line) => line.text.trim() === "")) return null;
                  return (
                    <div key={block.id} className={`keepsake-block keepsake-${blockSpec.role}`}>
                      {block.heading.text.trim() !== "" && (
                        <div className="keepsake-block-head">
                          <h5 className="keepsake-block-heading">{shownLabel(block.heading)}</h5>
                        </div>
                      )}
                      <Lines lines={block.lines} ordered={blockSpec.ordered} />
                    </div>
                  );
                })}
              </div>
            </section>
          );
        })}
      </div>
    );
  }

  return { Text, List, Sections, Heading, isEmpty: (field) => fieldIsEmpty(values, field) };
}

type ReadViewProps = {
  Layout: Layout;
  fields: FieldSpec[];
  words?: Words; // the template's printed words, per language
  documents: ReadDocument[]; // in reading order
  names: string[]; // what each document is called, in the same order: tells them apart when there are several
  images: { url: string; name: string }[]; // the original page, or every page the document is written over
  styleId: KeepsakeStyleId;
};

export function ReadView({ Layout, fields, words, documents, names, images, styleId }: ReadViewProps) {
  const several = documents.length > 1;
  return (
    <article className={`keepsake keepsake-read keepsake-style-${styleId} keepsake-additions-marked`} aria-label="Kept page">
      <figure className="keepsake-original">
        {images.map((image, index) => (
          // The route checks the owner, so next/image (which fetches without the cookie) can't be used.
          <img
            key={image.url}
            src={image.url}
            alt={
              images.length > 1
                ? `The original handwritten page ${index + 1} of ${images.length}: ${image.name}`
                : `The original handwritten page: ${image.name}`
            }
            loading={index === 0 ? undefined : "lazy"}
            decoding="async"
          />
        ))}
        <figcaption>{images.length > 1 ? "The originals" : "The original"}</figcaption>
      </figure>
      <div className="keepsake-typed">
        {documents.map((document, index) => (
          <section
            key={document.id}
            id={readAnchor(document.id)}
            className="keepsake-document"
            lang={document.language || undefined}
            aria-label={several ? names[index] : undefined}
          >
            <Layout {...piecesFor(document, fields, words)} />
          </section>
        ))}
      </div>
    </article>
  );
}
