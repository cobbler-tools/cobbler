// Made-up-data test for lib/joined.ts. No test framework and no dependency:
//   pnpm test            (from the repo root or from apps/heirloom)
//   node lib/joined.test.mjs
// Needs Node 22.15 or later (see lib/continuity.test.mjs for why).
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
const j = await import(new URL("./joined.ts", import.meta.url).href);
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

// A template's fields, as the recipe has them, plus a plain list.
const BLOCKS = [
  { kind: "ingredients", heading: "Ingredients", addLabel: "New ingredient list", itemLabel: "Ingredient", role: "aside" },
  { kind: "method", heading: "Method", addLabel: "New method", itemLabel: "Step", multiline: true, ordered: true, role: "main" },
];
const specs = [
  { key: "title", label: "Title", kind: "text", heading: true },
  { key: "servings", label: "Servings", kind: "text", optional: true },
  { key: "sections", label: "Sections", kind: "sections", sectionLabel: "Section", blocks: BLOCKS },
  { key: "notes", label: "Notes", kind: "longText", optional: true },
];
const markers = c.allMarkers();

// Builders. Ids are the text itself, so a check can name a line.
const line = (text, origin = "written") => ({ id: text, text, origin });
const block = (id, kind, texts) => ({
  id,
  kind,
  heading: { text: kind === "method" ? "Method" : "Ingredients", origin: "added" },
  lines: texts.map((text) => (typeof text === "string" ? line(text) : text)),
});
const section = (id, label, blocks, extra = {}) => ({
  id,
  label: { text: label, origin: label ? "written" : "added" },
  ...extra,
  blocks,
});
const part = (id, title, sections, more = {}) => ({
  id,
  source: { pageId: `page-${id}`, position: 1 },
  language: "fr",
  values: { title, servings: "", sections, notes: "", ...more.values },
  unwritten: more.unwritten ?? ["servings", "notes"],
  blended: [],
  headings: {},
});

const texts = (document) =>
  document.values.sections.map((one) => [one.label.text, ...one.blocks.map((b) => `${b.kind}: ${b.lines.map((l) => l.text).join(" | ")}`)]);
const clone = (value) => JSON.parse(JSON.stringify(value));
// An edit: the shown document with its sections changed by `change`.
const edit = (joined, change) => {
  const sections = clone(joined.document.values.sections);
  return { ...joined.document, values: { ...joined.document.values, sections: change(sections) ?? sections } };
};
const sameObjects = (a, b) => a.every((one, at) => one === b[at]);

// Two pages of one recipe: the second carries on in the method.
const front = () =>
  part("a", "Tarte au sucre (voir au verso)", [
    section("a-s1", "", [
      block("a-ing", "ingredients", ["2 tasses de cassonade", "1 tasse de crème"]),
      block("a-met", "method", ["Mélanger.", "Verser dans la croûte.", "T.S.V.P."]),
    ]),
  ]);
const back = () =>
  part("b", "(suite)", [
    section("b-s1", "", [block("b-met", "method", ["(suite)", "Cuire 30 minutes.", "Laisser refroidir."])], { suggestion: "Cuisson" }),
    section("b-s2", "Glaçage.", [block("b-ing", "ingredients", ["Sucre à glacer"])]),
  ]);

