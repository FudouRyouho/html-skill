// Public-command tests for the opt-in manifest flag `"index": true` (page index derived from level 2-3 sections).
// Run: node --test packages/generator/test/page-index-flag.test.mjs. Engine-free. The documentation form is PROVISIONAL and the index schema is an OPEN QUESTION
//; the contract tested here is only the flag, the derived list and the embedded navigation assets.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CANONICAL_DESIGN_ASSETS, OPTIONAL_PICKER_ASSETS, loadNavigationAssets, DesignAssetError, DESIGN_ASSET_DIR, UI_ASSET_DIR } from "../design-assets.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "page-index-flag-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const sec = (title, level, extra = {}) => ({ type: "section", title, level, content: [{ type: "paragraph", text: `About ${title}.` }], ...extra });
const SECTIONS = {
  "a.json": sec("Overview <1> & \"more\"", 2),
  "b.json": sec("Details", 3),
  "c.json": sec("Deep detail", 4),
  "d.json": sec("Usage", 2),
  "e.json": sec("Usage", 3),
  "n.json": { type: "note", label: "Note", body: "A note." },
};
const ALL = ["a.json", "b.json", "c.json", "d.json", "e.json", "n.json"];
let n = 0;
function doc(page = {}, files = SECTIONS, components = ALL) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(root, "out"));
  for (const [name, v] of Object.entries({ ...files, "page.json": { title: "Index <page>", components, ...page } })) writeFileSync(join(json, name), JSON.stringify(v));
  return { root, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
const env = () => { const e = { ...process.env }; for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete e[k]; return e; };
const run = (d) => spawnSync(process.execPath, [script, d.manifest, d.out], { encoding: "utf8", env: env() });
function generate(page, files, components) {
  const d = doc(page, files, components);
  const r = run(d);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "");
  return { ...d, html: readFileSync(d.out, "utf8") };
}
const text = (f) => {
  const component = f.startsWith('theme-picker.') ? 'theme-picker' : f.startsWith('glass-effects.') ? 'glass-effects' : null;
  return readFileSync(component ? join(UI_ASSET_DIR, 'components', component, f) : join(DESIGN_ASSET_DIR, f), 'utf8').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
};
const uiText = (f) => readFileSync(join(UI_ASSET_DIR, "components", "page-index", f), "utf8").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
const NAV_TRACES = [/wlg-pn/, /data-wlg-pagenav/, /ui component: page-index\.css/, /ui component: page-index\.js/];

test("schema: a non-boolean index is [schema] naming the field and type; prior output stays byte-identical", () => {
  for (const bad of ["yes", 1, null, "true", {}]) {
    const d = doc({ index: bad });
    const PRIOR = Buffer.from("PRIOR\u00e9\r\n\x00");
    writeFileSync(d.out, PRIOR);
    const r = run(d);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /^error \[schema\] .*page\.json/);
    assert.ok(r.stderr.includes("/index: must be boolean"), r.stderr);
    assert.ok(readFileSync(d.out).equals(PRIOR));
    assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
  }
});

test("without the flag (absent or false) the output is identical and carries no navigation markup, CSS or script, with or without sections", () => {
  for (const [files, comps] of [[SECTIONS, ALL], [{ "n.json": SECTIONS["n.json"] }, ["n.json"]]]) {
    const absent = generate({}, files, comps);
    const off = generate({ index: false }, files, comps);
    assert.equal(off.html, absent.html);
    for (const re of NAV_TRACES) assert.doesNotMatch(absent.html, re);
  }
  assert.deepEqual([...CANONICAL_DESIGN_ASSETS], ["core.css"], "the canonical allowlist is core.css alone (components.css merged into it, K3)");
  assert.deepEqual([...OPTIONAL_PICKER_ASSETS], ["glass-effects.css", "theme-picker.css", "glass-effects.js", "theme-picker.js"], "the picker allowlist is unchanged");
  assert.equal(existsSync(join(DESIGN_ASSET_DIR, "navigation.css")) || existsSync(join(DESIGN_ASSET_DIR, "navigation.js")), false, "the page-index assets live in packages/ui/components/page-index, not in design/");
});

test("index: true without any level 2-3 section is [composition] at /index; prior output is preserved", () => {
  const d = doc({ index: true }, { "n.json": SECTIONS["n.json"] }, ["n.json"]);
  const PRIOR = Buffer.from("PRIOR");
  writeFileSync(d.out, PRIOR);
  const r = run(d);
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /^error \[composition\] .*page\.json \/index: /);
  assert.ok(r.stderr.includes('"index": true needs at least one section of level 2 or 3'), r.stderr);
  assert.ok(readFileSync(d.out).equals(PRIOR));
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
});

