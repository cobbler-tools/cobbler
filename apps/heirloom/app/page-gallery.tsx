"use client";

// The original page or pages on the keepsake screen.
// 1. One page: the zoomable page, exactly as before.
// 2. Several pages (a document written over more than one): one page at a time, with
//    Previous / Next and "Page 2 of 3" in an <output>, which screen readers announce.
// 3. "Side by side" shows them all in a row that scrolls sideways, each with its own zoom.
// 4. Every page stays mounted, so flipping away and back keeps its zoom and position.
//    Which ones are shown on screen is decided in globals.css.
// 5. Print shows every page, whatever is shown on screen; or only the one named by
//    printOnly, while that page is being printed on its own.
import { useState } from "react";
import { PageZoom } from "./page-zoom";

export type GalleryPage = { src: string; alt: string };

export function PageGallery({ pages, printOnly = null }: { pages: GalleryPage[]; printOnly?: number | null }) {
  const [shown, setShown] = useState(0);
  const [sideBySide, setSideBySide] = useState(false);

  if (pages.length === 1) return <PageZoom src={pages[0].src} alt={pages[0].alt} />;

  const atFirst = shown === 0;
  const atLast = shown === pages.length - 1;

  return (
    <div className="gallery">
      <div className="zoom-controls screen-only" role="group" aria-label="Pages of the original">
        {!sideBySide && (
          <>
            <button type="button" aria-disabled={atFirst} onClick={() => setShown(Math.max(0, shown - 1))}>
              Previous page
            </button>
            <button type="button" aria-disabled={atLast} onClick={() => setShown(Math.min(pages.length - 1, shown + 1))}>
              Next page
            </button>
            <output aria-label="Page shown">
              Page {shown + 1} of {pages.length}
            </output>
          </>
        )}
        <label className="gallery-choice">
          <input type="checkbox" checked={sideBySide} onChange={(event) => setSideBySide(event.target.checked)} />
          Side by side
        </label>
      </div>
      <div
        className={sideBySide ? "gallery-pages gallery-pages-side" : "gallery-pages"}
        data-print={printOnly !== null ? "one" : pages.length > 2 ? "many" : "two"}
      >
        {pages.map((page, index) => (
          <div key={page.src} className="gallery-page" data-shown={sideBySide || index === shown}
            data-print-skip={printOnly !== null && printOnly !== index ? "true" : undefined}
          >
            {sideBySide && <p className="picker-hint screen-only">Page {index + 1}</p>}
            <PageZoom
              src={page.src}
              alt={page.alt}
              name={`page ${index + 1}`}
              hint={sideBySide ? index === 0 : true}
            />
          </div>
        ))}
      </div>
    </div>
  );
}