{
  const parts = [front(), back()];
  const joined = j.composeParts(specs, parts, markers);

  check("compose: the first title, without its marker", joined.document.values.title, "Tarte au sucre");
  check("compose: one continuous text, no second heading, markers not shown", texts(joined.document), [
    ["", "ingredients: 2 tasses de cassonade | 1 tasse de crème", "method: Mélanger. | Verser dans la croûte. | Cuire 30 minutes. | Laisser refroidir."],
    ["Glaçage.", "ingredients: Sucre à glacer"],
  ]);
  check("compose: the later part's suggestion is not offered", joined.document.values.sections[0].suggestion, undefined);
  check("compose: the document is named after the first part", joined.document.id, "a");

  // No edit.
  check("split: nothing edited, every part is the same object",
    sameObjects(j.splitParts(specs, parts, joined, joined.document).parts, parts), true);
  const rebuilt = j.splitParts(specs, parts, joined, edit(joined, () => {}));
  check("split: rebuilt from what is shown, every part is the same object", sameObjects(rebuilt.parts, parts), true);
  check("split: nothing moved", rebuilt.moved, []);

  // An edit to one line changes only its part.
  const fixed = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[0].blocks[1].lines[2].text = "Cuire 35 minutes."; }));
  check("edit: a page-2 line, page 1 untouched", fixed.parts[0] === parts[0], true);
  check("edit: saved in page 2, under its own block, markers in place",
    fixed.parts[1].values.sections[0].blocks[0].lines.map((l) => l.text), ["(suite)", "Cuire 35 minutes.", "Laisser refroidir."]);
  check("edit: the unoffered suggestion is kept", fixed.parts[1].values.sections[0].suggestion, "Cuisson");
  check("edit: its block keeps its own id", fixed.parts[1].values.sections[0].blocks[0].id, "b-met");

  const early = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[0].blocks[1].lines[0].text = "Bien mélanger."; }));
  check("edit: a page-1 line, page 2 untouched", early.parts[1] === parts[1], true);
  check("edit: the end marker is still the last line of page 1",
    early.parts[0].values.sections[0].blocks[1].lines.map((l) => l.text), ["Bien mélanger.", "Verser dans la croûte.", "T.S.V.P."]);

  // A line added at the seam.
  const addAt = (index) =>
    j.splitParts(specs, parts, joined, edit(joined, (s) => { s[0].blocks[1].lines.splice(index, 0, line("Nouvelle ligne", "added")); }));
  const beforeSeam = addAt(2);
  check("seam: a line added after the last shown line of page 1 is saved there, the marker still last",
    beforeSeam.parts[0].values.sections[0].blocks[1].lines.map((l) => l.text),
    ["Mélanger.", "Verser dans la croûte.", "Nouvelle ligne", "T.S.V.P."]);
  check("seam: page 2 untouched by it", beforeSeam.parts[1] === parts[1], true);
  const afterSeam = addAt(3);
  check("seam: a line added after the first line of page 2 is saved there",
    afterSeam.parts[1].values.sections[0].blocks[0].lines.map((l) => l.text),
    ["(suite)", "Cuire 30 minutes.", "Nouvelle ligne", "Laisser refroidir."]);
  check("seam: page 1 untouched by it", afterSeam.parts[0] === parts[0], true);

  // One line moved across the seam: every other line keeps its row.
  const up = j.splitParts(specs, parts, joined, edit(joined, (s) => {
    const lines = s[0].blocks[1].lines; // Mélanger, Verser, Cuire, Laisser
    lines.splice(0, 0, ...lines.splice(2, 1)); // Cuire goes to the top
  }));
  check("move up: the line is now in page 1",
    up.parts[0].values.sections[0].blocks[1].lines.map((l) => l.text), ["Cuire 30 minutes.", "Mélanger.", "Verser dans la croûte.", "T.S.V.P."]);
  check("move up: every other page-2 line stays",
    up.parts[1].values.sections[0].blocks[0].lines.map((l) => l.text), ["(suite)", "Laisser refroidir."]);
  check("move up: page 2 gave to page 1", up.moved, [{ from: 1, to: 0 }]);

  const down = j.splitParts(specs, parts, joined, edit(joined, (s) => {
    const lines = s[0].blocks[1].lines;
    lines.push(...lines.splice(0, 1)); // Mélanger goes to the bottom
  }));
  check("move down: the line is now in page 2",
    down.parts[1].values.sections[0].blocks[0].lines.map((l) => l.text), ["(suite)", "Cuire 30 minutes.", "Laisser refroidir.", "Mélanger."]);
  check("move down: every other page-1 line stays",
    down.parts[0].values.sections[0].blocks[1].lines.map((l) => l.text), ["Verser dans la croûte.", "T.S.V.P."]);
  check("move down: page 1 gave to page 2", down.moved, [{ from: 0, to: 1 }]);

  // Reordering within one page moves nothing across.
  const within = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[0].blocks[1].lines.push(...s[0].blocks[1].lines.splice(2, 1)); }));
  check("reorder inside page 2: page 1 untouched", within.parts[0] === parts[0], true);
  check("reorder inside page 2: nothing moved", within.moved, []);

  // A whole section moved across.
  const sectionUp = j.splitParts(specs, parts, joined, edit(joined, (s) => { s.unshift(s.pop()); }));
  check("section moved to the top: it is now in page 1",
    sectionUp.parts[0].values.sections.map((one) => one.label.text), ["Glaçage.", ""]);
  check("section moved to the top: page 2 keeps the rest",
    texts(sectionUp.parts[1]), [["", "method: (suite) | Cuire 30 minutes. | Laisser refroidir."]]);

  // Hidden markers survive whatever is removed around them.
  const markerIn = (document, text) =>
    document.values.sections.some((one) => one.blocks.some((b) => b.kind === "method" && b.lines.some((l) => l.text === text)));
  const emptied = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[0].blocks[1].lines = []; }));
  check("markers: every shown line of the block removed, both markers stay",
    [markerIn(emptied.parts[0], "T.S.V.P."), markerIn(emptied.parts[1], "(suite)")], [true, true]);
  check("markers: the end marker is alone in its block", emptied.parts[0].values.sections[0].blocks[1].lines.map((l) => l.text), ["T.S.V.P."]);
  const noBlock = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[0].blocks.pop(); }));
  check("markers: the block removed, both markers stay",
    [markerIn(noBlock.parts[0], "T.S.V.P."), markerIn(noBlock.parts[1], "(suite)")], [true, true]);
  check("markers: the end marker is the last line of page 1",
    noBlock.parts[0].values.sections.at(-1).blocks.at(-1).lines.at(-1).text, "T.S.V.P.");
  const noSection = j.splitParts(specs, parts, joined, edit(joined, (s) => { s.shift(); }));
  check("markers: the section removed, both markers stay",
    [markerIn(noSection.parts[0], "T.S.V.P."), markerIn(noSection.parts[1], "(suite)")], [true, true]);
  check("markers: the start marker is the first line of page 2",
    noSection.parts[1].values.sections[0].blocks[0].lines[0].text, "(suite)");
  const nothing = j.splitParts(specs, parts, joined, edit(joined, (s) => { s.length = 0; }));
  check("markers: everything removed, both markers stay",
    [texts(nothing.parts[0]), texts(nothing.parts[1])], [[["", "method: T.S.V.P."]], [["", "method: (suite)"]]]);

  // A marker that needed a block of its own keeps the same ids from one edit to the next.
  const shownAfter = edit(joined, (s) => { s.push(section("extra", "Service.", [])); s.unshift(s.pop()); s.push(s.shift()); });
  const grown = j.splitParts(specs, parts, joined, shownAfter);
  const regrown = j.splitParts(specs, grown.parts, { document: shownAfter, plan: grown.plan }, clone(shownAfter));
  check("markers: a second split with no change returns the same parts", sameObjects(regrown.parts, grown.parts), true);
  const addedAfter = edit(joined, (s) => { s[0].blocks.push(block("late", "ingredients", [line("Noix", "added")])); [s[0].blocks[1], s[0].blocks[2]] = [s[0].blocks[2], s[0].blocks[1]]; });
  const shifted = j.splitParts(specs, parts, joined, addedAfter);
  const reshifted = j.splitParts(specs, shifted.parts, { document: addedAfter, plan: shifted.plan }, clone(addedAfter));
  check("markers: displaced from its block, a second split returns the same parts", sameObjects(reshifted.parts, shifted.parts), true);

  // What is stored composes again to what was shown.
  const again = j.composeParts(specs, beforeSeam.parts, markers);
  check("compose again after an edit: the same text", texts(again.document),
    [
      ["", "ingredients: 2 tasses de cassonade | 1 tasse de crème", "method: Mélanger. | Verser dans la croûte. | Nouvelle ligne | Cuire 30 minutes. | Laisser refroidir."],
      ["Glaçage.", "ingredients: Sucre à glacer"],
    ]);
  const againUp = j.composeParts(specs, up.parts, markers);
  check("compose again after a move: the same text", texts(againUp.document)[0][2],
    "method: Cuire 30 minutes. | Mélanger. | Verser dans la croûte. | Laisser refroidir.");

  // Edits in a row follow the plan from the edit before.
  const second = j.splitParts(specs, up.parts, { document: edit(joined, (s) => {
    const lines = s[0].blocks[1].lines;
    lines.splice(0, 0, ...lines.splice(2, 1));
  }), plan: up.plan }, (() => {
    const document = edit(joined, (s) => {
      const lines = s[0].blocks[1].lines;
      lines.splice(0, 0, ...lines.splice(2, 1));
      lines[0].text = "Cuire 40 minutes.";
    });
    return document;
  })());
  check("a second edit: the moved line is edited in page 1",
    second.parts[0].values.sections[0].blocks[1].lines[0].text, "Cuire 40 minutes.");
  check("a second edit: page 2 is not touched again", second.parts[1] === up.parts[1], true);

  // The first title keeps its marker.
  const retitled = j.splitParts(specs, parts, joined, { ...joined.document, values: { ...joined.document.values, title: "Tarte au sucre de Mamie" } });
  check("title: the marker is put back after what was typed", retitled.parts[0].values.title, "Tarte au sucre de Mamie (voir au verso)");
  check("title: the later part's title is untouched", retitled.parts[1] === parts[1], true);
}

