// Public-command tests for the `section` component (inline paragraph/list blocks, closed text runs, refs to note/code/diagram/modal/table) and for the referenced `table` component's composition.
// Run: node --test packages/generator/test/section-component.test.mjs
// Published example checks run separately in examples/test/section-results.test.mjs. Scratch lives in the OS temp directory.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HIGHLIGHT_DIR, MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "section-component-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

let n = 0;
/** files: path (relative to artifacts/json) -> object | string. Writes page.json with `components` (and `page` extras). */
function doc(files, components, page = {}) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(root, "out"));
  const all = { ...files, "page.json": { title: "Sections page", components, ...page } };
  for (const [name, v] of Object.entries(all)) {
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), typeof v === "string" ? v : JSON.stringify(v));
  }
  return { root, json, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
function clean(env = {}) {
  const e = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete e[k];
  return { ...e, ...env };
}
const run = (d, env) => spawnSync(process.execPath, [script, d.manifest, d.out], { encoding: "utf8", env: clean(env) });
function ok(files, components, page) {
  const d = doc(files, components, page);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "");
  return { ...d, html: readFileSync(d.out, "utf8") };
}
const PRIOR = Buffer.from("PRIOR\u00e9\r\n\x00");
function rejected(files, components, page) {
  const d = doc(files, components, page);
  writeFileSync(d.out, PRIOR);
  const r = run(d);
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, "");
  assert.ok(readFileSync(d.out).equals(PRIOR), "previous output preserved");
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
  return r.stderr;
}
const sec = (o = {}) => ({ type: "section", title: "Intro", level: 2, content: [{ type: "paragraph", text: "Hello." }], ...o });
const one = (s, extra = {}) => ({ "s.json": s, ...extra });
// A table is its own component, referenced by a section: `tbl(o)` is the Table data, `withTable(t)` the files of a section that references it as tables/t.json.
const tbl = (o = {}) => ({ type: "table", caption: "C", columns: ["A", "B"], rows: [["1", "2"]], ...o });
const withTable = (t) => ({ "s.json": sec({ content: [{ ref: "tables/t.json" }] }), "tables/t.json": t });

test("pipeline document bridge preserves composition precedence and provenance", async (t) => {
  const link = [{ text: "Missing", link: "missing" }];
  const cases = [
    ["heading before table precheck", { "s.json": sec({ level: 3 }), "t.json": tbl({ caption: "`" }) }, ["s.json", "t.json"], "s.json", "/level", "the first section must be level 2 (the page title is level 1), found level 3"],
    ["earlier width before later backtick", { "a.json": tbl({ rows: [["1"]] }), "b.json": tbl({ caption: "`" }) }, ["a.json", "b.json"], "a.json", "/rows/0", "table row 0 has 1 column of cells (spans counted) but there are 2 columns"],
    ["section link before table link", { "t.json": tbl({ rows: [[link, "2"]] }), "s.json": sec({ content: [{ type: "paragraph", text: link }] }) }, ["t.json", "s.json"], "s.json", "/content/0/text/0/link", 'link target "missing" is not a section anchor of this document (anchors come from the section titles by the slug rule, written without \'#\')'],
    ["repeated reference pointer", { "s.json": sec({ content: [{ ref: "t.json" }, { ref: "t.json" }] }), "t.json": tbl({ rows: [["1"]] }) }, ["s.json"], "t.json", "/rows/0", "table row 0 has 1 column of cells (spans counted) but there are 2 columns"],
  ];
  for (const [name, files, components, file, pointer, message] of cases) await t.test(name, () => {
    const d = doc(files, components);
    writeFileSync(d.out, PRIOR);
    const result = run(d);
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.equal(result.stderr, `error [composition] ${join(d.json, file)} ${pointer}: ${message}\n`);
    assert.ok(readFileSync(d.out).equals(PRIOR));
    assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
  });
});

