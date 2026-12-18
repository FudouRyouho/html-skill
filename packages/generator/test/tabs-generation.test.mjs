// Public-command tests for the `tabs` page block. Run: node --test packages/generator/test/tabs-generation.test.mjs
// Wire file: { type: "tabs", label, panels: [{ label, content: [{ ref }] }] }; refs are resolved like section refs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "tabs-generation-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

let n = 0;
function doc(files, components, page = {}) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(root, "out"));
  const all = { ...files, "page.json": { title: "Tabs page", components, ...page } };
  for (const [name, value] of Object.entries(all)) {
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), JSON.stringify(value));
  }
  return { json, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
function clean() {
  const env = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
  return env;
}
const run = (d) => spawnSync(process.execPath, [script, d.manifest, d.out], { encoding: "utf8", env: clean() });
function ok(files, components, page) {
  const d = doc(files, components, page);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout + r.stderr, "");
  return { ...d, html: readFileSync(d.out, "utf8") };
}
function rejected(files, components, kind, includes) {
  const d = doc(files, components);
  const prior = Buffer.from("PRIOR\r\n");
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
const code = (source) => ({ type: "code", language: "plaintext", source });
const table = { type: "table", caption: "Rows", columns: ["A", "B"], rows: [["1", "2"]] };
const tabs = (panels, label = "Request and response") => ({ type: "tabs", label, panels });
const panel = (label, ...refs) => ({ label, content: refs.map((ref) => ({ ref })) });
const FILES = { "n1.json": note("First body"), "n2.json": note("Second body <b>"), "c.json": code("echo hi\n"), "t.json": table };

test("tabs render with paired ids, the group-local gate and their CSS and script embedded once", () => {
  const { html } = ok({ ...FILES, "tabs.json": tabs([panel("Request", "n1.json", "c.json"), panel("Response", "n2.json")]) }, ["tabs.json"]);
  assert.equal((html.match(/data-wlg-tabs(?=[\s>])/g) || []).length, 1);
  assert.match(html, /<div class="wlg-tabs__list wlg-glass" data-glass-fx role="tablist" aria-label="Request and response">/);
  assert.match(html, /id="wlg-tabs-1-tab-1"[^>]*aria-controls="wlg-tabs-1-panel-1"/);
  assert.match(html, /id="wlg-tabs-1-panel-2"[^>]*aria-labelledby="wlg-tabs-1-tab-2"/);
  // children render in place and share the placement sequence: tabs is 1, the note 2, the code 3, the second note 4.
  assert.match(html, /id="wlg-code-3"/);
  assert.ok(html.includes("First body") && html.includes("Second body &lt;b&gt;"));
  assert.equal((html.match(/\/\* ui component: tabs\.css \*\//g) || []).length, 1);
  const modules = html.match(/<script type="module">[^]*?<\/script>/g) || [];
  assert.equal(modules.length, 1, "one module script");
  assert.ok(modules[0].includes("/* ui component: tabs/client.mjs */"));
  assert.ok(modules[0].includes("export function initTabs(scope)"), "the public module text is embedded verbatim");
  assert.match(modules[0], /initTabs\(document\);\n<\/script>$/);
  assert.ok(!html.includes("WLGTabs"), "no second, classic implementation");
  assert.match(html, /\.wlg-tabs:not\(\[data-wlg-tabs-ready\]\)/);
  const tabsCss = html.slice(html.indexOf("/* ui component: tabs.css */")).split(/\/\* (?:ui component|canonical design asset)/)[1];
  assert.ok(tabsCss.includes("data-wlg-tabs-ready") && !tabsCss.includes("wlg-js"), "Tabs need no document-wide enhancement class");
  assert.ok(html.indexOf("ui component: tabs.css") > html.indexOf("ui component: code.css"), "Tabs CSS comes after Code CSS");
  assert.ok(!/<link |<img |<iframe |<script[^>]* src=/i.test(html));
  assert.ok(!/@import|url\s*\(|https?:\/\//i.test(html.replace(/\/\*[^]*?\*\//g, "")));
});

test("a page without Tabs carries no Tabs markup, CSS or script", () => {
  const { html } = ok(FILES, ["n1.json"]);
  assert.ok(!/wlg-tabs|tabs\.css|tabs\.js|data-wlg-tabs/.test(html));
});

test("later components keep their placement numbers and tables inside a panel render", () => {
  const files = { ...FILES, "tabs.json": tabs([panel("One", "t.json"), panel("Two", "n1.json")]) };
  const { html } = ok(files, ["tabs.json", "c.json"]);
  assert.match(html, /table-2-caption/, "the table inside the panel is the second placement");
  assert.match(html, /id="wlg-code-4"/, "the following code block continues after tabs, table and note");
});

test("a section may reference tabs, and a panel may hold several leaves", () => {
  const section = { type: "section", title: "Overview", level: 2, content: [{ ref: "tabs.json" }] };
  const { html } = ok({ ...FILES, "s.json": section, "tabs.json": tabs([panel("One", "n1.json", "n2.json"), panel("Two", "c.json")]) }, ["s.json"]);
  assert.match(html, /<section class="doc-section"/);
  assert.match(html, /data-wlg-tabs/);
});

test("schema: panels need 2-4 entries, labelled, each with at least one ref; unknown fields are rejected", () => {
  const one = tabs([panel("Only", "n1.json")]);
  rejected({ ...FILES, "tabs.json": one }, ["tabs.json"], "schema", ["tabs.json"]);
  rejected({ ...FILES, "tabs.json": tabs([panel("A", "n1.json"), panel("B", "n1.json"), panel("C", "n1.json"), panel("D", "n1.json"), panel("E", "n1.json")]) }, ["tabs.json"], "schema", []);
  rejected({ ...FILES, "tabs.json": tabs([panel("A"), panel("B", "n1.json")]) }, ["tabs.json"], "schema", []);
  rejected({ ...FILES, "tabs.json": { ...tabs([panel("A", "n1.json"), panel("B", "n1.json")]), extra: true } }, ["tabs.json"], "schema", ["/extra"]);
  rejected({ ...FILES, "tabs.json": tabs([panel("", "n1.json"), panel("B", "n1.json")]) }, ["tabs.json"], "schema", []);
});

test("composition: modal, section and nested tabs are not accepted in a panel; the error names the panel reference", () => {
  const inner = tabs([panel("X", "n1.json"), panel("Y", "n1.json")], "Inner");
  const modal = { type: "modal", title: "Name", triggerLabel: "Open", body: { ref: "f.json" } };
  const form = { type: "form", field: { label: "Name" } };
  const files = { ...FILES, "inner.json": inner, "m.json": modal, "f.json": form, "s.json": { type: "section", title: "S", level: 2, content: [{ type: "paragraph", text: "x" }] } };
  for (const ref of ["inner.json", "m.json", "s.json", "f.json"]) {
    const err = rejected({ ...files, "tabs.json": tabs([panel("A", "n1.json"), panel("B", ref)]) }, ["tabs.json"], "composition", ["/panels/1/content/0/ref", ref]);
    assert.ok(err.includes("tabs.json"), err);
  }
});

test("reference errors inside a panel are confined and name the source pointer", () => {
  rejected({ ...FILES, "tabs.json": tabs([panel("A", "n1.json"), panel("B", "missing.json")]) }, ["tabs.json"], "reference", ["/panels/1/content/0/ref", "missing.json"]);
  rejected({ ...FILES, "tabs.json": tabs([panel("A", "n1.json"), panel("B", "../outside.json")]) }, ["tabs.json"], "reference", ["/panels/1/content/0/ref"]);
});

test("a referenced component that fails its own schema is reported against its own file", () => {
  const err = rejected({ ...FILES, "bad.json": { type: "note", label: "", body: "x" }, "tabs.json": tabs([panel("A", "n1.json"), panel("B", "bad.json")]) }, ["tabs.json"], "schema", ["bad.json"]);
  assert.ok(!err.includes("tabs.json /"), err);
});

test("document checks reach tables inside panels: a ragged table names its own file", () => {
  const ragged = { type: "table", caption: "Rows", columns: ["A", "B"], rows: [["1"]] };
  rejected({ ...FILES, "ragged.json": ragged, "tabs.json": tabs([panel("A", "n1.json"), panel("B", "ragged.json")]) }, ["tabs.json"], "composition", ["ragged.json"]);
});