// Three parts, and a later title that names something else.
{
  const parts = [
    part("a", "Tarte au sucre", [section("a-s1", "", [block("a-met", "method", ["Un."])])]),
    part("b", "Tarte au sucre (suite)", [section("b-s1", "", [block("b-met", "method", ["Deux."])])]),
    part("c", "Sauce au caramel", [section("c-s1", "", [block("c-met", "method", ["Trois."])])]),
  ];
  const joined = j.composeParts(specs, parts, markers);
  check("three parts: the same title again is not shown; another title is a heading of its own", texts(joined.document), [
    ["", "method: Un. | Deux."],
    ["Sauce au caramel"],
    ["", "method: Trois."],
  ]);
  check("three parts: rebuilt from what is shown, every part is the same object",
    sameObjects(j.splitParts(specs, parts, joined, edit(joined, () => {})).parts, parts), true);

  const renamed = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[1].label.text = "Sauce caramel"; }));
  check("later title: an edit to the heading is saved as that part's title", renamed.parts[2].values.title, "Sauce caramel");
  check("later title: its sections are as they were", renamed.parts[2].values.sections, parts[2].values.sections);
  check("later title: the other parts are untouched", [renamed.parts[0] === parts[0], renamed.parts[1] === parts[1]], [true, true]);

  const removed = j.splitParts(specs, parts, joined, edit(joined, (s) => { s.splice(1, 1); }));
  check("later title: the heading removed, the title is cleared", removed.parts[2].values.title, "");

  const third = j.splitParts(specs, parts, joined, edit(joined, (s) => { s[2].blocks[0].lines[0].text = "Trois!"; }));
  check("three parts: an edit to page 3 changes only page 3",
    [third.parts[0] === parts[0], third.parts[1] === parts[1], third.parts[2].values.sections[0].blocks[0].lines[0].text], [true, true, "Trois!"]);
  check("three parts: page 3 keeps its title", third.parts[2].values.title, "Sauce au caramel");
}