// ---------- Schema: accept ----------
test("schema: a section with every block type, runs and refs is accepted and renders", () => {
  const { html } = ok({
    "s.json": sec({ content: [
      { type: "paragraph", text: [{ text: "Use " }, { code: "data-theme" }, { text: " or see " }, { link: "intro", text: "this section" }, { text: "." }] },
      { type: "list", ordered: false, items: ["a", [{ code: "b" }]] },
      { type: "list", ordered: true, items: ["one", "two"] },
      { ref: "tables/f.json" },
      { ref: "notes/n.json" },
    ] }),
    "tables/f.json": { type: "table", caption: "Finishes", columns: ["Name", "Use"], rows: [["Tinted", [{ code: "default" }]]] },
    "notes/n.json": { type: "note", label: "Note", body: "Careful." },
  }, ["s.json"]);
  assert.match(html, /<aside class="note wlg-note"/);
  assert.match(html, /<caption id="table-1-caption">Finishes<\/caption>/);
});

// ---------- Schema: reject (each case: [schema], the pointer, previous output preserved) ----------
const BAD = {
  "missing level": [{ type: "section", title: "T", content: [{ type: "paragraph", text: "x" }] }, "/level"],
  "level 1": [sec({ level: 1 }), "/level"],
  "level 5": [sec({ level: 5 }), "/level"],
  "non-integer level": [sec({ level: 2.5 }), "/level"],
  "empty title": [sec({ title: "" }), "/title"],
  "blank title": [sec({ title: "   " }), "/title"],
  "missing content": [{ type: "section", title: "T", level: 2 }, "/content"],
  "empty content": [sec({ content: [] }), "/content"],
  "unknown block type": [sec({ content: [{ type: "image", src: "x" }] }), "/content/0"],
  "inline table block (tables are referenced components now)": [sec({ content: [{ type: "table", caption: "C", columns: ["A"], rows: [["x"]] }] }), "/content/0"],
  "unknown property": [sec({ extra: 1 }), "/extra"],
  "paragraph extra property": [sec({ content: [{ type: "paragraph", text: "x", html: "<b>" }] }), "/content/0"],
  "empty paragraph text": [sec({ content: [{ type: "paragraph", text: "" }] }), "/content/0"],
  "list without ordered": [sec({ content: [{ type: "list", items: ["a"] }] }), "/content/0"],
  "empty list": [sec({ content: [{ type: "list", ordered: true, items: [] }] }), "/content/0"],
  "ref with extra property": [sec({ content: [{ ref: "a.json", type: "note" }] }), "/content/0"],
  "html run": [sec({ content: [{ type: "paragraph", text: [{ html: "<b>x</b>" }] }] }), "/content/0"],
  "run with two kinds": [sec({ content: [{ type: "paragraph", text: [{ code: "a", text: "b" }] }] }), "/content/0"],
  "link run without text": [sec({ content: [{ type: "paragraph", text: [{ link: "intro" }] }] }), "/content/0"],
  "empty runs array": [sec({ content: [{ type: "paragraph", text: [] }] }), "/content/0"],
};
for (const [name, [s, pointer]] of Object.entries(BAD)) {
  test(`schema rejects: ${name}`, () => {
    const err = rejected(one(s), ["s.json"]);
    assert.match(err, /^error \[schema\] .*s\.json/);
    assert.ok(err.includes(pointer), err);
  });
}

// Whitespace-only text is empty text: every text field of the schema needs a non-whitespace character.
const WS = {
  "paragraph text": [sec({ content: [{ type: "paragraph", text: "   " }] }), "/content/0"],
  "list item": [sec({ content: [{ type: "list", ordered: false, items: [" "] }] }), "/content/0"],
  "run text": [sec({ content: [{ type: "paragraph", text: [{ text: " " }] }] }), "/content/0"],
  "run code": [sec({ content: [{ type: "paragraph", text: [{ code: " " }] }] }), "/content/0"],
  "link run text": [sec({ content: [{ type: "paragraph", text: [{ link: "intro", text: " " }] }] }), "/content/0"],
};
for (const [name, [s, pointer]] of Object.entries(WS)) {
  test(`schema rejects whitespace-only ${name}`, () => {
    const err = rejected(one(s), ["s.json"]);
    assert.match(err, /^error \[schema\] .*s\.json/);
    assert.ok(err.includes(pointer), err);
  });
}
test("schema still accepts text with surrounding whitespace and inner spaces", () => {
  ok({ ...one(sec({ content: [{ type: "paragraph", text: "  a b  " }, { ref: "tables/t.json" }] })), "tables/t.json": tbl({ caption: " C ", columns: [" A "], rows: [[" x "]] }) }, ["s.json"]);
});

