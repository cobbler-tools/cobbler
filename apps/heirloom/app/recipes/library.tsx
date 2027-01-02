"use client";

// "My recipes", library first: add photos, and watch each one be kept and read.
// Template-agnostic: the page says which template new photos are read as.
// 1. "Add photos": a real <input type="file" multiple> whose <label> is drawn as the one
//    filled button above the list. Several can be picked at once; they are taken one
//    after another, in the order picked. Its hint is shown only while nothing is kept yet.
// 1b. On a phone (by width, in globals.css) that input gives way to the capture bar, fixed
//    at the bottom with two round buttons that show a mark and no words (their names
//    are for screen readers): in the middle a big filled circle with a camera ("Take a
//    photo": it opens the camera), and beside it, halfway to the bar's left edge, a
//    smaller circle with a stack of pictures ("Choose photos": the photo library). Same
//    queue, same steps; the gentle notice shows above the buttons, and the page keeps
//    room for the bar however tall it is.
// 1c. On a phone the list is for collecting, not curating: delete, the join question and
//    "Separate them" are left to wider screens (.desktop-only), and a row opens the read
//    view (app/recipes/[id]/read). Each title is two links, one shown per side; the ids
//    that take focus stay on the wider screen's link.
// 1d. A photo on its way shows its own picture as soon as its copies are made (the
//    thumbnail copy, through an object URL that is given back when its card goes).
// 2. For each photo (lib/photo-copies.ts): work out its hash, ask the server whether the
//    visitor already has it, make the three copies, upload them (the page is now kept).
//    The server then has it read in the background and this tab only watches; where the
//    server has no queue (local development) this tab asks for the read. Nothing to press.
// 3. A photo this browser can't open is skipped with a gentle line; one already kept offers
//    "Open it" or "Add it again". Neither holds up the rest.
// 4. A compact list, one row each, in two groups (and 4b's third, underneath).
//    On top, whatever is in motion: photos on their way, then kept pages that are
//    waiting, being read or needing a look. Only these rows (and 4b's) carry a status line
//    and its buttons, and they stay on top until they are done.
//    Below, newest page first, a row for every document: a small square picture and its
//    title (wider screens add the day it was saved and the curating tools of 1c). The whole row opens
//    it: its title is the link, stretched over the row (globals.css), so there is one
//    link per row for keyboards and screen readers. Buttons on a row sit above it.
// 4a. On a row in motion, "Remove" is in the row's "More" menu (row-menu.tsx), whose
//    button is named after its row. If removing didn't work, the row itself says so, and
//    keeps saying it after the menu is closed.
// 4b. A page that turned out to be of another kind (a letter, a snapshot) is kept and says
//    so gently, with "Remove" offered. It is not read again. These pages sit at the very
//    bottom in a closed group of their own, "Other pages (N)" (a native <details>).
// 4c. One banner slot above the list. On wider screens it carries the gentle notice (6)
//    when there is one (a phone shows that in the capture bar). Otherwise it carries this:
//    when a page is set aside while this page is open, a short line above the list says
//    so ("This looks like a letter. It's kept in Other pages."), seen and spoken alike
//    (role="status"). "Other pages" in it is a link that opens the group. The line stays
//    until the next photo is added or "Dismiss" is pressed.
// 5. The list follows along: this tab re-reads it after each step, and while any page is
//    being read or waiting its turn it looks again every few seconds, for a few minutes.
// 6. If the day's reading runs out, photos are still uploaded and wait, and a gentle line
//    says so: the server works that out when it lists the pages (`readingUsedUp`), or
//    answers it when this tab asked for the read itself.
// 7. Fallback: a page still waiting long after it was kept (the server says which:
//    `waitingLong`) was missed by the background reader. This tab then asks for its read,
//    once per page each time this page is opened, oldest first, stopping at the first
//    "not yet" (not at all when the day's reading is used up). Nothing is sent for that:
//    the server reads the copy it kept.
// 8. Warn before the tab is closed while photos are still on their way. Not while pages
//    are only being read: nothing in this tab would be lost.
// 9. Continued documents: a document that looks like the rest of another carries a gentle
//    question (continuation.tsx). A joined document is one document: it has one row of
//    its own, with its first page's picture and a small pages mark with their number, and
//    its parts have no rows of
//    their own. Right after a join that row says so and offers Undo; it always offers
//    "Separate them".
// The server checks the owner on every request; nothing here is trusted by it.
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Fragment, useEffect, useRef, useState } from "react";
import type { PageStatus } from "../../lib/library";
import { READING_USED_UP_WORDS } from "../../lib/limits";
import type { PageLook } from "../../lib/pages";
import { hashFile, makeCopies } from "../../lib/photo-copies";
import { readAnchor } from "../../lib/read-anchor";
import { useLeaveWarning } from "../use-auto-save";
import { Continuation, JoinedControls } from "./continuation";
import { DeleteRecipe } from "./delete-recipe";
import { LocalDate } from "./local-date";
import { RemovePage } from "./remove-page";
import { RowMenu } from "./row-menu";

