"use client";

// Continued documents on "My recipes": one document written over several pages.
// Template-agnostic: the noun ("recipe") comes from the document's template.
// 1. A document that looks like the rest of another carries a question on its own row.
//    - One clear match: "These appear to be two parts of one recipe." with the other page's
//      picture and title, and [Join them] [Keep separate].
//    - Otherwise: "This looks like the rest of a page. Which one?" with the pages it could
//      follow (each a button, best guess first) and "None of these".
//    Nothing is chosen ahead of time and nothing is joined until a button is pressed.
// 2. Join: POST /api/library/documents/<id>/join { onto }. Then "Joined. … now spans N
//    pages." (role="status") with Undo.
// 3. "Keep separate" and "None of these": POST …/standalone. It is remembered, so the
//    question is not asked again.
// 4. A joined document always says how many pages it spans, with "Separate them" (or
//    "Take this page out" when more than two are joined): POST …/separate. Undo is the same
//    request. No text is changed by joining or separating.
// 5. After each step the list is read again from the server. Until it arrives the controls
//    just used are put away, so nothing can be pressed twice, and focus goes to the
//    document's own link, which stays where it is. What was said about the step ("Joined…",
//    Undo) stays only while the list still shows what that step led to: if the document
//    changes again from another row or another tab, the row goes back to plain facts.
// 6. If something doesn't go through, a gentle line says so (role="alert") and the list is
//    read again, in case it changed somewhere else.
// The server checks the owner on every request; nothing here is trusted by it.
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { readError } from "../../lib/read-error";
import type { FollowCandidate, LibraryDocument } from "./library";

type ContinuationProps = {
  document: LibraryDocument;
  focusAfter: string; // id of the element that takes focus once a step is done
};

const NOT_NOW = "That didn't go through just now. Please try again in a little while.";
const NO_CONNECTION = "That didn't go through. Check your connection and try again.";

