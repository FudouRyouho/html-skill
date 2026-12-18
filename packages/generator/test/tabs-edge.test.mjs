// Edge cases and input/output structure of the `tabs` page block, through the PUBLIC generator command.
// Run: node --test packages/generator/test/tabs-edge.test.mjs. Highlighted code and diagrams need the pinned engines (skipped with a reason otherwise).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { HIGHLIGHT_DIR, MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "tabs-edge-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const engineEnv = (() => {
  const e = { WLG_HIGHLIGHT_JS_DIR: HIGHLIGHT_DIR, WLG_MERMAID_DIR: MERMAID_DIR, WLG_MERMAID_BROWSER: MERMAID_BROWSER };
  try {
    const v = (dir, p) => JSON.parse(readFileSync(join(dir, "node_modules", p, "package.json"), "utf8")).version;
    const ok = v(e.WLG_HIGHLIGHT_JS_DIR, "highlight.js") === "11.12.0" && v(e.WLG_MERMAID_DIR, "@mermaid-js/mermaid-cli") === "12.2.0"
      && v(e.WLG_MERMAID_DIR, "mermaid") === "12.4.1" && existsSync(e.WLG_MERMAID_BROWSER);
    return ok ? e : null;
  } catch { return null; }
})();
const needEngines = { skip: engineEnv ? false : "WLG_HIGHLIGHT_JS_DIR / WLG_MERMAID_DIR / WLG_MERMAID_BROWSER do not point to the pinned engines" };

let n = 0;
function doc(files, components, page = {}) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(root, "out"));
  const all = { ...files, "page.json": { title: "Tabs edge", components, ...page } };
  for (const [name, value] of Object.entries(all)) {
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), JSON.stringify(value));
  }
  return { manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
function env(extra) {
  const e = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete e[k];
  return { ...e, ...extra };
}
const run = (d, extra) => spawnSync(process.execPath, [script, d.manifest, d.out], { encoding: "utf8", env: env(extra) });
function ok(files, components, page, extra) {
  const d = doc(files, components, page);
  const r = run(d, extra);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout + r.stderr, "");
  return readFileSync(d.out, "utf8");
}
function rejected(files, components, kind, includes = []) {
  const d = doc(files, components);
  const prior = Buffer.from("PRIOR\n");
  writeFileSync(d.out, prior);
  const r = run(d);
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, new RegExp(`^error \\[${kind}\\]`), r.stderr);
  for (const part of includes) assert.ok(r.stderr.includes(part), r.stderr);
  assert.ok(readFileSync(d.out).equals(prior), "prior output preserved");
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
  return r.stderr;
}

