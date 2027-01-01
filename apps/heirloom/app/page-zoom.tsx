"use client";

// The original page on the keepsake screen, zoomable to read faded handwriting.
// When printing, the controls are hidden and the image prints whole (see globals.css).
// 1. The image sits in a scrollable frame that can take focus, so arrow keys scroll it.
//    Wheel, trackpad and touch scroll it natively.
// 2. Dragging with a mouse or pen pans it (pointer events), with a grab / grabbing cursor.
// 3. Zoom in, Zoom out and Reset change the image's width (100% to 400%). The frame's
//    scrollable area grows with it. The spot in the middle of the frame stays in the middle.
// 4. The current zoom is shown in an <output>, which screen readers announce when it changes.
import { useLayoutEffect, useRef, useState } from "react";

const MIN_ZOOM = 1;
const MAX_ZOOM = 4;
const ZOOM_STEP = 0.5;

type Drag = { pointerId: number; x: number; y: number; left: number; top: number };

// name: set when several pages are shown, so each one's controls say which page they zoom.
// hint: off where the same line is already shown beside another page.
export function PageZoom({ src, alt, name, hint = true }: { src: string; alt: string; name?: string; hint?: boolean }) {
  const [zoom, setZoom] = useState(MIN_ZOOM);
  const [dragging, setDragging] = useState(false);
  const frameRef = useRef<HTMLDivElement>(null);
  const drag = useRef<Drag | null>(null);
  // Where the middle of the frame was, as a fraction of the whole image, just before a zoom.
  const centre = useRef<{ x: number; y: number } | null>(null);
  const atMin = zoom <= MIN_ZOOM;
  const atMax = zoom >= MAX_ZOOM;

  function changeZoom(next: number) {
    const frame = frameRef.current;
    if (next === zoom) return;
    if (frame && frame.scrollWidth > 0 && frame.scrollHeight > 0) {
      centre.current = {
        x: (frame.scrollLeft + frame.clientWidth / 2) / frame.scrollWidth,
        y: (frame.scrollTop + frame.clientHeight / 2) / frame.scrollHeight,
      };
    }
    setZoom(next);
  }

  // After the image has its new size, scroll so the same spot is in the middle again.
  useLayoutEffect(() => {
    const frame = frameRef.current;
    const spot = centre.current;
    if (!frame || !spot) return;
    centre.current = null;
    frame.scrollLeft = spot.x * frame.scrollWidth - frame.clientWidth / 2;
    frame.scrollTop = spot.y * frame.scrollHeight - frame.clientHeight / 2;
  }, [zoom]);

  // Touch is left alone: the browser already pans a scrollable frame under a finger.
  function handlePointerDown(event: React.PointerEvent<HTMLDivElement>) {
    if (event.pointerType === "touch" || event.button !== 0) return;
    const frame = event.currentTarget;
    drag.current = {
      pointerId: event.pointerId,
      x: event.clientX,
      y: event.clientY,
      left: frame.scrollLeft,
      top: frame.scrollTop,
    };
    frame.setPointerCapture(event.pointerId); // keep receiving moves if the pointer leaves the frame
    setDragging(true);
  }

  function handlePointerMove(event: React.PointerEvent<HTMLDivElement>) {
    const start = drag.current;
    if (!start || start.pointerId !== event.pointerId) return;
    const frame = event.currentTarget;
    frame.scrollLeft = start.left - (event.clientX - start.x);
    frame.scrollTop = start.top - (event.clientY - start.y);
  }

  function endDrag(event: React.PointerEvent<HTMLDivElement>) {
    if (drag.current?.pointerId !== event.pointerId) return;
    drag.current = null;
    setDragging(false);
  }

  return (
    <div className="zoom">
      <div className="zoom-controls screen-only" role="group" aria-label={name ? `Zoom ${name}` : "Zoom the original page"}>
        <button type="button" aria-disabled={atMin} onClick={() => changeZoom(Math.max(MIN_ZOOM, zoom - ZOOM_STEP))}>
          Zoom out
        </button>
        <button type="button" aria-disabled={atMax} onClick={() => changeZoom(Math.min(MAX_ZOOM, zoom + ZOOM_STEP))}>
          Zoom in
        </button>
        <button type="button" aria-disabled={atMin} onClick={() => changeZoom(MIN_ZOOM)}>
          Reset
        </button>
        <output aria-label="Zoom level">{Math.round(zoom * 100)}%</output>
      </div>
      {hint && <p className="picker-hint screen-only">Drag or scroll to move around the page. With the keyboard, use the arrow keys.</p>}
      {/* Focusable so keyboard users can scroll the zoomed page with the arrow keys. */}
      <div
        ref={frameRef}
        className={dragging ? "zoom-region zoom-region-dragging" : "zoom-region"}
        tabIndex={0}
        role="region"
        aria-label={`Original ${name ?? "page"}. Drag, scroll or use the arrow keys to move around it.`}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onLostPointerCapture={endDrag}
      >
        {/* A local object URL: next/image adds nothing here. The width is the zoom level, set at run time.
            draggable is off so the browser's own image drag doesn't take over the pan. */}
        <img src={src} alt={alt} draggable={false} style={{ width: `${zoom * 100}%` }} />
      </div>
    </div>
  );
}