// No seam: the later part has its own labelled section.
{
  const parts = [
    part("a", "Pain", [section("a-s1", "Pâte.", [block("a-met", "method", ["Pétrir."])])]),
    part("b", "", [section("b-s1", "Cuisson.", [block("b-met", "method", ["Cuire."])])], { unwritten: ["title", "servings", "notes"] }),
  ];
  const joined = j.composeParts(specs, parts, markers);
  check("no seam: the sections follow one another", texts(joined.document), [["Pâte.", "method: Pétrir."], ["Cuisson.", "method: Cuire."]]);
  check("no seam: untouched sections are the stored ones", joined.document.values.sections[1] === parts[1].values.sections[0], true);
  check("no seam: rebuilt, every part is the same object",
    sameObjects(j.splitParts(specs, parts, joined, edit(joined, () => {})).parts, parts), true);

  const added = j.splitParts(specs, parts, joined, edit(joined, (s) => { s.push(section("new", "Service.", [])); }));
  check("a new section at the end is saved in the last part", added.parts[1].values.sections.map((one) => one.id), ["b-s1", "new"]);
  check("a new section at the end: the first part is untouched", added.parts[0] === parts[0], true);
}

// Long text and one-line fields.
{
  const parts = [
    part("a", "Pain", [], { values: { notes: "De Mamie.", servings: "" }, unwritten: ["servings"] }),
    part("b", "", [], { values: { notes: "Four chaud.", servings: "8 portions" }, unwritten: ["title"] }),
  ];
  const joined = j.composeParts(specs, parts, markers);
  check("long text: one after another, a line break between", joined.document.values.notes, "De Mamie.\nFour chaud.");
  check("one-line field: the first part that has one", joined.document.values.servings, "8 portions");

  const withNotes = (notes, from = joined) =>
    j.splitParts(specs, parts, from, { ...from.document, values: { ...from.document.values, notes } });
  const inFirst = withNotes("De Mamie Rose.\nFour chaud.");
  check("long text: an edit in the first part's text", [inFirst.parts[0].values.notes, inFirst.parts[1] === parts[1]], ["De Mamie Rose.", true]);
  const inSecond = withNotes("De Mamie.\nFour très chaud.");
  check("long text: an edit in the second part's text", [inSecond.parts[0] === parts[0], inSecond.parts[1].values.notes], [true, "Four très chaud."]);
  const atEnd = withNotes("De Mamie.\nFour chaud.\nBon appétit.");
  check("long text: added at the end goes to the last part", atEnd.parts[1].values.notes, "Four chaud.\nBon appétit.");
  const between = withNotes("De Mamie.\n1972.\nFour chaud.");
  check("long text: a line added at the boundary goes to the earlier part",
    [between.parts[0].values.notes, between.parts[1] === parts[1]], ["De Mamie.\n1972.", true]);
  const across = withNotes("De Mamie, four chaud.");
  check("long text: an edit across the boundary puts it all in the earlier part",
    [across.parts[0].values.notes, across.parts[1].values.notes], ["De Mamie, four chaud.", ""]);
  check("long text: the later part gave to the earlier", across.moved, [{ from: 1, to: 0 }]);
  const then = j.splitParts(specs, across.parts, { document: { ...joined.document, values: { ...joined.document.values, notes: "De Mamie, four chaud." } }, plan: across.plan },
    { ...joined.document, values: { ...joined.document.values, notes: "De Mamie, four chaud. Voilà." } });
  check("long text: the next edit follows", [then.parts[0].values.notes, then.parts[1] === across.parts[1]], ["De Mamie, four chaud. Voilà.", true]);

  const served = j.splitParts(specs, parts, joined, { ...joined.document, values: { ...joined.document.values, servings: "10 portions" } });
  check("one-line field: an edit goes to the part it is shown from", [served.parts[0] === parts[0], served.parts[1].values.servings], [true, "10 portions"]);
}