export type LibraryPage = {
  pageId: string;
  savedAt: string; // ISO date
  status: PageStatus;
  looksLike: PageLook | null; // for a page set aside: what the read said it looks like
  waitingLong: boolean; // waiting, and kept long enough ago that this tab asks for its read
  recipes: LibraryDocument[]; // its documents that are not part of a joined document
  // Every document on it is part of a joined document: it is shown on that document's
  // card, not on one of its own.
  onlyParts: boolean;
  documents: number; // how many documents it holds in all, parts included
};

// A document joined over several pages: one card. All of it is the visitor's own.
export type JoinedDocument = {
  firstId: string; // its first part: what the card opens
  partIds: string[]; // every part, in order
  title: string; // its first part's name
  atPageId: string; // the page whose place in the list the card takes (its first part's)
  savedAt: string; // when that page was kept, ISO date
  pageIds: string[]; // the pages it is on, in part order, each once
};

// One saved document, as its row shows it. All of it is the visitor's own.
export type LibraryDocument = {
  id: string;
  name: string; // as shown: its title, or "Untitled <noun>"
  noun: string; // what its template calls one, e.g. "recipe"
  // It looks like the rest of another document: the ones it could follow, best guess
  // first. `clear`: there is exactly one, and the plain two-button question is shown.
  // Null if there is nothing to ask.
  question: { clear: boolean; candidates: FollowCandidate[] } | null;
};

// A document this one could follow. `documentName` is the name of the whole document it
// belongs to (its own name unless it is already a later part of a joined one).
export type FollowCandidate = { id: string; pageId: string; name: string; documentName: string };

type Duplicate = { pageId: string; recipeId: string | null };

// A photo that is not (or not yet) a page in the list.
type Item = {
  key: string;
  file: File;
  pick: number; // which pick it came from; one pick is one batch on the server
  state: "queued" | "preparing" | "uploading" | "kept" | "skipped" | "duplicate" | "not-kept";
  message?: string; // for "not-kept": the server's own words
  duplicate?: Duplicate;
  pageId?: string; // once kept, until the list shows it
  thumbUrl?: string; // an object URL for its thumbnail copy, once its copies are made
};

type Job = { kind: "photo"; key: string; copy: boolean } | { kind: "read"; pageId: string };

const HEADING_ID = "recipes-heading";
const WATCH_EVERY_MS = 5000;
// Watching stops when nothing in the list has changed for this long. It is longer than the
// server's long wait (WAITING_LONG in lib/library.ts, 5 minutes), so a page the background
// reader missed is seen to be waiting long, and read, during the same visit.
const WATCH_FOR_MS = 7 * 60 * 1000;

// A page set aside: read, and found to be of a kind Heirloom does not read yet, or not a
// written page at all. It is kept either way. These are the core's words, not a template's:
// they name the kinds a page can look like (lib/pages.ts).
const LOOKS_WORDS: Record<PageLook, string> = {
  letter: "This looks like a letter. It's kept safe; Heirloom will read letters soon.",
  journal: "This looks like a journal page. It's kept safe.",
  list: "This looks like a list. It's kept safe.",
  photo: "This looks like a photograph. It's kept safe.",
  screen: "This doesn't look like a family page.",
  other: "Heirloom isn't sure what kind of page this is. It's kept safe.",
};

// The first words of the line shown when a page is set aside during this visit (4c). The
// line ends "It's kept in Other pages."
const SET_ASIDE_NOW_WORDS: Record<PageLook, string> = {
  letter: "This looks like a letter.",
  journal: "This looks like a journal page.",
  list: "This looks like a list.",
  photo: "This looks like a photograph.",
  screen: "This doesn't look like a family page.",
  other: "Heirloom isn't sure what kind of page this is.",
};
const OTHER_PAGES_ID = "other-pages";

const STATUS_WORDS: Record<Exclude<PageStatus, "ready" | "set_aside">, string> = {
  waiting: "Waiting to be read",
  reading: "Reading…",
  needs_look: "Needs a look",
};

const ITEM_WORDS: Record<Item["state"], string> = {
  queued: "Waiting its turn",
  preparing: "Getting ready…",
  uploading: "Uploading…",
  kept: "Reading…",
  skipped: "We couldn't open this photo here. A JPG or a screenshot of it will work.",
  duplicate: "Already in your Heirloom.",
  "not-kept": "That photo couldn't be kept just now. Please try it again in a little while.",
};

