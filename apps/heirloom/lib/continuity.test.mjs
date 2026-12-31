// Made-up-data test for lib/continuity.ts. No test framework and no dependency:
//   pnpm test            (from the repo root or from apps/heirloom)
//   node lib/continuity.test.mjs
// Needs Node 22.15 or later: Node runs the TypeScript file directly, and the hook below lets
// it follow the app's imports, which are written without ".ts".
// Every document here is made up. It ends with "N passed, 0 failed" or exits with 1.
import { registerHooks } from "node:module";
registerHooks({
  resolve(specifier, context, next) {
    try {
      return next(specifier, context);
    } catch (error) {
      if (specifier.startsWith(".")) return next(specifier + ".ts", context);
      throw error;
    }
  },
});
const c = await import(new URL("./continuity.ts", import.meta.url).href);

let passed = 0;
let failed = 0;
function check(name, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (ok) passed += 1;
  else {
    failed += 1;
    console.log(`NOT OK  ${name}\n   got  ${JSON.stringify(got)}\n   want ${JSON.stringify(want)}`);
  }
}

const recipe = { onward: { en: ["see page"], fr: ["voir page"] } };
const m = c.allMarkers(recipe);
const any = (text) => c.findMarker(text, m.all);
const rest = (text) => any(text)?.rest ?? null;

// Point 1
for (const t of ["Continued from other side", "Continued from page 1", "Continued on reverse", "See other side", "Suite de la page 1", "Suite de la page précédente"])
  check(`1 only marker: ${t}`, rest(t), "");
// Point 2
for (const t of ["T.S.V.P.", "TSVP", "t.s.v.p", "(over)", "P.T.O.", "PTO", "cont.", "contd", "Cont’d", "voir verso", "voir au dos", "(suite et fin)", "(SUITE.)", "À suivre", "Continued on next page", "suite au verso"])
  check(`2 only marker: ${t}`, rest(t), "");
// Trailing markers
for (const t of ["Tarte au sucre (suite)", "Tarte au sucre - suite", "Tarte au sucre -suite", "Tarte au sucre, suite.", "Tarte au sucre (suite p. 2)", "Tarte au sucre (suite) (p. 2)", "Tarte au sucre (suite) [2/3]"])
  check(`trailing: ${t}`, rest(t), "Tarte au sucre");
// Not markers
for (const t of ["Suite royale", "Continued Fraction Cake", "Suite du gâteau", "Tarte-suite", "Overnight oats", "Tarte au sucre (p. 2)", ""])
  check(`not a marker: ${t}`, any(t), null);
// Point 12
check("12 curly double quotes", rest("“suite”"), "");
check("12 curly single quotes", rest("‘suite’"), "");
check("12 guillemets", rest("« suite »"), "");
// Point 11
check("11 range", c.readPageNumber("p. 10-11"), { number: 10, of: null });
check("11 of", c.readPageNumber("page 2 of 3"), { number: 2, of: 3 });
check("11 slash", c.readPageNumber("2/3"), { number: 2, of: 3 });
check("11 sur", c.readPageNumber("page 2 sur 3"), { number: 2, of: 3 });
check("11 dashes", c.readPageNumber("- 2 -"), { number: 2, of: null });
check("11 separate of", c.readPageNumber("2", "3"), { number: 2, of: 3 });
check("11 none", c.readPageNumber("no number"), null);

// continuityFromText, with a made-up template
const specs = [
  { key: "title", kind: "text", label: "Title" },
  { key: "ingredients", kind: "list", label: "Ingredients" },
  { key: "method", kind: "longText", label: "Method" },
  { key: "notes", kind: "longText", label: "Notes" },
];
const line = (text, origin = "written") => ({ id: text, text, origin });
const from = (values, unwritten = []) => c.continuityFromText(specs, { values, unwritten }, m);
const base = { ingredients: [line("2 tasses de farine")], method: "Mélanger.\nCuire 30 min.", notes: "" };