test("with the flag the index is derived from level 2-3 sections (nested, escaped, hrefs match heading ids) inside the documented navigation markup", () => {
  const { html } = generate({ index: true });
  const nav = html.match(/<nav class="wlg-pn"[^]*?<\/nav>/)[0];
  assert.equal(nav, '<nav class="wlg-pn" aria-label="On this page" data-wlg-pagenav><details class="wlg-pn__index" open><summary>Page index</summary>'
    + '<p class="wlg-pn__title" id="wlg-pn-title">On this page</p><ol class="wlg-pn__list" aria-labelledby="wlg-pn-title">'
    + '<li><a href="#overview-1-more">Overview &lt;1&gt; &amp; &quot;more&quot;</a><ol class="wlg-pn__sub"><li><a href="#details">Details</a></li></ol></li>'
    + '<li><a href="#usage">Usage</a><ol class="wlg-pn__sub"><li><a href="#usage-2">Usage</a></li></ol></li></ol></details></nav>');
  assert.ok(!nav.includes("deep-detail"), "level 4 is not indexed");
  for (const [, id] of nav.matchAll(/href="#([^"]*)"/g)) assert.ok(new RegExp(`<h[23] id="${id}"`).test(html), id);
  assert.match(html, /<main>\n<header class="hero"><h1>Index &lt;page&gt;<\/h1><\/header>\n<div class="wlg-pn-root wlg-shell"><div class="wlg-pn-layout wlg-shell__grid">\n<nav class="wlg-pn"/);
  assert.match(html, /<\/nav>\n<div class="wlg-pn-body wlg-shell__body">\n<section class="doc-section"/);
  assert.match(html, /<\/div><\/div><\/div>\n<\/main>/);
  assert.equal((html.match(/<nav /g) || []).length, 1);
  assert.equal((html.match(/id="wlg-pn-title"/g) || []).length, 1);
  assert.equal(generate({ index: true }).html, html, "deterministic");
});