// ---------- Table component (schema of the referenced file: [schema] naming the table file) ----------
const BAD_TABLE = {
  "missing caption": [{ type: "table", columns: ["A"], rows: [["x"]] }, "/caption"],
  "whitespace-only caption": [tbl({ caption: "  " }), "/caption"],
  "whitespace-only column": [tbl({ columns: [" "], rows: [["1"]] }), "/columns/0"],
  "whitespace-only cell": [tbl({ rows: [["1", "\t "]] }), "/rows/0/1"],
  "missing rows": [{ type: "table", caption: "C", columns: ["A"] }, "/rows"],
  "unknown property": [tbl({ align: "end" }), "/align"],
  "footer is not a field": [tbl({ footer: ["x"] }), "/footer"],
  "rowHeaders not a boolean": [tbl({ rowHeaders: "yes" }), "/rowHeaders"],
  "html run in a cell": [tbl({ rows: [["1", [{ html: "<b>x</b>" }]]] }), "/rows/0/1"],
};
for (const [name, [t, pointer]] of Object.entries(BAD_TABLE)) {
  test(`table schema rejects: ${name}`, () => {
    const err = rejected(withTable(t), ["s.json"]);
    assert.match(err, /^error \[schema\] .*t\.json/);
    assert.ok(err.includes(pointer), err);
  });
}
test("table schema accepts rowHeaders true and false", () => {
  for (const rowHeaders of [true, false]) ok(withTable(tbl({ rowHeaders })), ["s.json"]);
});