let k = from({ ...base, title: "" });
check("5 empty title is not mid-way", [k.startsMidway, k.startMarker], [false, ""]);
k = from({ ...base, title: "(SUITE)" });
check("marker title starts mid-way", [k.startsMidway, k.startMarker, k.endsCutOff], [true, "(SUITE)", false]);
k = from({ ...base, title: "Tarte au sucre (suite)" });
check("trailing marker title", [k.startsMidway, k.startMarker], [true, "(suite)"]);
k = from({ ...base, title: "suite" }, ["title"]);
check("5 visitor-typed title is not the writer's", k.startsMidway, false);
k = from({ ...base, title: "Pie crust - see page 4" });
check("8 cross-reference does not start mid-way", k.startsMidway, false);
k = from({ ...base, title: "Tarte au sucre (voir au verso)" });
check("onward marker in title is ignored", [k.startsMidway, k.endsCutOff, k.endMarker], [false, false, ""]);
k = from({ ...base, title: "Eggs, over" });
check("Eggs, over is a plain title", k, c.NO_CONTINUITY);
k = from({ ...base, title: "Tarte", method: "Mélanger.\n(suite au verso)", notes: "Bon avec du thé" });
check("plan: only the document's last written line ends it", k.endsCutOff, false);
k = from({ ...base, title: "Tarte", method: "Mélanger.\n(suite au verso)", notes: "typed by the visitor" }, ["notes"]);
check("visitor's notes are not the last written line", [k.endsCutOff, k.endMarker], [true, "(suite au verso)"]);
k = from({ ...base, title: "Tarte", method: "Mélanger.\n" + "(" + " ".repeat(80000) + "x" });
check("long last line is not searched", k.endsCutOff, false);
{
  const started = Date.now();
  c.findMarker("(" + " ".repeat(80000) + "x", m.all);
  c.titleWithoutMarker("(" + " ".repeat(80000) + "x", m);
  check("long line is fast", Date.now() - started < 100, true);
}
{
  // the recipe's real shape: a sections field
  const sectionSpecs = [{ key: "title", kind: "text", label: "Title" }, { key: "parts", kind: "sections", label: "Parts" }];
  const section = (label, lines, origin = "written") => ({ id: label, label: { text: label, origin }, blocks: [{ id: label + "b", kind: "method", heading: { text: "", origin: "added" }, lines }] });
  const at = (sections, title = "Tarte") => c.continuityFromText(sectionSpecs, { values: { title, parts: sections }, unwritten: [] }, m);
  check("sections: last line marker", at([section("Pâte", [line("Mélanger")]), section("Garniture", [line("Cuire"), line("T.S.V.P.")])]).endMarker, "T.S.V.P.");
  check("sections: marker ending an earlier section is not the end", at([section("Pâte", [line("voir page 12")]), section("Garniture", [line("Cuire")])]).endsCutOff, false);
  check("sections: a label that is a marker is not an end", at([section("(Suite)", [])], "").endsCutOff, false);
  check("sections: added last line ignored", at([section("Pâte", [line("Cuire"), line("suite", "added")])]).endsCutOff, false);
}
k = from({ ...base, title: "Tarte", method: "Mélanger.\nCuire 30 min. (suite au verso)" });
check("7 marker in brackets on the last line", [k.endsCutOff, k.endMarker], [true, "(suite au verso)"]);
k = from({ ...base, title: "Tarte", method: "Mélanger.\nServir chaud, suite" });
check("7 comma tail on last line is not enough", k.endsCutOff, false);
k = from({ ...base, title: "Tarte", ingredients: [line("farine"), line("continued", "added")] });
check("5 visitor-added last line is ignored", k.endsCutOff, false);
k = from({ ...base, title: "Tarte", method: "Mélanger.\nT.S.V.P." });
check("2 T.S.V.P. ends cut off", [k.endsCutOff, k.endMarker], [true, "T.S.V.P."]);
k = from({ ...base, title: "Tarte" });
check("plain document", k, c.NO_CONTINUITY);
check("titleWithoutMarker", c.titleWithoutMarker("Tarte au sucre (suite)", m), "Tarte au sucre");
check("titleWithoutMarker only marker", c.titleWithoutMarker("(SUITE)", m), "");
check("titleWithoutMarker plain", c.titleWithoutMarker(" Pain ", m), "Pain");
for (const t of ["Tarte au sucre (2)", "Tarte au sucre (p. 2)", "Tarte au sucre (voir au verso)", "Tarte au sucre (suite) (p. 2)"])
  check(`compare: ${t}`, c.titleWithoutMarker(t, m), "Tarte au sucre");
