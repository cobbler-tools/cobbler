"use client";

// Continued documents on "My recipes": one document written over several pages.
// Template-agnostic: the noun ("recipe") comes from the document's template.
// Continuation: the question, on the row of a document that looks like the rest of another.
// 1. One clear match: "These appear to be two parts of one recipe." with the other page's
//    picture and title, and [Join them] [Keep separate]. Otherwise: "This looks like the
//    rest of a page. Which one?" with the pages it could follow (each a button, best guess
//    first) and "None of these". Nothing is chosen ahead of time and nothing is joined
//    until a button is pressed.
// 2. Join: POST /api/library/documents/<id>/join { onto }. The list is told (onJoined):
//    once it has been read again this row is gone and the joined document has one card
//    of its own, which says "Joined" and offers Undo (library.tsx).
// 3. "Keep separate" and "None of these": POST …/standalone. It is remembered, so the
//    question is not asked again. Focus goes to the document's own link, which stays.
// JoinedControls: on a joined document's card.
// 4. "Separate them" (two parts), or "Take the last page out" (more): POST …/separate for
//    the last part. "Undo", right after a join, is the same request for the part that was
//    just joined. No text is changed by joining or separating.
// Both:
// 5. After a step the list is read again from the server. Until it arrives the controls
//    just used are put away, so nothing can be pressed twice.
// 6. If something doesn't go through, a gentle line says so (role="alert") and the list is
//    read again, in case it changed somewhere else.
// The server checks the owner on every request; nothing here is trusted by it.
import { useRouter } from "next/navigation";
import { useId, useState } from "react";
import { readError } from "../../lib/read-error";
import type { FollowCandidate, JoinedDocument, LibraryDocument } from "./library";

const NOT_NOW = "That didn't go through just now. Please try again in a little while.";
const NO_CONNECTION = "That didn't go through. Check your connection and try again.";

// One request at a time to a document's routes, and what to show while and after it runs.
function useStep(shown: string) {
  const router = useRouter();
  const [busy, setBusy] = useState<string | null>(null); // which control is working
  const [trouble, setTrouble] = useState<string | null>(null);
  // What the list showed when the last step went through. The controls are put away
  // while it still shows that; once it shows something else the step is history
  // (adjusted while rendering, so nothing stale is ever painted).
  const [settledOn, setSettledOn] = useState<string | null>(null);
  if (settledOn !== null && settledOn !== shown) setSettledOn(null);

  // The answer's body if it went through, else null.
  async function send(control: string, id: string, step: "join" | "separate" | "standalone", body?: object) {
    if (busy !== null) return null; // ignore repeat presses while a request runs
    setBusy(control);
    setTrouble(null);
    try {
      const response = await fetch(`/api/library/documents/${id}/${step}`, {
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
      setSettledOn(shown);
      router.refresh();
      return typeof answer === "object" && answer !== null ? (answer as Record<string, unknown>) : {};
    } catch {
      setTrouble(NO_CONNECTION);
      return null;
    } finally {
      setBusy(null);
    }
  }

  const working = (control: string) => ({
    "aria-disabled": busy !== null,
    "data-busy": busy === control || undefined,
  });
  return { busy, trouble, visible: settledOn === null, send, working };
}

type ContinuationProps = {
  document: LibraryDocument;
  focusAfter: string; // id of the element that takes focus after "Keep separate"
  onJoined: (firstId: string) => void; // it was joined: the first part of the document it is now in
};

export function Continuation({ document: saved, focusAfter, onJoined }: ContinuationProps) {
  const questionId = useId();
  const { question } = saved;
  const shown = question ? `question ${question.candidates.map((candidate) => candidate.id).join(" ")}` : "nothing";
  const { busy, trouble, visible, send, working } = useStep(shown);
  // Announced, and shown, after "Keep separate". Only while the list shows what that led to.
  const [said, setSaid] = useState<{ text: string; on: string } | null>(null);
  if (said !== null && said.on !== shown && shown !== "nothing") setSaid(null);

  async function join(candidate: FollowCandidate) {
    const answer = await send(`join ${candidate.id}`, saved.id, "join", { onto: candidate.id });
    if (!answer) return;
    onJoined(typeof answer.firstId === "string" ? answer.firstId : candidate.id);
  }

  async function keepSeparate() {
    if (!(await send("standalone", saved.id, "standalone"))) return;
    setSaid({ text: "Kept separate.", on: shown });
    window.document.getElementById(focusAfter)?.focus();
  }

  const first = question?.candidates[0];

  return (
    <div className="continuation">
      {/* Always here, so what is said after a step is announced. */}
      <p className="continuation-said" role="status">
        {said?.text ?? ""}
      </p>

      {visible && question && question.clear && first && (
        <div className="continuation-question" role="group" aria-labelledby={questionId}>
          <p id={questionId}>These appear to be two parts of one {saved.noun}.</p>
          <p className="continuation-other">
            {/* Decorative: the title beside it says which page it is. */}
            <img
              className="continuation-thumb"
              src={`/api/library/pages/${first.pageId}/image?size=thumb`}
              alt=""
              loading="lazy"
              decoding="async"
            />
            <span>The other part: {first.name}</span>
          </p>
          <div className="picker-actions">
            <button
              type="button"
              className="button button-tonal"
              {...working(`join ${first.id}`)}
              onClick={() => join(first)}
            >
              {busy === `join ${first.id}` ? "Joining…" : "Join them"}
            </button>
            <button type="button" className="button button-text" {...working("standalone")} onClick={keepSeparate}>
              {busy === "standalone" ? "Saving…" : "Keep separate"}
            </button>
          </div>
        </div>
      )}

      {visible && question && !question.clear && (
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

type JoinedControlsProps = {
  joined: JoinedDocument;
  undoId: string | null; // the part joined a moment ago in this tab, if that is this document's last
  focusAfter: string; // id of the element that takes focus once the card is gone
  announce: (message: string) => void;
  wait?: boolean; // not available yet (e.g. while changes are still being saved)
};

export function JoinedControls({ joined, undoId, focusAfter, announce, wait = false }: JoinedControlsProps) {
  const { busy, trouble, visible, send, working } = useStep(joined.partIds.join(" "));
  const several = joined.partIds.length > 2;

  async function separate() {
    const partId = undoId ?? joined.partIds.at(-1);
    if (wait || !partId || !(await send("separate", partId, "separate"))) return;
    announce(several ? "Taken out. The other pages are still joined." : "Separated. Each page is on its own again.");
    // With two parts this card is about to go; with more, it stays, and so does its title.
    window.document.getElementById(several ? `joined-${joined.firstId}` : focusAfter)?.focus();
  }

  return (
    <div className="continuation">
      {visible && (
        <p className="continuation-joined">
          {undoId !== null && <span>Joined.</span>}
          <button
            type="button"
            className="button button-text"
            aria-label={
              undoId !== null
                ? `Undo joining ${joined.title}`
                : several
                  ? `Take the last page out of ${joined.title}`
                  : `Separate them: the pages of ${joined.title}`
            }
            {...working("separate")}
            aria-disabled={busy !== null || wait}
            onClick={separate}
          >
            {busy === "separate"
              ? "Separating…"
              : undoId !== null
                ? "Undo"
                : several
                  ? "Take the last page out"
                  : "Separate them"}
          </button>
        </p>
      )}
      {trouble && (
        <p className="picker-error" role="alert">
          {trouble}
        </p>
      )}
    </div>
  );
}