// ---------- Composition ----------
for (const type of ["table", "comparison"]) {
  for (const field of ["caption", "columns"]) {
    test(`literal backticks: ${type} ${field} renders escaped text`, () => {
      const value = '`<script>&"\'`';
      const component = tbl({ type, ...(field === "caption" ? { caption: value } : { columns: ["A", value] }) });
      const { html } = ok({ "t.json": component }, ["t.json"]);
      const escaped = '`&lt;script&gt;&amp;&quot;&#39;`';
      const expected = field === "caption"
        ? `<caption id="table-1-caption">${escaped}</caption>`
        : `<th scope="col">${escaped}</th>`;
      assert.ok(html.includes(expected), `missing escaped ${field}`);
      assert.ok(!html.includes(value), "input must not become raw markup");
    });
  }
  for (const [field, changes] of [
    ["columns", { columns: [], rows: [[]] }],
    ["rows", { rows: [] }],
  ]) {
    test(`literal backticks: ${type} retains nonempty ${field} rejection`, () => {
      const d = doc({ "t.json": tbl({ type, ...changes }) }, ["t.json"]);
      writeFileSync(d.out, PRIOR);
      const result = run(d);
      assert.equal(result.status, 1);
      assert.equal(result.stdout, "");
      assert.equal(result.stderr, `error [composition] ${join(d.json, "t.json")} /${field}: a ${type} needs at least one ${field === "columns" ? "column" : "row"}\n`);
      assert.ok(readFileSync(d.out).equals(PRIOR), "previous output preserved");
      assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
    });
  }
}
const compErr = (err, file, pointer, message) => {
  assert.match(err, new RegExp(`^error \\[composition\\] .*${file.replace(".", "\\.")} ${pointer.replace(/\//g, "\\/")}: `), err);
  assert.ok(err.includes(message), err);
};
test("composition: a ref to a form is rejected with a clear message and pointer", () => {
  const err = rejected(one(sec({ content: [{ type: "paragraph", text: "x" }, { ref: "forms/f.json" }] }), { "forms/f.json": { type: "form", field: { label: "L" } } }), ["s.json"]);
  compErr(err, "s.json", "/content/1/ref", 'is a "form"');
  assert.ok(err.includes("only note, code, diagram, modal, table or comparison"), err);
});
test("composition: a ref to another section is rejected (sections are flat)", () => {
  const err = rejected(one(sec({ content: [{ ref: "t.json" }] }), { "t.json": sec({ title: "Inner" }) }), ["s.json"]);
  compErr(err, "s.json", "/content/0/ref", 'is a "section"');
  assert.ok(err.includes("only note, code, diagram, modal, table or comparison"), err);
});
test("composition: refs keep the existing syntax and confinement rules ([reference])", () => {
  for (const ref of ["../x.json", "/abs.json", "a\\b.json", "missing.json", "n.txt"]) {
    const err = rejected(one(sec({ content: [{ ref }] })), ["s.json"]);
    assert.match(err, /^error \[reference\] .*s\.json \/content\/0\/ref: /, err);
  }
});
test("composition: a ref that fails its own schema is [schema] naming the referenced file", () => {
  const err = rejected(one(sec({ content: [{ ref: "n.json" }] }), { "n.json": { type: "note", label: "x" } }), ["s.json"]);
  assert.match(err, /^error \[schema\] .*n\.json/);
});
test("composition: the first section must be level 2", () => {
  const err = rejected(one(sec({ level: 3 })), ["s.json"]);
  compErr(err, "s.json", "/level", "the first section must be level 2");
});
test("composition: heading levels may not skip downward (2 to 4), but may climb back", () => {
  const err = rejected({ "a.json": sec({ title: "A" }), "b.json": sec({ title: "B", level: 4 }) }, ["a.json", "b.json"]);
  compErr(err, "b.json", "/level", "heading level jumps from 2 to 4");
  ok({ "a.json": sec({ title: "A" }), "b.json": sec({ title: "B", level: 3 }), "c.json": sec({ title: "C", level: 4 }), "d.json": sec({ title: "D" }), "e.json": sec({ title: "E", level: 3 }) }, ["a.json", "b.json", "c.json", "d.json", "e.json"]);
});
// Table composition checks apply to every table leaf, wherever it is referenced; the file is the table's own and the pointer is inside it.
test("composition: tables must be rectangular, with at least one column and one row", () => {
  compErr(rejected(withTable(tbl({ rows: [["1", "2"], ["3"]] })), ["s.json"]), "t.json", "/rows/1", "has 1 column of cells (spans counted) but there are 2 columns");
  compErr(rejected(withTable(tbl({ rows: [["1", "2", "3"]] })), ["s.json"]), "t.json", "/rows/0", "has 3 columns of cells (spans counted) but there are 2 columns");
  compErr(rejected(withTable(tbl({ columns: [], rows: [[]] })), ["s.json"]), "t.json", "/columns", "at least one column");
  compErr(rejected(withTable(tbl({ rows: [] })), ["s.json"]), "t.json", "/rows", "at least one row");
});
test("composition: a top-level table is checked like a referenced one", () => {
  compErr(rejected({ "t.json": tbl({ rows: [["1", "2"], ["3"]] }) }, ["t.json"]), "t.json", "/rows/1", "has 1 column of cells (spans counted) but there are 2 columns");
});
test("preserve: backticks in paragraph text, list items and table cells stay literal text and are accepted; code runs in cells still render", () => {
  const { html } = ok({ ...one(sec({ content: [{ type: "paragraph", text: "a `b` c" }, { type: "list", ordered: false, items: ["`x`"] }, { ref: "tables/t.json" }] })), "tables/t.json": tbl({ rows: [["`1`", [{ code: "k" }]]] }) }, ["s.json"]);
  assert.ok(html.includes("a `b` c") && html.includes("<td>`1`</td>") && html.includes('<code class="doc-code">k</code>'));
});
test("composition: a link must target a section anchor of the same document (checked after anchors are assigned)", () => {
  const err = rejected(one(sec({ content: [{ type: "paragraph", text: [{ text: "a" }, { link: "nope", text: "x" }] }] })), ["s.json"]);
  compErr(err, "s.json", "/content/0/text/1/link", 'link target "nope" is not a section anchor');
  const inList = rejected(one(sec({ content: [{ type: "list", ordered: false, items: ["a", [{ link: "nope", text: "x" }]] }] })), ["s.json"]);
  compErr(inList, "s.json", "/content/0/items/1/0/link", 'link target "nope"');
  const inCell = rejected(withTable(tbl({ rows: [["1", [{ link: "nope", text: "x" }]]] })), ["s.json"]);
  compErr(inCell, "t.json", "/rows/0/1/0/link", 'link target "nope"');
  const topCell = rejected({ "t.json": tbl({ rows: [["1", [{ link: "nope", text: "x" }]]] }) }, ["t.json"]);
  compErr(topCell, "t.json", "/rows/0/1/0/link", 'link target "nope"');
  // targets another section in another file, and the anchor comes from the slug rule, not from the raw title
  const { html } = ok({ "a.json": sec({ title: "Caf\u00e9 au lait", content: [{ type: "paragraph", text: [{ link: "usage-2", text: "later" }] }] }), "b.json": sec({ title: "Usage" }), "c.json": sec({ title: "usage" }) }, ["a.json", "b.json", "c.json"]);
  assert.match(html, /<a class="doc-link" href="#usage-2">later<\/a>/);
  // a link run in a referenced table cell resolves against the document's anchors too
  const inTable = ok({ ...one(sec({ title: "Usage", content: [{ ref: "tables/t.json" }] })), "tables/t.json": tbl({ rows: [["1", [{ link: "usage", text: "back" }]]] }) }, ["s.json"]).html;
  assert.ok(inTable.includes('<td><a class="doc-link" href="#usage">back</a></td>'));
});