check("compare: Eggs, over", c.titleWithoutMarker("Eggs, over", m), "Eggs, over");
check("compare: Tarte au sucre 2", c.titleWithoutMarker("Tarte au sucre 2", m), "Tarte au sucre 2");

// Ranking
let n = 0;
function part(over = {}) {
  n += 1;
  const id = over.id ?? `part-${n}`;
  return {
    id, template: "recipe", pageId: `page-${id}`, title: "", firstOnPage: true, lastOnPage: true,
    batchId: "pick-1", positionInBatch: n, savedAt: 1000 + n, document: id,
    hasEarlierPart: false, hasNextPart: false, ...over,
    continuity: { ...c.NO_CONTINUITY, ...(over.continuity ?? {}) },
  };
}
const ids = (result) => result.candidates.map((x) => x.part.id);

check("5 ask: no title only", c.looksLikeTheRest(part()), false);
check("5 ask: marker", c.looksLikeTheRest(part({ continuity: { startMarker: "(suite)" } })), true);
check("5 ask: model says mid-way", c.looksLikeTheRest(part({ continuity: { startsMidway: true } })), true);
check("5 ask: page 2", c.looksLikeTheRest(part({ continuity: { pageNumber: 2 } })), true);
{
  const titled = part({ id: "t2", title: "Biscuits", continuity: { pageNumber: 2 } });
  check("ask: page 2 with its own title, alone", c.looksLikeTheRest(titled), false);
  check("ask: page 2 with its own title, others differ", c.looksLikeTheRest(titled, [part({ title: "Pain" })]), false);
  check("ask: page 2 sharing a title", c.looksLikeTheRest(titled, [titled, part({ title: "biscuits" })]), true);
  check("ask: same title on the same page does not count", c.looksLikeTheRest(titled, [part({ title: "Biscuits", pageId: titled.pageId })]), false);
}
check("5 ask: page 1", c.looksLikeTheRest(part({ continuity: { pageNumber: 1 } })), false);
check("4 ask: already joined before", c.looksLikeTheRest(part({ hasEarlierPart: true, continuity: { startsMidway: true } })), false);
check("ask: standalone", c.looksLikeTheRest(part({ continuity: { startsMidway: true, standalone: true } })), false);
check("ask: not first on page", c.looksLikeTheRest(part({ firstOnPage: false, continuity: { startsMidway: true } })), false);

