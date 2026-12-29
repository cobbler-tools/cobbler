"use client";

// The original page on the review screen, zoomable to read faded handwriting.
// 1. The image sits in a scrollable region that can take focus, so arrow keys scroll it.
// 2. Zoom in, Zoom out and Reset change the image's width (100% to 400%).
// 3. The current zoom is shown in an <output>, which screen readers announce when it changes.
import { useState } from "react";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;

export function PageZoom({ src, alt }: { src: string; alt: string }) {
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const atMin = zoom <= MIN_ZOOM;
  const atMax = zoom >= MAX_ZOOM;

  return (
    <div className="zoom">
      <div className="zoom-controls" role="group" aria-label="Zoom the original page">
        <button
          type="button"
          aria-disabled={atMin}
          onClick={() => setZoom((value) => Math.max(MIN_ZOOM, value - ZOOM_STEP))}
        >
          Zoom out
        </button>
        <button
          type="button"
          aria-disabled={atMax}
          onClick={() => setZoom((value) => Math.min(MAX_ZOOM, value + ZOOM_STEP))}
        >
          Zoom in
        </button>
        <button type="button" aria-disabled={atMin} onClick={() => setZoom(MIN_ZOOM)}>
          Reset
        </button>
        <output aria-label="Zoom level">{Math.round(zoom * 100)}%</output>
      </div>
      {/* Focusable so keyboard users can scroll the zoomed page with the arrow keys. */}
      <div className="zoom-region" tabIndex={0} role="region" aria-label="Original page. Scroll to move around it.">
        {/* A local object URL: next/image adds nothing here. The width is the zoom level, set at run time. */}
        <img src={src} alt={alt} style={{ width: `${zoom * 100}%` }} />
      </div>
    </div>
  );
}