// ---------- Slug rule ----------
test("slug rule (ASCII folding, the rule of the former design/components.js): NFD, strip combining marks, lowercase, other runs to '-', trimmed, empty falls back to 'section', collisions get -2, -3; letters without an ASCII decomposition are kept", async () => {
  const { slugify } = await import(pathToFileURL(join(repo, "packages", "generator", "sections.mjs")).href);
  assert.equal(slugify("Hello, World!"), "hello-world");
  assert.equal(slugify("  A  --  B  "), "a-b");
  assert.equal(slugify("R\u00e9sum\u00e9"), "resume", "the decided example");
  assert.equal(slugify("Re\u0301sume\u0301"), "resume", "decomposed input gives the same anchor");
  assert.equal(slugify("Caf\u00e9 au lait"), "cafe-au-lait");
  assert.equal(slugify("\u00dcn\u00efc\u00f6d\u00e9 \u00c7a va"), "unicode-ca-va");
  assert.equal(slugify("\u0130stanbul"), "istanbul", "dotted capital I folds by NFD, strip and lowercase");
  // No ASCII decomposition: kept as-is (lowercased), never folded to nothing, so unrelated titles do not collide.
  assert.equal(slugify("\u0395\u03bb\u03bb\u03ac\u03b4\u03b1"), "\u03b5\u03bb\u03bb\u03b1\u03b4\u03b1", "Greek letters kept (the tonos is a combining mark and is stripped)");
  assert.equal(slugify("\u30c7\u30b6\u30a4\u30f3 2"), "\u30c7\u30b6\u30a4\u30f3-2", "CJK kept");
  assert.equal(slugify("\u30ac\u30a4\u30c9"), "\u30ac\u30a4\u30c9", "kana with a dakuten is recomposed, not split");
  assert.equal(slugify("\u0412\u0432\u0435\u0434\u0435\u043d\u0438\u0435"), "\u0432\u0432\u0435\u0434\u0435\u043d\u0438\u0435", "Cyrillic kept");
  assert.equal(slugify("Stra\u00dfe \u00d8rsted"), "stra\u00dfe-\u00f8rsted", "\u00df and \u00f8 have no decomposition: kept");
  assert.notEqual(slugify("\u03a0\u03b5\u03c1\u03b9\u03b3\u03c1\u03b1\u03c6\u03ae"), slugify("\u0392\u03b1\u03c3\u03b9\u03ba\u03ac"), "unrelated non-Latin titles stay distinct");
  assert.equal(slugify("!!!"), "section");
  assert.equal(slugify(""), "section");
  const titles = ["Usage", "Usage", "usage!", "Usage 2", "???", "!!!", "R\u00e9sum\u00e9", "Resume", "Re\u0301sume\u0301", "\u0395\u03bb\u03bb\u03ac\u03b4\u03b1"];
  const files = {};
  titles.forEach((t, i) => { files[`s${i}.json`] = sec({ title: t }); });
  const { html } = ok(files, titles.map((_, i) => `s${i}.json`));
  const ids = [...html.matchAll(/<h2 id="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["usage", "usage-2", "usage-3", "usage-2-2", "section", "section-2", "resume", "resume-2", "resume-3", "\u03b5\u03bb\u03bb\u03b1\u03b4\u03b1"]);
  assert.equal(new Set(ids).size, ids.length);
});
// The former design/components.js slugify (removed, docs/decisions.md) dropped letters without an ASCII decomposition; the generator keeps them.
test("slug rule keeps letters without an ASCII decomposition (the former design/components.js dropped them)", async () => {
  const { slugify } = await import(pathToFileURL(join(repo, "packages", "generator", "sections.mjs")).href);
  assert.equal(slugify("\u0395\u03bb\u03bb\u03ac\u03b4\u03b1"), "\u03b5\u03bb\u03bb\u03b1\u03b4\u03b1");
});

test("anchors never collide with ids the generator itself emits", () => {
  const { html } = ok({ "s.json": sec({ title: "Modal 1 Dialog" }), "t.json": sec({ title: "wlg-pn-title" }), "u.json": sec({ title: "Table 1 caption", content: [{ ref: "tb.json" }] }), "tb.json": tbl(), "m.json": { type: "modal", title: "M", triggerLabel: "Open", body: { ref: "f.json" } }, "f.json": { type: "form", field: { label: "L" } } }, ["s.json", "t.json", "u.json", "m.json"]);
  const ids = [...html.matchAll(/ id="([^"]*)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, ids.join(","));
});

// ---------- Rendering ----------
test("rendering: semantic markup for every block and run; plain text is escaped", () => {
  const { html } = ok({
    "s.json": sec({ title: "A <b>&</b> title", content: [
      { type: "paragraph", text: "1 < 2 & \"x\" <script>alert(1)</script>" },
      { type: "paragraph", text: [{ text: "<i>t</i> " }, { code: "a<b>" }, { link: "a-b-b-title", text: "<self>" }] },
      { type: "list", ordered: false, items: ["u<1>", [{ code: "u2" }]] },
      { type: "list", ordered: true, items: ["o1"] },
      { ref: "tables/c.json" },
    ] }),
    "tables/c.json": { type: "table", caption: "Cap <x>", columns: ["Col <1>", "Col 2"], rows: [["c<1>", [{ code: "k" }]], ["c3", "c4"]] },
    "t.json": sec({ title: "Sub", level: 3, content: [{ type: "paragraph", text: "s" }] }),
    "u.json": sec({ title: "Deep", level: 4, content: [{ type: "paragraph", text: "d" }] }),
  }, ["s.json", "t.json", "u.json"]);
  const has = (s) => assert.ok(html.includes(s), `missing: ${s}\n${html.slice(html.indexOf("<main>"))}`);
  has('<section class="doc-section" aria-labelledby="a-b-b-title"><h2 id="a-b-b-title">A &lt;b&gt;&amp;&lt;/b&gt; title</h2>');
  has('<p class="doc-p">1 &lt; 2 &amp; &quot;x&quot; &lt;script&gt;alert(1)&lt;/script&gt;</p>');
  has('<p class="doc-p">&lt;i&gt;t&lt;/i&gt; <code class="doc-code">a&lt;b&gt;</code><a class="doc-link" href="#a-b-b-title">&lt;self&gt;</a></p>');
  has('<ul class="doc-list"><li>u&lt;1&gt;</li><li><code class="doc-code">u2</code></li></ul>');
  has('<ol class="doc-list"><li>o1</li></ol>');
  has('<div class="doc-table-wrap" role="region" tabindex="0" aria-labelledby="table-1-caption"><table class="doc-table"><caption id="table-1-caption">Cap &lt;x&gt;</caption><thead><tr><th scope="col">Col &lt;1&gt;</th><th scope="col">Col 2</th></tr></thead><tbody><tr><td>c&lt;1&gt;</td><td><code class="doc-code">k</code></td></tr><tr><td>c3</td><td>c4</td></tr></tbody></table></div>');
  has('<section class="doc-section" aria-labelledby="sub"><h3 id="sub">Sub</h3>');
  has('<section class="doc-section" aria-labelledby="deep"><h4 id="deep">Deep</h4>');
  assert.ok(!/<script>alert|<b>|<i>t/.test(html.slice(html.indexOf("<main>"))), "no injected markup");
  assert.equal((html.match(/<\/section>/g) || []).length, 3);
  assert.match(html, /\.doc-table-wrap\{[^}]*overflow-x:auto/);
  assert.ok(!/@import|url\s*\(|https?:\/\//i.test(html.replace(/\/\*[^]*?\*\//g, "")), "offline");
});
const engineEnv = (() => {
  const e = { WLG_HIGHLIGHT_JS_DIR: HIGHLIGHT_DIR, WLG_MERMAID_DIR: MERMAID_DIR, WLG_MERMAID_BROWSER: MERMAID_BROWSER };
  try {
    const v = (dir, p) => JSON.parse(readFileSync(join(dir, "node_modules", p, "package.json"), "utf8")).version;
    const good = v(e.WLG_HIGHLIGHT_JS_DIR, "highlight.js") === "11.12.0" && v(e.WLG_MERMAID_DIR, "@mermaid-js/mermaid-cli") === "12.2.0" && v(e.WLG_MERMAID_DIR, "mermaid") === "12.4.1" && existsSync(e.WLG_MERMAID_BROWSER);
    return good ? e : null;
  } catch { return null; }
})();
test("rendering: tables take the COMMON placement number: table-N-caption follows document order (top-level and in sections), shared with the other leaves", () => {
  const files = {
    "s.json": sec({ title: "A", content: [{ ref: "tables/1.json" }, { ref: "m.json" }, { ref: "tables/2.json" }] }),
    "tables/1.json": tbl({ caption: "First" }), "tables/2.json": tbl({ caption: "Second" }), "tables/3.json": tbl({ caption: "Third", rowHeaders: true }),
    "m.json": { type: "modal", title: "M", triggerLabel: "Open", body: { ref: "f.json" } }, "f.json": { type: "form", field: { label: "L" } },
    "n.json": { type: "note", label: "N", body: "b" },
  };
  const { html } = ok(files, ["tables/3.json", "s.json", "n.json"]);
  // leaves in document order: Third 1, First 2, modal 3, Second 4, note 5
  assert.deepEqual([...html.matchAll(/<caption id="(table-\d+-caption)">([^<]*)</g)].map((m) => [m[1], m[2]]), [["table-1-caption", "Third"], ["table-2-caption", "First"], ["table-4-caption", "Second"]]);
  assert.deepEqual([...html.matchAll(/<dialog [^>]*id="([^"]*)"/g)].map((m) => m[1]), ["modal-3-dialog"], "the modal's number counts the tables before it");
  assert.equal((html.match(/<th scope="row">/g) || []).length, 1, "rowHeaders only on the table that sets it");
});
test("rendering: code, modal, table and note share ONE placement sequence in document order (a table is no longer counted apart)", () => {
  const files = {
    "t1.json": tbl({ caption: "T1" }), "t2.json": tbl({ caption: "T2" }), "t3.json": tbl({ caption: "T3" }),
    "c1.json": { type: "code", language: "plaintext", source: "a\n" }, "c2.json": { type: "code", language: "plaintext", source: "b\n" },
    "n.json": { type: "note", label: "N", body: "b" },
    "m.json": { type: "modal", title: "M", triggerLabel: "Open", body: { ref: "f.json" } }, "f.json": { type: "form", field: { label: "L" } },
    "s.json": sec({ content: [{ ref: "c1.json" }, { ref: "t2.json" }, { ref: "m.json" }, { ref: "t3.json" }] }),
  };
  // leaves: t1 1, n 2, c1 3, t2 4, m 5, t3 6, c2 7
  const { html } = ok(files, ["t1.json", "n.json", "s.json", "c2.json"]);
  const seq = [...html.matchAll(/id="(wlg-code-\d+|table-\d+-caption|modal-\d+-dialog)"/g)].map((m) => m[1]);
  assert.deepEqual(seq, ["table-1-caption", "wlg-code-3", "table-4-caption", "modal-5-dialog", "table-6-caption", "wlg-code-7"]);
});
test("rendering: a diagram joins the same placement sequence (diagram-N-caption, wlg-diagram-N) with code, modal and tables", { skip: engineEnv ? false : "WLG_HIGHLIGHT_JS_DIR / WLG_MERMAID_DIR / WLG_MERMAID_BROWSER do not point to the pinned engines" }, () => {
  const files = {
    "t1.json": tbl({ caption: "T1" }), "t2.json": tbl({ caption: "T2" }),
    "c.json": { type: "code", language: "plaintext", source: "a\n" },
    "d.json": { type: "diagram", title: "D", textAlternative: "Start then end.", source: "flowchart TD\n  A[Start] --> B[End]\n" },
    "m.json": { type: "modal", title: "M", triggerLabel: "Open", body: { ref: "f.json" } }, "f.json": { type: "form", field: { label: "L" } },
    "s.json": sec({ content: [{ ref: "t2.json" }, { ref: "d.json" }, { ref: "m.json" }] }),
  };
  const d = doc(files, ["t1.json", "c.json", "s.json"]);
  const r = run(d, engineEnv);
  assert.equal(r.status, 0, r.stderr);
  const html = readFileSync(d.out, "utf8");
  // leaves: t1 1, c 2, t2 3, d 4, m 5
  const seq = [...html.matchAll(/id="(wlg-code-\d+|table-\d+-caption|diagram-\d+-caption|modal-\d+-dialog)"/g)].map((m) => m[1]);
  assert.deepEqual(seq, ["table-1-caption", "wlg-code-2", "table-3-caption", "diagram-4-caption", "modal-5-dialog"]);
  assert.ok(html.includes('id="wlg-diagram-4"'));
});
test("rendering: the table CSS is emitted once, only on a page with a table (after the section CSS), and the table rules are not in the section CSS", () => {
  const withT = ok(withTable(tbl()), ["s.json"]).html;
  assert.equal(withT.split("/* ui component: table.css */").length, 2);
  assert.equal(withT.split(".doc-table-wrap{").length, 2);
  assert.ok(withT.indexOf(".doc-section{") < withT.indexOf("/* ui component: table.css */"));
  const without = ok(one(sec()), ["s.json"]).html;
  assert.ok(without.includes(".doc-section{") && !/doc-table/.test(without));
  const top = ok({ "t.json": tbl({ rows: [[[{ code: "k" }], "2"]] }) }, ["t.json"]).html;
  assert.ok(top.includes('<code class="doc-code">k</code>') && top.includes(".doc-code{") && top.includes(".doc-table-wrap{"), "a top-level table keeps the inline-run styles");
});
test("rendering: refs render in place with per-placement ids that continue across the document", () => {
  const { html } = ok({
    "n.json": { type: "note", kind: "tip", label: "Tip", body: "T" },
    "c.json": { type: "code", language: "plaintext", source: "echo 1\n" },
    "m.json": { type: "modal", title: "M1", triggerLabel: "Open", body: { ref: "f.json" } },
    "f.json": { type: "form", field: { label: "L" } },
    "s.json": sec({ content: [{ type: "paragraph", text: "before" }, { ref: "m.json" }, { ref: "n.json" }, { ref: "m.json" }, { ref: "c.json" }] }),
    "m2.json": { type: "modal", title: "M2", triggerLabel: "Open too", body: { ref: "f.json" } },
  }, ["n.json", "s.json", "m2.json"]);
  const ids = [...html.matchAll(/<dialog [^>]*id="([^"]*)"/g)].map((m) => m[1]);
  assert.deepEqual(ids, ["modal-2-dialog", "modal-4-dialog", "modal-6-dialog"], "placements in document order: note 1, section refs 2-5, modal 6");
});
test("rendering: a section's code ref is rendered exactly like a top-level one (same block, own placement)", () => {
  const code = { type: "code", language: "plaintext", source: "a < b\n" };
  const top = ok({ "c.json": code }, ["c.json"]).html;
  const inSec = ok({ "c.json": code, "s.json": sec() }, ["s.json"]).html;
  const inner = (h) => h.match(/<div class="wlg-code">[^]*?<\/script><\/div>/)[0];
  assert.equal(inner(top), inner(ok({ "c.json": code, "s.json": sec({ content: [{ ref: "c.json" }] }) }, ["s.json"]).html));
  assert.ok(!inSec.includes('class="wlg-code"'));
});

// ---------- No sections: output unchanged ----------
test("without a section the page carries no section markup or CSS, and the same page is deterministic", () => {
  const files = { "n.json": { type: "note", label: "Note", body: "Hello" }, "c.json": { type: "code", language: "plaintext", source: "x\n" } };
  const a = ok(files, ["n.json", "c.json"]).html;
  assert.ok(!/doc-section|doc-table|doc-p\b|doc-link|doc-code|wlg-pn/.test(a));
  assert.equal(ok(files, ["n.json", "c.json"]).html, a);
});
// ---------- Docs and help ----------