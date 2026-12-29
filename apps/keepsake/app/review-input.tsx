"use client";

// One labelled input on the review screen, single-line or multi-line.
// If its text contains [illegible], it is marked (data-illegible, used by "Go to next")
// and gets a visible "Needs a look" tag that is also read out with the input.
import { hasIllegible } from "../lib/review";

type ReviewInputProps = {
  id: string;
  label: string;
  hideLabel?: boolean; // list lines: the label is for screen readers; the list number is the visible cue
  value: string;
  multiline?: boolean;
  onChange: (value: string) => void;
  onKeyDown?: (event: React.KeyboardEvent<HTMLInputElement | HTMLTextAreaElement>) => void;
};

export function ReviewInput({ id, label, hideLabel, value, multiline, onChange, onKeyDown }: ReviewInputProps) {
  const flagged = hasIllegible(value);
  const shared = {
    id,
    value,
    onKeyDown,
    "data-control": "input",
    "data-illegible": flagged ? "true" : undefined,
    "aria-describedby": flagged ? `${id}-flag` : undefined,
  };

  return (
    <div className="review-input">
      <label htmlFor={id} className={hideLabel ? "visually-hidden" : undefined}>
        {label}
      </label>
      {multiline ? (
        <textarea {...shared} rows={3} onChange={(event) => onChange(event.target.value)} />
      ) : (
        <input {...shared} type="text" onChange={(event) => onChange(event.target.value)} />
      )}
      {flagged && (
        <span id={`${id}-flag`} className="review-flag">
          Needs a look
        </span>
      )}
    </div>
  );
}