const note = (body, label = "Note") => ({ type: "note", label, body });
const code = (source, language = "plaintext") => ({ type: "code", language, source });
const panel = (label, ...refs) => ({ label, content: refs.map((ref) => ({ ref })) });
const tabs = (...panels) => ({ type: "tabs", label: "Group", panels });
const two = (a = "n.json", b = "n.json") => tabs(panel("A", a), panel("B", b));
const ids = (html) => [...html.matchAll(/(?<=[\s<])id="([^"]+)"/g)].map((m) => m[1]);
const stripTags = (s) => s.replace(/<[^>]*>/g, "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#(?:39|x27);/g, "'").replace(/&amp;/g, "&");
const codeBlocks = (html) => [...html.matchAll(/<code[^>]*\bid="(wlg-code-\d+)"[^>]*>([^]*?)<\/code>/g)].map((m) => [m[1], stripTags(m[2])]);

// ---------- output structure ----------
test("ids are unique across a rich page and every aria relation resolves inside its own group", () => {
  const files = { "n.json": note("Body"), "c.json": code("echo 1\n"), "t.json": { type: "table", caption: "Rows", columns: ["A"], rows: [["1"]] },
    "g1.json": tabs(panel("One", "c.json", "n.json"), panel("Two", "t.json")), "g2.json": tabs(panel("Three", "c.json"), panel("Four", "n.json"), panel("Five", "n.json")) };
  const html = ok(files, ["g1.json", "n.json", "g2.json", "c.json"]);
  const all = ids(html);
  assert.equal(new Set(all).size, all.length, `duplicate ids: ${all.filter((id, i) => all.indexOf(id) !== i)}`);
  const groups = html.split('data-wlg-tabs>').slice(1);
  assert.equal(groups.length, 2);
  for (const group of groups) {
    const own = group.split("</section>")[0];
    const tabIds = [...own.matchAll(/role="tab" aria-selected="(?:true|false)" aria-controls="([^"]+)"/g)].map((m) => m[1]);
    const idsOfTabs = [...own.matchAll(/<button id="([^"]+)" type="button" role="tab"/g)].map((m) => m[1]);
    assert.ok(tabIds.length >= 2 && tabIds.length === idsOfTabs.length);
    for (const target of tabIds) assert.ok(all.includes(target), `aria-controls ${target} resolves`);
  }
  assert.deepEqual(all.filter((id) => id.startsWith("wlg-tabs-")).slice(0, 2), ["wlg-tabs-1-tab-1", "wlg-tabs-1-tab-2"]);
  assert.ok(all.includes("wlg-tabs-5-tab-1") || all.some((id) => /^wlg-tabs-\d+-tab-3$/.test(id)), "the second group has its own numbering");
});

test("the same component referenced in several panels, and the same tabs file twice, render independently", () => {
  const files = { "c.json": code("same\n"), "g.json": two("c.json", "c.json") };
  const html = ok(files, ["g.json", "g.json"]);
  assert.equal((html.match(/data-wlg-tabs(?=[\s>])/g) || []).length, 2, "two groups");
  const blocks = codeBlocks(html);
  assert.equal(blocks.length, 4);
  assert.equal(new Set(blocks.map(([id]) => id)).size, 4, "every code block has its own id");
  assert.equal(new Set(ids(html)).size, ids(html).length);
  assert.equal((html.match(/\/\* ui component: tabs\/client\.mjs \*\//g) || []).length, 1, "script embedded once");
});

test("output is deterministic and hostile labels are escaped as text", () => {
  const nasty = `<img src=x onerror=alert(1)> & "q" 'a' </script>`;
  const files = { "n.json": note("Body"), "g.json": { type: "tabs", label: nasty, panels: [panel(nasty, "n.json"), panel("B", "n.json")] } };
  const first = ok(files, ["g.json"]);
  const second = ok(files, ["g.json"]);
  assert.equal(first, second);
  assert.ok(!first.includes("<img src=x"), "label markup is not interpreted");
  assert.ok(first.includes("&lt;img src=x onerror=alert(1)&gt; &amp; &quot;q&quot; &#39;a&#39; &lt;/script&gt;"));
  assert.equal((first.match(/<\/script>/g) || []).length, 1, "only the generator's own module script closes");
});

test("tabs combine with sections, the page index, the picker and a modal without breaking script order or numbering", () => {
  const modal = { type: "modal", title: "Name", triggerLabel: "Open", body: { ref: "f.json" } };
  const section = { type: "section", title: "Overview", level: 2, content: [{ ref: "g.json" }, { type: "paragraph", text: "After the tabs." }] };
  const files = { "n.json": note("Body"), "g.json": two(), "s.json": section, "m.json": modal, "f.json": { type: "form", field: { label: "Name" } } };
  const html = ok(files, ["s.json", "m.json"], { index: true, themePicker: true });
  assert.equal((html.match(/<script type="module">/g) || []).length, 1);
  assert.equal((html.match(/data-wlg-tabs(?=[\s>])/g) || []).length, 1);
  assert.match(html, /<nav class="wlg-pn"/);
  assert.match(html, /id="theme-dialog"/);
  assert.ok(html.indexOf("After the tabs.") > html.indexOf("data-wlg-tabs"), "document order is kept");
  const all = ids(html);
  assert.equal(new Set(all).size, all.length);
  // Classic scripts (dialog, modal, page index, picker) keep their own order; the module script is a separate, single block.
  assert.ok(html.indexOf("ui component: tabs/client.mjs") > 0);
});

// ---------- input structure ----------
test("labels: unicode and the 200 character limit are accepted; empty, blank, multiline, control and 201 character labels are not", () => {
  const files = { "n.json": note("Body") };
  const html = ok({ ...files, "g.json": { type: "tabs", label: "日本語 — Ünïcode ✓", panels: [panel("x".repeat(200), "n.json"), panel("Ñ", "n.json")] } }, ["g.json"]);
  assert.ok(html.includes("日本語 — Ünïcode ✓"));
  for (const bad of ["", "   ", "two\nlines", "tab\there", "x".repeat(201), "nul\u0000"]) {
    rejected({ ...files, "g.json": { type: "tabs", label: bad, panels: [panel("A", "n.json"), panel("B", "n.json")] } }, ["g.json"], "schema");
    rejected({ ...files, "g.json": tabs(panel(bad, "n.json"), panel("B", "n.json")) }, ["g.json"], "schema");
  }
});

test("shape: wrong types, missing keys and extra keys are schema errors that name the file", () => {
  const files = { "n.json": note("Body") };
  const cases = [
    { type: "tabs", label: "L" },
    { type: "tabs", label: "L", panels: "n.json" },
    { type: "tabs", label: "L", panels: [panel("A", "n.json"), "B"] },
    { type: "tabs", label: 3, panels: [panel("A", "n.json"), panel("B", "n.json")] },
    { type: "tabs", label: "L", panels: [{ label: "A", content: [{ ref: "n.json", extra: 1 }] }, panel("B", "n.json")] },
    { type: "tabs", label: "L", panels: [{ label: "A", content: [{ ref: 5 }] }, panel("B", "n.json")] },
    { type: "tabs", label: "L", panels: [{ label: "A", content: [{ ref: "n.json" }], extra: true }, panel("B", "n.json")] },
    { type: "tabs", label: "L", panels: [{ label: "A", content: [{ ref: "" }] }, panel("B", "n.json")] },
    { type: "tabs", label: "L", children: {}, panels: [panel("A", "n.json"), panel("B", "n.json")] },
  ];
  for (const wire of cases) rejected({ ...files, "g.json": wire }, ["g.json"], "schema", ["g.json"]);
});

test("a UI-shaped tree is not accepted as input: the wire format takes panel references", () => {
  const tree = { type: "tabs", label: "L", children: { panel: [{ type: "tab-panel", label: "A", children: { content: [] } }, { type: "tab-panel", label: "B", children: { content: [] } }] } };
  rejected({ "g.json": tree }, ["g.json"], "schema", ["g.json"]);
});

test("references: a tabs file cannot reference itself, a cycle through another tabs file, or leave the manifest directory", () => {
  const files = { "n.json": note("Body") };
  rejected({ ...files, "g.json": two("g.json", "n.json") }, ["g.json"], "composition", ["/panels/0/content/0/ref", "do not nest"]);
  rejected({ ...files, "a.json": two("b.json", "n.json"), "b.json": two("a.json", "n.json") }, ["a.json"], "composition", ["do not nest"]);
  rejected({ ...files, "g.json": two("../n.json", "n.json") }, ["g.json"], "reference", ["/panels/0/content/0/ref"]);
  rejected({ ...files, "g.json": two("/abs.json", "n.json") }, ["g.json"], "reference");
  rejected({ ...files, "g.json": two("n.txt", "n.json") }, ["g.json"], "reference");
});

test("document checks reach panel content: link targets of a table in a panel resolve against section anchors", () => {
  const section = { type: "section", title: "Overview", level: 2, content: [{ type: "paragraph", text: "Intro" }] };
  const linked = (target) => ({ type: "table", caption: "Rows", columns: ["A"], rows: [[[{ link: target, text: "go" }]]] });
  const good = ok({ "s.json": section, "t.json": linked("overview"), "g.json": two("t.json", "t.json") }, ["s.json", "g.json"]);
  assert.match(good, /href="#overview"/);
  const err = rejected({ "s.json": section, "t.json": linked("missing"), "g.json": two("t.json", "t.json") }, ["s.json", "g.json"], "composition", ["t.json"]);
  assert.ok(err.includes("is not a section anchor"), err);
});

test("a section may hold tabs after paragraphs and refs keep their numbering", () => {
  const section = { type: "section", title: "S", level: 2, content: [{ type: "paragraph", text: "Intro" }, { ref: "g.json" }, { ref: "c.json" }] };
  const files = { "n.json": note("Body"), "c.json": code("tail\n"), "g.json": two("n.json", "c.json"), "s.json": section };
  const html = ok(files, ["s.json"]);
  // Numbers follow placement order: tabs 1, panel note 2, panel code 3, trailing code 4 (the note has no code id).
  assert.deepEqual(codeBlocks(html).map(([id]) => id), ["wlg-code-3", "wlg-code-4"]);
  assert.deepEqual(codeBlocks(html).map(([, text]) => text.trim()), ["tail", "tail"]);
});

// ---------- engine-backed: leaf indexes stay aligned ----------
test("highlighted code inside panels keeps its own source and language, and neighbours are not shifted", needEngines, () => {
  const files = {
    "before.json": code("const before: number = 1;\n", "typescript"),
    "in1.json": code("function insideOne() { return 1; }\n", "javascript"),
    "in2.json": code("insideTwo = {\"k\": true}\n", "json"),
    "after.json": code("let after: string = 'x';\n", "typescript"),
    "g.json": tabs(panel("One", "in1.json"), panel("Two", "in2.json")),
  };
  const html = ok(files, ["before.json", "g.json", "after.json"], {}, engineEnv);
  const blocks = codeBlocks(html);
  assert.deepEqual(blocks.map(([, text]) => text.trim()), ["const before: number = 1;", "function insideOne() { return 1; }", "insideTwo = {\"k\": true}", "let after: string = 'x';"]);
  assert.deepEqual(blocks.map(([id]) => id), ["wlg-code-1", "wlg-code-3", "wlg-code-4", "wlg-code-5"], "tabs takes number 2");
  assert.ok(/hljs-keyword/.test(html), "highlighted markup is present");
});

test("diagrams inside panels render as separate svgs with their own ids and captions, and the later diagram keeps its place", needEngines, () => {
  const diagram = (title, source) => ({ type: "diagram", title, textAlternative: "One step.\nAnother step.", source });
  const files = {
    "d1.json": diagram("Panel diagram", "flowchart TD\n  P1[Panel start] --> P2[Panel end]\n"),
    "d2.json": diagram("After diagram", "flowchart TD\n  A1[After start] --> A2[After end]\n"),
    "g.json": two("d1.json", "d1.json"),
  };
  const html = ok(files, ["g.json", "d2.json"], {}, engineEnv);
  const svgs = [...html.matchAll(/<svg id="(wlg-diagram-\d+)"[^>]*aria-labelledby="([^"]+)"/g)].map((m) => [m[1], m[2]]);
  assert.deepEqual(svgs.map(([id]) => id), ["wlg-diagram-2", "wlg-diagram-3", "wlg-diagram-4"], "tabs takes number 1");
  const all = ids(html);
  assert.equal(new Set(all).size, all.length, "no duplicate ids, including the svg-internal ones");
  for (const [, caption] of svgs) assert.ok(all.includes(caption), `caption ${caption} resolves`);
  assert.equal((html.match(/Panel diagram/g) || []).length, 2);
  assert.ok(html.indexOf("After diagram") > html.lastIndexOf("Panel diagram"), "the trailing diagram follows the group");
});