// Point 3: the reviewer's example
{
  const pain = part({ id: "pain", title: "Pain", batchId: "old", positionInBatch: 0, savedAt: 1, continuity: { pageNumber: 1 } });
  const first = part({ id: "first", title: "Tarte au sucre", batchId: "new", positionInBatch: 0, savedAt: 500 });
  const second = part({ id: "second", title: "Tarte au sucre", batchId: "new", positionInBatch: 1, savedAt: 501, continuity: { pageNumber: 2, startMarker: "(suite)" } });
  const r = c.rankCandidates(second, [pain, first]);
  check("3 same title + page before, not cut off: listed, not clear", [ids(r), r.clear], [["first"], null]);
  const cutOff = { ...first, continuity: { ...first.continuity, endsCutOff: true } };
  const r2 = c.rankCandidates(second, [pain, cutOff]);
  check("3 cut off + page before: clear, and Pain is dropped", [ids(r2), r2.clear?.part.id], [["first"], "first"]);
}
{
  // number in the same pick counts; a differing title is never clear and sorts last
  const a = part({ id: "a", title: "Pain", batchId: "p", positionInBatch: 0, continuity: { pageNumber: 1 } });
  const b = part({ id: "b", title: "", batchId: "p", positionInBatch: 0, continuity: { endsCutOff: true } });
  const r = c.rankCandidates(part({ id: "r", title: "Tarte", batchId: "p", positionInBatch: 1, continuity: { pageNumber: 2 } }), [a, b]);
  check("3 differing title sorts last", ids(r), ["b", "a"]);
  check("3 differing title is never clear; adjacent cut-off is", r.clear?.part.id, "b");
}
{
  // number with matching title in another pick counts
  const a = part({ id: "a", title: "Tarte", batchId: "old", continuity: { pageNumber: 1, pageOf: 3 } });
  const r = c.rankCandidates(part({ id: "r", title: "Tarte", batchId: "new", continuity: { pageNumber: 2, pageOf: 3 } }), [a]);
  check("3 number + same title in another pick", [r.clear?.part.id, r.candidates[0].reasons], ["a", ["page-number", "same-title"]]);
  const wrongTotal = part({ id: "w", title: "Tarte", batchId: "old", continuity: { pageNumber: 1, pageOf: 4 } });
  const r2 = c.rankCandidates(part({ id: "r", title: "Tarte", batchId: "new", continuity: { pageNumber: 2, pageOf: 3 } }), [wrongTotal]);
  check("totals disagree: no page-number", r2.candidates[0].reasons, ["same-title"]);
  check("totals disagree: not clear", r2.clear, null);
}
{
  // two rules pointing at different parts: nothing clear
  const numbered = part({ id: "num", batchId: "p", positionInBatch: 0, continuity: { pageNumber: 1 } });
  const adjacent = part({ id: "adj", batchId: "p", positionInBatch: 2, continuity: { endsCutOff: true } });
  const r = c.rankCandidates(part({ id: "r", batchId: "p", positionInBatch: 3, continuity: { pageNumber: 2 } }), [numbered, adjacent]);
  check("3 rules disagree: not clear", r.clear, null);
  check("3 rules disagree: number first", ids(r), ["num", "adj"]);
}
{
  // two numbered candidates: nothing clear, both listed
  const one = part({ id: "one", batchId: "p", positionInBatch: 0, continuity: { pageNumber: 1 } });
  const two = part({ id: "two", batchId: "p", positionInBatch: 2, continuity: { pageNumber: 1 } });
  const r = c.rankCandidates(part({ id: "r", batchId: "p", positionInBatch: 3, continuity: { pageNumber: 2 } }), [one, two]);
  check("two numbered: not clear", [r.clear, ids(r)], [null, ["two", "one"]]);
}
{
  // Point 4: a part already joined to the rest is never offered
  const follower = part({ id: "x", document: "r", hasEarlierPart: true, batchId: "p", positionInBatch: 0, continuity: { endsCutOff: true } });
  const r = c.rankCandidates(part({ id: "r", document: "r", hasNextPart: true, batchId: "p", positionInBatch: 1 }), [follower]);
  check("4 no loop", ids(r), []);
}
{
  // Point 10: empty batch ids are not a pick
  const a = part({ id: "a", batchId: "", positionInBatch: 0, continuity: { endsCutOff: true } });
  const r = c.rankCandidates(part({ id: "r", batchId: "", positionInBatch: 1 }), [a]);
  check("10 empty batch: no next-in-pick", r.candidates[0].reasons, ["cut-off"]);
  check("10 empty batch: not clear", r.clear, null);
}
{
  // Point 9: ties. Same score and time: nearest page in the pick, then id. Input order does not matter.
  const far = part({ id: "far", batchId: "p", positionInBatch: 1, savedAt: 10, continuity: { endsCutOff: true } });
  const near = part({ id: "near", batchId: "p", positionInBatch: 4, savedAt: 10, continuity: { endsCutOff: true } });
  const other = part({ id: "another", batchId: "q", positionInBatch: 0, savedAt: 10, continuity: { endsCutOff: true } });
  const twin = part({ id: "a-twin", batchId: "q", positionInBatch: 9, savedAt: 10, continuity: { endsCutOff: true } });
  const none = part({ id: "none", batchId: "p", positionInBatch: 2, savedAt: 10 });
  const r0 = part({ id: "r", batchId: "p", positionInBatch: 6, savedAt: 10 });
  check("9 ties", ids(c.rankCandidates(r0, [far, other, twin, near, none])), ["near", "far", "a-twin", "another"]);
  check("9 ties, other input order", ids(c.rankCandidates(r0, [none, twin, near, other, far])), ["near", "far", "a-twin", "another"]);
  const many = Array.from({ length: 8 }, (_, i) => part({ id: `m${i}`, batchId: "z", savedAt: 10, continuity: { endsCutOff: true } }));
  check("at most five", c.rankCandidates(r0, many).candidates.length, 5);
}
{
  // weights and filters
  const dated = part({ id: "dated", batchId: "o", continuity: { pageDate: "12 mars 1962" } });
  const cut = part({ id: "cut", batchId: "p", positionInBatch: 0, continuity: { endMarker: "T.S.V.P." } });
  const taken = part({ id: "taken", batchId: "p", positionInBatch: 0, hasNextPart: true, continuity: { endsCutOff: true } });
  const notLast = part({ id: "notlast", lastOnPage: false, batchId: "p", positionInBatch: 0, continuity: { endsCutOff: true } });
  const letter = part({ id: "letter", template: "letter", batchId: "p", positionInBatch: 0, continuity: { endsCutOff: true } });
  const r = c.rankCandidates(part({ id: "r", batchId: "p", positionInBatch: 1, continuity: { pageDate: "12 MARS 1962", startsMidway: true } }), [cut, dated, taken, notLast, letter]);
  check("date outranks cut-off + next-in-pick", ids(r), ["dated", "cut"]);
  check("adjacent cut-off is clear", r.clear?.part.id, "cut");
}