async function readJson(response: Response): Promise<Record<string, unknown>> {
  try {
    const body: unknown = await response.json();
    return typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
  } catch {
    return {};
  }
}

function readDuplicate(value: unknown): Duplicate | null {
  if (typeof value !== "object" || value === null) return null;
  const { pageId, recipeId } = value as Record<string, unknown>;
  if (typeof pageId !== "string") return null;
  return { pageId, recipeId: typeof recipeId === "string" ? recipeId : null };
}

// The read view of a document, at its own place on a page that holds several.
function readHref(documentId: string): string {
  return `/recipes/${documentId}/read#${readAnchor(documentId)}`;
}

// A kept page's small picture. The route checks the owner, so next/image (which fetches
// without the cookie) can't be used.
function PageThumb({ pageId, className }: { pageId: string; className?: string }) {
  return (
    <img
      className={className ? `library-row-thumb ${className}` : "library-row-thumb"}
      src={`/api/library/pages/${pageId}/image?size=thumb`}
      alt=""
      loading="lazy"
      decoding="async"
    />
  );
}

// A joined document's pages: a small mark of two sheets and their number, read out as
// "3 pages". The sheets are drawn in the text's own colour.
function PageCount({ count }: { count: number }) {
  return (
    <span className="library-row-pages" role="img" aria-label={`${count} pages`}>
      <svg viewBox="0 0 20 20" aria-hidden="true" focusable="false">
        <path d="M7 2.5h8.5v12" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
        <rect x="3.5" y="5.5" width="9" height="12" rx="1" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
      {count}
    </span>
  );
}

type LibraryProps = {
  pages: LibraryPage[];
  joined: JoinedDocument[];
  templateId: string;
  // Pages are waiting and today's reading is used up (worked out by the server, page.tsx).
  readingUsedUp: boolean;
};