// Two parts on one page, and parts that cannot be told apart.
{
  const one = part("a", "Pain", [section("a-s1", "", [block("a-met", "method", ["Un."])])]);
  const two = { ...part("b", "", [section("b-s1", "", [block("b-met", "method", ["Deux."])])]), source: { pageId: "page-c", position: 1 } };
  const three = { ...part("c", "", [section("c-s1", "", [block("c-met", "method", ["Trois."])])]), source: { pageId: "page-a", position: 2 } };
  const parts = [one, two, three];
  const joined = j.composeParts(specs, parts, markers);
  check("two parts on one page: composed in part order", texts(joined.document), [["", "method: Un. | Deux. | Trois."]]);
  check("two parts on one page: rebuilt, every part is the same object",
    sameObjects(j.splitParts(specs, parts, joined, edit(joined, () => {})).parts, parts), true);

  check("the same id in two parts: not composed", j.composeParts(specs, [one, { ...one, id: "z" }], markers), null);
  check("no parts: not composed", j.composeParts(specs, [], markers), null);
}

// Only one page's parts, for printing that page alone.
{
  const one = part("a", "Tarte au sucre (voir au verso)", [
    section("a-s1", "", [block("a-ing", "ingredients", ["2 tasses de cassonade"]), block("a-met", "method", ["Mélanger.", "T.S.V.P."])]),
  ]);
  const two = part("b", "Tarte au sucre (suite)", [
    section("b-s1", "", [block("b-met", "method", ["(suite)", "Cuire 40 minutes."])]),
    section("b-s2", "Glaçage", [block("b-ing", "ingredients", ["1 tasse de sucre"])]),
  ], { values: { notes: "Four chaud." }, unwritten: ["servings"] });
  const parts = [one, two];
  const before = clone(parts);

  const first = j.composeOnly(specs, parts, markers, (at) => at === 0);
  check("one page only: the first page's text, its closing marker left out", texts(first),
    [["", "ingredients: 2 tasses de cassonade", "method: Mélanger."]]);
  check("one page only: the first page has no notes of its own", first.values.notes, "");

  const second = j.composeOnly(specs, parts, markers, (at) => at === 1);
  check("one page only: the later page under the document's title", second.values.title, "Tarte au sucre");
  check("one page only: the later page's text, its opening marker left out", texts(second),
    [["", "method: Cuire 40 minutes."], ["Glaçage", "ingredients: 1 tasse de sucre"]]);
  check("one page only: the later page's notes alone", second.values.notes, "Four chaud.");

  const both = j.composeOnly(specs, parts, markers, () => true);
  check("one page only: every part kept is the whole document", both, j.composeParts(specs, parts, markers).document);
  check("one page only: the parts are left as they were", parts, before);

  const other = part("c", "Glaçage au beurre", [section("c-s1", "", [block("c-met", "method", ["Battre."])])]);
  const named = j.composeOnly(specs, [one, other], markers, (at) => at === 1);
  check("one page only: a later page's own title stays its heading", [named.values.title, texts(named)],
    ["Tarte au sucre", [["Glaçage au beurre"], ["", "method: Battre."]]]);
  const without = j.composeOnly(specs, [one, other], markers, (at) => at === 0);
  check("one page only: a page left out brings no heading", texts(without),
    [["", "ingredients: 2 tasses de cassonade", "method: Mélanger."]]);
}

console.log(`${passed} passed, ${failed} failed`);
process.exit(failed === 0 ? 0 : 1);