// Length caps (change 2)
{
  const started = Date.now();
  c.plain("a" + " ".repeat(200000) + "b");
  c.plain("(".repeat(200000));
  c.plain("'".repeat(200000));
  c.readPageNumber("1".repeat(200000));
  c.readPageNumber("2", "3".repeat(200000));
  const long = part({ id: "long", title: "x " + "(".repeat(100000), continuity: { pageNumber: 2 } });
  c.looksLikeTheRest(long, [part({ title: "y " + " ".repeat(100000) + "z" })]);
  c.rankCandidates(long, [part({ title: "x " + "(".repeat(100000), continuity: { endsCutOff: true } })]);
  check("very long input is fast", Date.now() - started < 200, true);
}
check("plain looks at the first 400 characters", c.plain("a".repeat(500)).length, 400);
check("a page number over 40 characters is not read", c.readPageNumber("page 2 " + "x".repeat(40)), null);
check("a total over 40 characters is not read", c.readPageNumber("2", "9".repeat(41)), null);

// What the model reports (change 2)
check("markerWords: as listed, the template's included, no repeats", [
  c.markerWords(recipe).includes("T.S.V.P."), c.markerWords(recipe).includes("à suivre"),
  c.markerWords(recipe).includes("voir page"), c.markerWords().includes("voir page"),
  new Set(c.markerWords(recipe)).size === c.markerWords(recipe).length,
], [true, true, true, false, true]);
const flags = { document: {}, startsMidway: false, endsCutOff: false };
check("answer: a complete page", c.continuityFromAnswer({}, flags), c.NO_CONTINUITY);
check("answer: page left out", c.continuityFromAnswer(undefined, flags), c.NO_CONTINUITY);
check("answer: everything reported",
  c.continuityFromAnswer({ number: "p. 2", of: "3", date: " le 12 mars 1962 " }, { startsMidway: true, endsCutOff: true, startMarker: " (suite) ", endMarker: "T.S.V.P." }),
  { startsMidway: true, endsCutOff: true, startMarker: "(suite)", endMarker: "T.S.V.P.", pageNumber: 2, pageOf: 3, pageDate: "le 12 mars 1962", standalone: false });
check("answer: 2/3 in number", c.continuityFromAnswer({ number: "2/3" }, flags)?.pageOf, 3);
check("answer: a number that is not one", c.continuityFromAnswer({ number: "none" }, flags)?.pageNumber, null);
check("answer: over-long marker dropped", c.continuityFromAnswer({}, { ...flags, startMarker: "x".repeat(201) })?.startMarker, "");
check("answer: over-long page number dropped", c.continuityFromAnswer({ number: "2".repeat(41) }, flags)?.pageNumber, null);
check("answer: date cut at 100", c.continuityFromAnswer({ date: "d".repeat(150) }, flags)?.pageDate.length, 100);
for (const [name, page, said] of [
  ["flags missing", {}, { document: {} }],
  ["flag not a boolean", {}, { startsMidway: "yes", endsCutOff: false }],
  ["marker not text", {}, { ...flags, startMarker: 3 }],
  ["page not an object", "2", flags],
  ["page a list", [], flags],
  ["page number not text", { number: 2 }, flags],
  ["flags not an object", {}, null],
]) check(`answer refused: ${name}`, c.continuityFromAnswer(page, said), null);