export function Library({ pages, joined, templateId, readingUsedUp }: LibraryProps) {
  const router = useRouter();

  const [items, setItems] = useState<Item[]>([]);
  const [reading, setReading] = useState<string[]>([]); // pages this tab is having read right now
  const [working, setWorking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");
  // Rows whose "Remove" didn't work: the line each one shows (4a), by page.
  const [notRemoved, setNotRemoved] = useState<Record<string, string>>({});
  function noteNotRemoved(pageId: string, message: string | null) {
    setNotRemoved((was) => {
      const { [pageId]: _gone, ...rest } = was;
      return message ? { ...rest, [pageId]: message } : rest;
    });
  }
  // Pages set aside while this page is open (4c): what the line above the list starts
  // with, or null when there is nothing to say.
  const [asideNote, setAsideNote] = useState<{ words: string; many: boolean } | null>(null);
  const otherPages = useRef<HTMLDetailsElement>(null);
  // Where each page stood the last time the list was read. Null until the first look, so
  // pages already set aside when the page is opened say nothing.
  const stoodAt = useRef<Map<string, PageStatus> | null>(null);
  useEffect(() => {
    const before = stoodAt.current;
    stoodAt.current = new Map(pages.map((page) => [page.pageId, page.status]));
    if (!before) return;
    const fresh = pages.filter((page) => page.status === "set_aside" && before.get(page.pageId) !== "set_aside");
    if (fresh.length === 1) setAsideNote({ words: SET_ASIDE_NOW_WORDS[fresh[0].looksLike ?? "other"], many: false });
    else if (fresh.length > 1) setAsideNote({ words: `${fresh.length} pages look like something else.`, many: true });
  }, [pages]);

  // The line's link: open the group, bring it into view and put the keyboard on its
  // summary. The browser's own jump to the fragment is stopped: it would take the focus
  // away again. Without this script the link still goes to the group.
  function openOtherPages(event: React.MouseEvent<HTMLAnchorElement>) {
    const group = otherPages.current;
    if (!group) return;
    event.preventDefault();
    group.open = true;
    group.scrollIntoView({ block: "nearest" });
    group.querySelector("summary")?.focus();
  }
  // "Dismiss" goes away with the line, so the keyboard is put on the page's heading.
  function dismissAsideNote() {
    setAsideNote(null);
    document.getElementById(HEADING_ID)?.focus();
  }

  // What the notice says: this tab's own line, or else the day's line when the server
  // found pages waiting with no reading left today.
  const shownNotice = notice ?? (readingUsedUp ? READING_USED_UP_WORDS : null);

  // The join just made in this tab: which part was joined, onto which document. The row
  // that asked is gone once the list is read again, so it is remembered here. It only
  // counts while the list shows exactly that: the document, ending with that part.
  const [lastJoin, setLastJoin] = useState<{ restId: string; firstId: string } | null>(null);
  const justJoined =
    lastJoin &&
    joined.find((document) => document.firstId === lastJoin.firstId && document.partIds.at(-1) === lastJoin.restId)
      ? lastJoin
      : null;
  // When the joined card first shows it, say so and move focus to its title.
  const toldJoin = useRef<typeof lastJoin>(null);
  useEffect(() => {
    if (!justJoined || toldJoin.current === justJoined) return;
    toldJoin.current = justJoined;
    const made = joined.find((document) => document.firstId === justJoined.firstId);
    if (!made) return;
    setAnnouncement(`Joined. “${made.title}” now spans ${made.pageIds.length} pages.`);
    document.getElementById(`joined-${made.firstId}`)?.focus();
  }, [justJoined, joined]);

  // The work list and its bookkeeping live in refs: the loop below outlives any one render.
  const itemsRef = useRef<Item[]>([]);
  const jobs = useRef<Job[]>([]);
  const running = useRef(false);
  const picks = useRef(0);
  const batches = useRef(new Map<number, string>()); // pick → the server's batch id
  const readingPaused = useRef(false); // the day's reading ran out during this run
  const readInBackground = useRef(false); // a photo of this run was handed to the background reader
  const pickedUp = useRef(new Set<string>()); // long-waiting pages that had their one try this visit

  function update(next: Item[]) {
    // A picture whose card is gone (or has a newer picture) gives its memory back.
    const shown = new Set(next.map((item) => item.thumbUrl));
    for (const item of itemsRef.current) {
      if (item.thumbUrl && !shown.has(item.thumbUrl)) URL.revokeObjectURL(item.thumbUrl);
    }
    itemsRef.current = next;
    setItems(next);
  }
  // And all of them when the page is left. A photo still being got ready then makes no
  // picture: there would be no card to show it and nothing to give it back.
  const left = useRef(false);
  useEffect(() => {
    left.current = false;
    return () => {
      left.current = true;
      for (const item of itemsRef.current) if (item.thumbUrl) URL.revokeObjectURL(item.thumbUrl);
    };
  }, []);
  function patch(key: string, change: Partial<Item>) {
    update(itemsRef.current.map((item) => (item.key === key ? { ...item, ...change } : item)));
  }
  function dismiss(key: string) {
    update(itemsRef.current.filter((item) => item.key !== key));
  }

  // A kept photo leaves the top of the list once the list itself shows its page.
  useEffect(() => {
    const listed = new Set(pages.map((page) => page.pageId));
    const next = itemsRef.current.filter((item) => !(item.pageId && listed.has(item.pageId)));
    if (next.length !== itemsRef.current.length) update(next);
  }, [pages]);

  // Pages are read in the background (or in another tab): follow them by asking for the
  // list again every few seconds while a page is being read, or is waiting and could still
  // be read today. `standing` is where every page stands; each time it changes the watch
  // starts over, and after WATCH_FOR_MS without a change it stops by itself.
  const standing = pages.map((page) => `${page.pageId}:${page.status}`).join(" ");
  const readingElsewhere =
    !working &&
    pages.some((page) => page.status === "reading" || (page.status === "waiting" && !readingUsedUp));
  useEffect(() => {
    if (!readingElsewhere) return;
    // Not while the tab is hidden: coming back to it catches up (below).
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, WATCH_EVERY_MS);
    const enough = window.setTimeout(() => window.clearInterval(timer), WATCH_FOR_MS);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(enough);
    };
  }, [readingElsewhere, standing, router]);
  useEffect(() => {
    const catchUp = () => {
      if (document.visibilityState === "visible" && !running.current) router.refresh();
    };
    document.addEventListener("visibilitychange", catchUp);
    return () => document.removeEventListener("visibilitychange", catchUp);
  }, [router]);

  // The fallback: pages the background reader missed (`waitingLong`) get one try each per
  // visit, oldest first (the list is newest first). If the answer is "not yet", the page is
  // left for the next visit. Looked at each time the list is read again, so a page that
  // turns long-waiting while this page is open is read then.
  const longWaiting = pages
    .filter((page) => page.waitingLong)
    .map((page) => page.pageId)
    .reverse()
    .join(" ");
  useEffect(() => {
    // Not when the day's reading is used up: every try would only be told "not yet".
    if (!longWaiting || readingUsedUp) return;
    const fresh = longWaiting.split(" ").filter((pageId) => !pickedUp.current.has(pageId));
    if (fresh.length === 0) return;
    for (const pageId of fresh) pickedUp.current.add(pageId);
    jobs.current.push(...fresh.map((pageId): Job => ({ kind: "read", pageId })));
    void run();
    // `run` is the same work loop on every render; only the list and the day's line matter.
  }, [longWaiting, readingUsedUp]);

  // The capture bar covers the bottom of a phone's screen, and grows when it carries a
  // notice. Its height is handed to the styles (globals.css), which keep that much room
  // under the list, so no row ends up behind it.
  const captureBar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const bar = captureBar.current;
    if (!bar || typeof ResizeObserver === "undefined") return;
    const root = document.documentElement;
    const tell = () => root.style.setProperty("--capture-bar-height", `${bar.offsetHeight}px`);
    const watcher = new ResizeObserver(tell);
    watcher.observe(bar);
    tell();
    return () => {
      watcher.disconnect();
      root.style.removeProperty("--capture-bar-height");
    };
  }, []);

  useLeaveWarning(items.some((item) => item.state === "queued" || item.state === "preparing" || item.state === "uploading"));

  // Stop the rest of the photos (the Heirloom is full, or the sign-in has ended).
  function stopPhotos(message: string) {
    jobs.current = jobs.current.filter((job) => job.kind !== "photo");
    update(itemsRef.current.filter((item) => item.state !== "queued"));
    setNotice(message);
  }

  // Ask the server to read one kept page. It reads its own stored copy; nothing is sent.
  async function readPage(pageId: string) {
    setReading((ids) => [...ids, pageId]);
    try {
      const response = await fetch(`/api/library/pages/${pageId}/read`, { method: "POST" });
      const body = await readJson(response);
      if (body.status === "waiting") {
        // Not yet (the day's reading is used up, or the model is busy). The page is kept;
        // the rest of this run only uploads, and the server's own gentle line says why.
        readingPaused.current = true;
        if (typeof body.error === "string") setNotice(body.error);
      }
      if (response.status === 401) stopPhotos("Please sign in again to keep adding photos.");
    } catch {
      // Offline, or the tab is closing. The page is kept; it stays as the server last saw it.
    } finally {
      setReading((ids) => ids.filter((id) => id !== pageId));
      router.refresh();
    }
  }

  async function addPhoto(job: Extract<Job, { kind: "photo" }>) {
    const item = itemsRef.current.find((candidate) => candidate.key === job.key);
    if (!item) return; // dismissed while it waited
    patch(item.key, { state: "preparing", duplicate: undefined, message: undefined });

    let hash: string;
    try {
      hash = await hashFile(item.file);
    } catch {
      patch(item.key, { state: "skipped" });
      return;
    }

    // Already kept? Asked before the heavier work. The upload asks again, so a miss here is harmless.
    if (!job.copy) {
      try {
        const response = await fetch("/api/library/duplicates", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ hash }),
        });
        const duplicate = readDuplicate((await readJson(response)).duplicate);
        if (duplicate) {
          patch(item.key, { state: "duplicate", duplicate });
          return;
        }
      } catch {
        // carry on: the upload checks too
      }
    }

    const copies = await makeCopies(item.file);
    if (!copies) {
      patch(item.key, { state: "skipped" });
      return;
    }

    patch(item.key, { state: "uploading", thumbUrl: left.current ? undefined : URL.createObjectURL(copies.thumbnail) });
    const form = new FormData();
    form.append("print", copies.print, "print.jpg");
    form.append("thumb", copies.thumbnail, "thumb.jpg");
    form.append("model", copies.model, "model.jpg");
    form.append("hash", hash);
    form.append("template", templateId);
    form.append("name", item.file.name);
    const batch = batches.current.get(item.pick);
    if (batch) form.append("batch", batch);
    if (job.copy) form.append("copy", "1");

    let response: Response;
    try {
      response = await fetch("/api/library/pages", { method: "POST", body: form });
    } catch {
      patch(item.key, { state: "not-kept" });
      return;
    }
    const body = await readJson(response);

    if (response.status === 409) {
      const duplicate = readDuplicate(body.duplicate);
      patch(item.key, duplicate ? { state: "duplicate", duplicate } : { state: "not-kept" });
      return;
    }
    if (!response.ok || typeof body.pageId !== "string") {
      const message = typeof body.error === "string" ? body.error : undefined;
      if (response.status === 401) {
        patch(item.key, { state: "not-kept", message: "Please sign in again to keep adding photos." });
        stopPhotos("Please sign in again to keep adding photos.");
        router.refresh(); // brings the sign-in back
      } else if (body.reason === "full" || body.reason === "plan" || body.reason === "paused") {
        dismiss(item.key);
        stopPhotos(message ?? ITEM_WORDS["not-kept"]);
      } else {
        patch(item.key, { state: "not-kept", message });
      }
      return;
    }

    if (typeof body.batchId === "string") batches.current.set(item.pick, body.batchId);
    patch(item.key, { state: "kept", pageId: body.pageId });
    router.refresh();
    // "queued": the server reads it in the background, and this tab only watches. Anything
    // else (no queue on this server, or an older server): ask for the read, as before.
    if (body.reading === "queued") readInBackground.current = true;
    else if (!readingPaused.current) await readPage(body.pageId);
  }

  // One thing at a time, in order, until the list is empty.
  async function run() {
    if (running.current) return;
    running.current = true;
    setWorking(true);
    try {
      for (let job = jobs.current.shift(); job; job = jobs.current.shift()) {
        if (job.kind === "photo") await addPhoto(job);
        else if (!readingPaused.current) await readPage(job.pageId);
      }
    } finally {
      running.current = false;
      readingPaused.current = false;
      setWorking(false);
      // Photos handed to the background reader may not be read yet, so this only speaks
      // of the adding. Each card says where its page stands.
      setAnnouncement(readInBackground.current ? "Done adding photos." : "All done.");
      readInBackground.current = false;
      router.refresh();
    }
  }

  function handlePick(event: React.ChangeEvent<HTMLInputElement>) {
    const files = Array.from(event.target.files ?? []);
    event.target.value = ""; // so the same photo can be picked again later
    if (files.length === 0) return;

    const pick = ++picks.current;
    const added: Item[] = files.map((file, index) => ({ key: `${pick}-${index}`, file, pick, state: "queued" }));
    update([...itemsRef.current, ...added]);
    jobs.current.push(...added.map((item): Job => ({ kind: "photo", key: item.key, copy: false })));
    setNotice(null);
    setAsideNote(null); // the set-aside line stays only until the next photo
    setAnnouncement(files.length === 1 ? "Adding 1 photo." : `Adding ${files.length} photos.`);
    void run();
  }

  function addAgain(key: string) {
    patch(key, { state: "queued", duplicate: undefined });
    jobs.current.push({ kind: "photo", key, copy: true });
    void run();
  }

  function readAgain(pageId: string) {
    if (jobs.current.some((job) => job.kind === "read" && job.pageId === pageId)) return;
    jobs.current.push({ kind: "read", pageId });
    void run();
  }

  const nothingYet = pages.length === 0 && items.length === 0;
  // Where a page stands: "reading" while this tab is having it read, else as the list says.
  const statusOf = (page: LibraryPage): PageStatus => (reading.includes(page.pageId) ? "reading" : page.status);
  const setAside = pages.filter((page) => !page.onlyParts && statusOf(page) === "set_aside");
  // The set-aside line only makes sense while there is a group for its link to open.
  const shownAsideNote = setAside.length > 0 ? asideNote : null;

  return (
    <>
      <section className="add-photos" aria-label="Add photos">
        {/* Wider screens: one filled button. It is the label of the file input before it,
            which is hidden but takes the keyboard (the ring is drawn on the label). */}
        <div className="desktop-only">
          <input
            id="add-photos"
            className="visually-hidden"
            type="file"
            accept="image/*"
            multiple
            aria-describedby={nothingYet ? "add-photos-hint" : undefined}
            onChange={handlePick}
          />
          <label htmlFor="add-photos" className="button button-filled">
            Add photos
          </label>
        </div>
        {/* For both: spoken progress ("Adding 3 photos.", "All done."). */}
        <p className="visually-hidden" aria-live="polite">
          {announcement}
        </p>
      </section>

      {/* Phones: the capture bar, fixed at the bottom in thumb reach (globals.css). Two real
          file inputs, each with its label drawn as the button. Both feed the same queue as
          "Add photos". The bar stays put, so the next photo is one tap away. */}
      <div className="capture-bar phone-only" role="group" aria-label="Add photos" ref={captureBar}>
        {shownNotice && (
          <p className="capture-bar-notice" role="status">
            {shownNotice}
          </p>
        )}
        <div className="capture-bar-buttons">
          {/* The photo library: several at once. */}
          <input
            id="choose-photos"
            className="visually-hidden"
            type="file"
            accept="image/*"
            multiple
            onChange={handlePick}
          />
          <label htmlFor="choose-photos" className="capture-round capture-library">
            <span className="visually-hidden">Choose photos</span>
            {/* Two pictures, one behind the other. */}
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path d="M4 7.5v10a2 2 0 0 0 2 2h11" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
              <rect x="7" y="4" width="13" height="12" rx="2" fill="none" stroke="currentColor" strokeWidth="1.5" />
              <circle cx="11" cy="8" r="1.25" fill="currentColor" />
              <path d="M8 14l3.5-3.5 2.5 2.5 2-2 3.5 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
            </svg>
          </label>
          {/* The main button. `capture` opens the back camera directly; one photo at a time. */}
          <input
            id="take-photo"
            className="visually-hidden"
            type="file"
            accept="image/*"
            capture="environment"
            onChange={handlePick}
          />
          <label htmlFor="take-photo" className="capture-round capture-camera">
            <span className="visually-hidden">Take a photo</span>
            <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false">
              <path
                d="M4.5 8h3l1.5-2.5h6L16.5 8h3a1.5 1.5 0 0 1 1.5 1.5v8a1.5 1.5 0 0 1-1.5 1.5h-15A1.5 1.5 0 0 1 3 17.5v-8A1.5 1.5 0 0 1 4.5 8z"
                fill="none"
                stroke="currentColor"
                strokeWidth="1.5"
                strokeLinejoin="round"
              />
              <circle cx="12" cy="13" r="3.25" fill="none" stroke="currentColor" strokeWidth="1.5" />
            </svg>
          </label>
        </div>
      </div>

      {/* One banner slot above the list (4c). Both status paragraphs are always here, so
          their words are spoken when they arrive. */}
      <div className="library-banner">
        {/* The gentle notice, on wider screens (a phone shows it in the capture bar). */}
        <div className={shownNotice ? "library-note desktop-only" : "desktop-only"}>
          <p className="library-note-words" role="status">
            {shownNotice}
          </p>
        </div>
        {/* A page was just set aside. With a notice showing, wider screens leave this to
            the notice; a phone shows it here. "Dismiss" sits outside the status paragraph
            and is not read with it. */}
        <div className={shownAsideNote ? (shownNotice ? "library-note phone-only" : "library-note") : undefined}>
          <p className="library-note-words" role="status">
            {shownAsideNote && (
              <>
                {shownAsideNote.words} {shownAsideNote.many ? "They're" : "It's"} kept in{" "}
                <a href={`#${OTHER_PAGES_ID}`} onClick={openOtherPages}>
                  Other pages
                </a>
                .
              </>
            )}
          </p>
          {shownAsideNote && (
            <button type="button" className="button button-text" onClick={dismissAsideNote}>
              Dismiss
            </button>
          )}
        </div>
      </div>

      {nothingYet && (
        <>
          <p>Nothing here yet. Add photos of handwritten pages, and they&apos;ll be kept and read for you.</p>
          <p id="add-photos-hint" className="picker-hint desktop-only">
            Photos or scans of handwritten pages. Pick as many as you like: each one is kept, then read for you.
          </p>
        </>
      )}

      {!nothingYet && (
        <ul className="library-rows">
          {items.map((item) => (
            <li key={item.key} className="library-row">
              {item.thumbUrl ? (
                // Decorative: the words beside it say where the photo stands.
                <img className="library-row-thumb" src={item.thumbUrl} alt="" decoding="async" />
              ) : (
                <div className="library-row-thumb library-row-thumb-empty" aria-hidden="true" />
              )}
              <div className="library-row-body">
                {/* A phone's camera names every photo alike, so the name is left to wider screens. */}
                <p className="library-row-title desktop-only">{item.file.name}</p>
                <p className="library-row-status">{item.message ?? ITEM_WORDS[item.state]}</p>
                {(item.state === "duplicate" || item.state === "skipped" || item.state === "not-kept") && (
                  <div className="picker-actions">
                    {item.state === "duplicate" && item.duplicate && (
                      <Link
                        className="button button-tonal"
                        href={item.duplicate.recipeId ? `/recipes/${item.duplicate.recipeId}` : "/recipes"}
                        onClick={() => dismiss(item.key)}
                      >
                        Open it
                      </Link>
                    )}
                    {item.state === "duplicate" && (
                      <button type="button" className="button button-text" onClick={() => addAgain(item.key)}>
                        Add it again
                      </button>
                    )}
                    <button type="button" className="button button-text" onClick={() => dismiss(item.key)}>
                      Dismiss
                    </button>
                  </div>
                )}
              </div>
            </li>
          ))}

          {/* In motion: kept pages that are waiting, being read or needing a look. They
              stay up here, under the photos on their way, until done. */}
          {pages.map((page) => {
            const status = statusOf(page);
            if (page.onlyParts || status === "ready" || status === "set_aside") return null;
            return (
              <li key={page.pageId} className="library-row">
                {/* Decorative: the words beside it say where the page stands. */}
                <PageThumb pageId={page.pageId} />
                <div className="library-row-body">
                  <p className="library-row-title">
                    Saved <LocalDate iso={page.savedAt} />
                  </p>
                  <p className="library-row-status">{STATUS_WORDS[status]}</p>
                  {status === "needs_look" && (
                    <div className="picker-actions">
                      <button type="button" className="button button-tonal" onClick={() => readAgain(page.pageId)}>
                        Try reading again
                      </button>
                    </div>
                  )}
                  {/* "Remove" didn't work: said here, on the row, not in its menu. */}
                  {status !== "reading" && notRemoved[page.pageId] && (
                    <p className="picker-error" role="alert">
                      {notRemoved[page.pageId]}
                    </p>
                  )}
                </div>
                {/* "Remove", out of the way in the row's "More" menu. Not while the page is
                    being read. These rows have no title yet, so the button is named by
                    the day the page was saved. */}
                {status !== "reading" && (
                  <RowMenu
                    name={
                      <>
                        More for the page saved <LocalDate iso={page.savedAt} />
                      </>
                    }
                  >
                    <RemovePage
                      pageId={page.pageId}
                      focusAfter={HEADING_ID}
                      onProblem={(message) => noteNotRemoved(page.pageId, message)}
                    />
                  </RowMenu>
                )}
              </li>
            );
          })}

          {/* Done: one row per document, newest page first. */}
          {pages.map((page) => (
            <Fragment key={page.pageId}>
              {/* A joined document's one row, where its first page would be. */}
              {joined
                .filter((made) => made.atPageId === page.pageId)
                .map((made) => (
                  <li key={made.firstId} className="library-row">
                    {/* Decorative: the title beside it says what the pages are. */}
                    <PageThumb pageId={made.pageIds[0] ?? page.pageId} />
                    <div className="library-row-body">
                      <p className="library-row-title">
                        <Link className="desktop-only" id={`joined-${made.firstId}`} href={`/recipes/${made.firstId}`}>
                          {made.title}
                        </Link>
                        <Link className="phone-only" href={`/recipes/${made.firstId}/read`}>
                          {made.title}
                        </Link>{" "}
                        <PageCount count={made.pageIds.length} />
                      </p>
                      <p className="library-row-status desktop-only">
                        Saved <LocalDate iso={made.savedAt} />
                      </p>
                      <div className="curate-tools desktop-only">
                        <JoinedControls
                          joined={made}
                          undoId={justJoined?.firstId === made.firstId ? justJoined.restId : null}
                          focusAfter={HEADING_ID}
                          announce={setAnnouncement}
                        />
                      </div>
                    </div>
                  </li>
                ))}

              {/* A read page with no document left on it: its picture and its day. */}
              {!page.onlyParts && page.recipes.length === 0 && statusOf(page) === "ready" && (
                <li className="library-row">
                  <PageThumb pageId={page.pageId} />
                  <div className="library-row-body">
                    <p className="library-row-title">
                      Saved <LocalDate iso={page.savedAt} />
                    </p>
                  </div>
                </li>
              )}

              {/* One row per document on the page, in page order: picture and title. */}
              {page.recipes.map((recipe) => (
                <li key={recipe.id} className="library-row">
                  {/* Decorative: the title beside it says what the page is. */}
                  <PageThumb pageId={page.pageId} />
                  <div className="library-row-body">
                    <p className="library-row-title">
                      <Link className="desktop-only" id={`document-${recipe.id}`} href={`/recipes/${recipe.id}`}>
                        {recipe.name}
                      </Link>
                      <Link className="phone-only" href={readHref(recipe.id)}>
                        {recipe.name}
                      </Link>
                    </p>
                    <p className="library-row-status desktop-only">
                      Saved <LocalDate iso={page.savedAt} />
                    </p>
                    <div className="curate-tools desktop-only">
                      <Continuation
                        document={recipe}
                        focusAfter={`document-${recipe.id}`}
                        onJoined={(firstId) => setLastJoin({ restId: recipe.id, firstId })}
                      />
                    </div>
                  </div>
                  <div className="library-row-end desktop-only">
                    <DeleteRecipe
                      recipeId={recipe.id}
                      name={recipe.name}
                      noun={recipe.noun}
                      lastOnPage={page.documents === 1}
                      focusAfter={HEADING_ID}
                    />
                  </div>
                </li>
              ))}
            </Fragment>
          ))}
        </ul>
      )}

      {/* Set aside: pages of a kind Heirloom does not read yet. Kept, out of the way, in a
          group that starts closed. Said gently, with Remove offered and nothing pushed; no
          "Try reading again": each was read, and would read the same. */}
      {setAside.length > 0 && (
        <details className="library-other" id={OTHER_PAGES_ID} ref={otherPages}>
          <summary>Other pages ({setAside.length})</summary>
          <ul className="library-rows">
            {setAside.map((page) => (
              <li key={page.pageId} className="library-row">
                {/* Decorative: the words beside it say what the page looks like. */}
                <PageThumb pageId={page.pageId} />
                <div className="library-row-body">
                  <p className="library-row-title">
                    Saved <LocalDate iso={page.savedAt} />
                  </p>
                  <p className="library-row-status">{LOOKS_WORDS[page.looksLike ?? "other"]}</p>
                  <div className="picker-actions">
                    <RemovePage pageId={page.pageId} focusAfter={HEADING_ID} />
                  </div>
                </div>
              </li>
            ))}
          </ul>
        </details>
      )}
    </>
  );
}