export function Continuation({ document: saved, focusAfter }: ContinuationProps) {
  const router = useRouter();
  const questionId = useId();
  const { joined, question } = saved;

  // What the list says about this document now, as one comparable line.
  const shown = joined
    ? `joined ${joined.parts} ${joined.first} ${joined.title}`
    : question
      ? `question ${question.candidates.map((candidate) => candidate.id).join(" ")}`
      : "nothing";

  const [busy, setBusy] = useState<string | null>(null); // which control is working
  // The last step taken on this row: what the list showed when it was taken (`on`), what
  // it showed once it was read again (`after`; null until then), what to say about it, and
  // whether it was a join (so "Undo" is offered).
  const [step, setStep] = useState<{ on: string; after: string | null; said: string; joined: boolean } | null>(null);
  const [trouble, setTrouble] = useState<string | null>(null);

  // Follow the list (state adjusted while rendering, so nothing stale is ever painted).
  // - The list has been read again since the step: remember what it shows now.
  // - It shows something else again: the step is history, and so is what was said about it.
  if (step !== null) {
    if (step.after === null) {
      if (shown !== step.on) setStep({ ...step, after: shown });
    } else if (shown !== step.after) {
      setStep(null);
    }
  }
  const said = step?.said ?? "";
  const justJoined = step?.joined === true && joined !== null;
  // Put away from the moment a step goes through until the list has been read again.
  const visible = !(step !== null && step.after === null);

  // One request to this document's routes. The answer's body if it went through, else null.
  async function send(control: string, step: "join" | "separate" | "standalone", body?: object) {
    if (busy !== null) return null; // ignore repeat presses while a request runs
    setBusy(control);
    setTrouble(null);
    try {
      const response = await fetch(`/api/library/documents/${saved.id}/${step}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body ?? {}),
      });
      if (!response.ok) {
        setTrouble(await readError(response, NOT_NOW));
        router.refresh(); // it may have changed somewhere else, or the sign-in has ended
        return null;
      }
      const answer: unknown = await response.json().catch(() => null);
      return typeof answer === "object" && answer !== null ? (answer as Record<string, unknown>) : {};
    } catch {
      setTrouble(NO_CONNECTION);
      return null;
    } finally {
      setBusy(null);
    }
  }

  function done(message: string, joinedNow = false) {
    setStep({ on: shown, after: null, said: message, joined: joinedNow });
    window.document.getElementById(focusAfter)?.focus();
    router.refresh();
  }

  async function join(candidate: FollowCandidate) {
    const answer = await send(`join ${candidate.id}`, "join", { onto: candidate.id });
    if (!answer) return;
    const parts = typeof answer.parts === "number" ? answer.parts : 2;
    done(`Joined. “${candidate.documentName}” now spans ${parts} pages.`, true);
  }

  async function keepSeparate() {
    if (!(await send("standalone", "standalone"))) return;
    done("Kept separate.");
  }

  async function separate() {
    if (!(await send("separate", "separate"))) return;
    done(joined && joined.parts > 2 ? "Taken out. The other pages are still joined." : "Separated. Each page is on its own again.");
  }

  const working = (control: string) => ({
    "aria-disabled": busy !== null,
    "data-busy": busy === control || undefined,
  });

  return (
    <div className="continuation">
      {/* Always here, so what is said after a step is announced. */}
      <p className="continuation-said" role="status">
        {said}
      </p>

      {visible && joined && (
        <p className="continuation-joined">
          {!justJoined && (
            <span>
              {joined.first
                ? `Spans ${joined.parts} pages.`
                : `Part of “${joined.title}”, which spans ${joined.parts} pages.`}
            </span>
          )}
          <button type="button" className="button button-text" {...working("separate")} onClick={separate}>
            {busy === "separate"
              ? "Separating…"
              : justJoined
                ? "Undo"
                : joined.parts > 2
                  ? "Take this page out"
                  : "Separate them"}
          </button>
        </p>
      )}

      {visible && !joined && question && question.clear && question.candidates[0] && (
        <div className="continuation-question" role="group" aria-labelledby={questionId}>
          <p id={questionId}>These appear to be two parts of one {saved.noun}.</p>
          <p className="continuation-other">
            {/* Decorative: the title beside it says which page it is. */}
            <img
              className="continuation-thumb"
              src={`/api/library/pages/${question.candidates[0].pageId}/image?size=thumb`}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <span>The other part: {question.candidates[0].name}</span>
          </p>
          <div className="picker-actions">
            <button
              type="button"
              className="button button-tonal"
              {...working(`join ${question.candidates[0].id}`)}
              onClick={() => join(question.candidates[0])}
            >
              {busy === `join ${question.candidates[0].id}` ? "Joining…" : "Join them"}
            </button>
            <button type="button" className="button button-text" {...working("standalone")} onClick={keepSeparate}>
              {busy === "standalone" ? "Saving…" : "Keep separate"}
            </button>
          </div>
        </div>
      )}

      {visible && !joined && question && !question.clear && (
        <div className="continuation-question" role="group" aria-labelledby={questionId}>
          <p id={questionId}>This looks like the rest of a page. Which one?</p>
          <ul className="chooser">
            {question.candidates.map((candidate) => (
              <li key={candidate.id}>
                <button
                  type="button"
                  className="chooser-option"
                  {...working(`join ${candidate.id}`)}
                  onClick={() => join(candidate)}
                >
                  {/* Decorative: the title under it is the button's name. */}
                  <img
                    className="continuation-thumb"
                    src={`/api/library/pages/${candidate.pageId}/image?size=thumb`}
                    alt=""
                    loading="lazy"
                    decoding="async"
                  />
                  <span>{busy === `join ${candidate.id}` ? "Joining…" : candidate.name}</span>
                </button>
              </li>
            ))}
          </ul>
          <button type="button" className="button button-text" {...working("standalone")} onClick={keepSeparate}>
            {busy === "standalone" ? "Saving…" : "None of these"}
          </button>
        </div>
      )}

      {trouble && (
        <p className="picker-error" role="alert">
          {trouble}
        </p>
      )}
    </div>
  );
}