// What is kept in source, and read back (change 2)
check("source: a complete page keeps the two flags only", c.toSourceKeys(c.NO_CONTINUITY), { starts_midway: false, ends_cut_off: false });
{
  const full = { startsMidway: true, endsCutOff: false, startMarker: "(suite)", endMarker: "", pageNumber: 2, pageOf: 3, pageDate: "12 mars", standalone: true };
  check("source: only what there is to say", c.toSourceKeys(full),
    { starts_midway: true, ends_cut_off: false, start_marker: "(suite)", page_number: 2, page_of: 3, page_date: "12 mars", standalone: true });
  check("source: round trip", c.fromSourceEntry({ page_id: "p", position: 1, ...c.toSourceKeys(full) }), full);
  check("source: round trip, complete page", c.fromSourceEntry({ page_id: "p", position: 1, ...c.toSourceKeys(c.NO_CONTINUITY) }), c.NO_CONTINUITY);
}
check("source: an entry from before continuity was kept", c.fromSourceEntry({ page_id: "p", position: 1 }), null);
check("source: not an entry", c.fromSourceEntry("x"), null);
check("source: keys of the wrong type are ignored",
  c.fromSourceEntry({ starts_midway: false, ends_cut_off: true, start_marker: 4, page_number: "2", page_of: 0, page_date: "d".repeat(101), standalone: "yes" }),
  { ...c.NO_CONTINUITY, endsCutOff: true });

// "Keep separate" on a page read before continuity was kept (change 3)
check("standalone: said on an entry with no other keys", c.saidStandalone({ page_id: "p", position: 1, standalone: true }), true);
check("standalone: not said", c.saidStandalone({ page_id: "p", position: 1 }), false);
check("standalone: only true counts", c.saidStandalone({ standalone: "yes" }), false);
check("standalone: not an entry", c.saidStandalone(null), false);

// The questions for a whole library (change 4)
{
  const part = (id, more = {}) => ({
    id, template: "recipe", pageId: `page-${id}`, title: "", firstOnPage: true, lastOnPage: true,
    batchId: "pick", positionInBatch: 1, savedAt: 1000, document: id, hasEarlierPart: false, hasNextPart: false,
    continuity: c.NO_CONTINUITY, ...more,
  });
  const cutOff = { ...c.NO_CONTINUITY, endsCutOff: true, endMarker: "T.S.V.P." };
  const midway = { ...c.NO_CONTINUITY, startsMidway: true, startMarker: "(suite)" };
  const front = part("front", { title: "Tarte au sucre", positionInBatch: 1, continuity: cutOff });
  const back = part("back", { positionInBatch: 2, continuity: midway });
  const other = part("other", { title: "Biscuits", positionInBatch: 3 });

  const asked = c.questionsFor([front, back, other]);
  check("questions: only the part that carries on is asked about", [...asked.keys()], ["back"]);
  check("questions: the page before, cut off, is the clear match", asked.get("back")?.clear?.part.id, "front");

  check("questions: kept separate is not asked again",
    c.questionsFor([front, part("back", { positionInBatch: 2, continuity: { ...midway, standalone: true } })]).size, 0);
  check("questions: nothing it could follow, nothing asked", c.questionsFor([back, other]).size, 0);
  check("questions: already joined after another part, not asked",
    c.questionsFor([front, part("back", { positionInBatch: 2, continuity: midway, hasEarlierPart: true, document: "front" })]).size, 0);

  const far = part("far", { title: "Tarte au sucre", batchId: "older", continuity: cutOff });
  const several = c.questionsFor([front, far, part("back", { batchId: "third", continuity: midway })]).get("back");
  check("questions: two it could follow, no clear match", several?.clear ?? null, null);
  check("questions: both are offered", several?.candidates.map((candidate) => candidate.part.id).sort(), ["far", "front"]);

  // What is known about a part: the entry if the read recorded it, else the saved text.
  const fromText = () => ({ ...c.NO_CONTINUITY, startsMidway: true, startMarker: "(SUITE)" });
  check("known: the entry wins when continuity was recorded",
    c.continuityOf({ page_id: "p", position: 1, starts_midway: false, ends_cut_off: false }, fromText), c.NO_CONTINUITY);
  check("known: an older page is read from its text",
    c.continuityOf({ page_id: "p", position: 1 }, fromText), fromText());
  check("known: keep separate on an older page",
    c.continuityOf({ page_id: "p", position: 1, standalone: true }, fromText), { ...fromText(), standalone: true });
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