test("with the flag only the page-index component is embedded (verbatim, marked as a ui component), after the canonical assets, offline", () => {
  const { html } = generate({ index: true });
  assert.ok(html.includes("/* ui component: page-index.css */\n" + uiText("page-index.css")));
  assert.ok(html.includes("/* ui component: page-index.js */\n" + uiText("page-index.js")));
  for (const f of ["glass-effects.css", "theme-picker.css", "patterns.css", "glass-effects.js", "theme-picker.js"]) {
    assert.ok(!html.includes(text(f).slice(0, 400)), `${f} is not embedded`);
  }
  assert.doesNotMatch(html, /tp-bar|theme-dialog/);
  assert.ok(html.indexOf("ui: core.css") < html.indexOf("ui component: page-index.css"));
  assert.equal((html.match(/<script>/g) || []).length, 1, "only page-index.js (no code, no modal, no picker)");
  assert.ok(!/<link |<img |<iframe |<script[^>]* src=/i.test(html));
  assert.ok(!/@import|url\s*\(|https?:\/\//i.test(html.replace(/\/\*[^]*?\*\//g, "")), "no loadable reference");
});

test("the flag works with themePicker: both embedded, navigation before the picker assets, one nav and one picker", () => {
  const { html } = generate({ index: true, themePicker: true });
  assert.equal((html.match(/<nav class="wlg-pn"/g) || []).length, 1);
  assert.match(html, /<body class="wlg-page">\n<header class="tp-bar wlg-glass" data-glass-fx>/);
  assert.ok(html.indexOf("ui component: page-index.css") < html.indexOf("canonical design asset: glass-effects.css"));
  assert.ok(html.indexOf("ui component: page-index.js") < html.indexOf("design asset: glass-effects.js"));
  assert.equal((html.match(/<script>/g) || []).length, 4, "navigation, glass-effects, theme-picker, picker adapter");
  assert.equal((html.match(/<dialog /g) || []).length, 1, "the picker");
  // each flag alone leaves the other absent
  const pickerOnly = generate({ themePicker: true }).html;
  for (const re of [/data-wlg-pagenav/, /ui component: page-index\.css/, /ui component: page-index\.js/]) assert.doesNotMatch(pickerOnly, re);
  assert.doesNotMatch(pickerOnly, /<nav /);
  assert.ok(!generate({ index: true }).html.includes("tp-bar"));
});

test("the index entries come from the generator and the markup from the ui module: side-effect free and the documented contract", async () => {
  const m = await import(pathToFileURL(join(repo, "packages", "generator", "page-index.mjs")).href);
  const ui = await import(pathToFileURL(join(repo, "packages", "ui", "components", "page-index", "page-index.mts")).href);
  assert.equal(m.buildIndexMarkup, undefined, "the markup function left the generator");
  const sections = [{ level: 2, title: "A" }, { level: 4, title: "skip" }, { level: 3, title: "B" }, { level: 2, title: "C" }, { level: 1, title: "top" }];
  const entries = m.indexEntries(sections, ["a", "skip", "b", "c", "top"]);
  assert.deepEqual(entries, [{ level: 2, title: "A", anchor: "a" }, { level: 3, title: "B", anchor: "b" }, { level: 2, title: "C", anchor: "c" }], "only levels 2 and 3, with their anchors");
  const html = ui.render({ entries });
  assert.equal(html, ui.render({ entries }));
  assert.ok(html.includes('<li><a href="#a">A</a><ol class="wlg-pn__sub"><li><a href="#b">B</a></li></ol></li><li><a href="#c">C</a></li>'));
  assert.ok(!html.includes("skip"));
  assert.deepEqual(entries.map((e) => e.title), ["A", "B", "C"], "input is not mutated");
});

test("the page-index component assets are read through the component loaders with the same offline checks", () => {
  const dir = join(base, "nav-assets");
  const folder = join(dir, "components", "page-index");
  mkdirSync(folder, { recursive: true });
  const real = (f) => readFileSync(join(UI_ASSET_DIR, "components", "page-index", f), "utf8");
  const seed = (override = {}) => { for (const f of ["page-index.css", "page-index.js"]) writeFileSync(join(folder, f), override[f] ?? real(f)); };
  seed();
  const ok = loadNavigationAssets(dir);
  assert.equal(ok.css, real("page-index.css").replace(/\r\n?/g, "\n").replace(/\n+$/, ""));
  assert.equal(ok.js, real("page-index.js").replace(/\r\n?/g, "\n").replace(/\n+$/, ""));
  assert.deepEqual(loadNavigationAssets(), ok, "the default directory is the ui library");
  const cases = [
    ...["@import 'x.css';", ".a{background:url(x.png)}", ".a{content:'http://x'}", "</style><script>", "<!-- x"].map((b) => [{ "page-index.css": real("page-index.css") + "\n" + b }, "page-index.css", b, /UI component stylesheet contains/]),
    [{ "page-index.js": real("page-index.js") + "\n/* </script> */" }, "page-index.js", "</script", /UI component script contains/],
  ];
  for (const [override, f, bad, message] of cases) {
    seed(override);
    assert.throws(() => loadNavigationAssets(dir), (e) => {
      assert.ok(e instanceof DesignAssetError, String(e));
      assert.ok(e.file.endsWith(f), e.file);
      assert.match(e.message, message);
      return true;
    }, `${f} with ${bad}`);
  }
  seed({ "page-index.css": real("page-index.css") + "\n/* url(x) @import http://x */" });
  loadNavigationAssets(dir);
  assert.throws(() => loadNavigationAssets(join(base, "missing")), DesignAssetError);
});


test("built-in labels follow the page language through the public command: index, theme picker, copy button, modal and tab content", () => {
  const files = {
    "s.json": { type: "section", title: "Inicio", level: 2, content: [{ ref: "code.json" }, { ref: "modal.json" }, { ref: "tabs.json" }] },
    "code.json": { type: "code", language: "plaintext", source: "x" },
    "modal.json": { type: "modal", title: "Nombre", triggerLabel: "Abrir", body: { ref: "form.json" } },
    "form.json": { type: "form", field: { label: "Nombre" } },
    "tabs.json": { type: "tabs", label: "Vistas", panels: [{ label: "A", content: [{ ref: "code.json" }] }, { label: "B", content: [{ ref: "code.json" }] }] },
  };
  const page = { index: true, themePicker: true };
  const markup = (d) => readFileSync(d.out, "utf8").replace(/<(script|style)\b[^]*?<\/\1>/g, "");
  const render = (lang) => { const d = doc({ ...page, ...(lang ? { lang } : {}) }, files, ["s.json"]); const r = run(d); assert.equal(r.status, 0, r.stderr); return markup(d); };
  const es = render("es-AR");
  for (const text of [">En esta página<", ">Índice<", 'aria-label="Cambiar tema"', ">Cancelar<", ">Confirmar<", 'aria-label="Cerrar diálogo"']) assert.ok(es.includes(text), text);
  assert.equal(es.split(">Copiar</button>").length - 1, 3, "the code blocks inside tabs follow the language too");
  for (const text of [">On this page<", ">Page index<", ">Copy<", ">Cancel<", ">Confirm<", "Close dialog", "Change theme", "Plain text"]) assert.ok(!es.includes(text), text);
  const en = render();
  assert.ok(en.includes(">On this page<") && !/data-wlg-(copied|copy-failed|required|confirmed)|data-tp-(same|preview)/.test(en), "an English page carries no client text");
  assert.equal(render("fr").replace('lang="fr"', 'lang="en"'), en, "a language without a table keeps the English labels");
});
