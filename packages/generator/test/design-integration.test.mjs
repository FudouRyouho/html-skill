// Canonical design integration. Run: node --test packages/generator/test/design-integration.test.mjs
// Structural tests always run. Highlight.js tests need WLG_HIGHLIGHT_JS_DIR (11.12.0); the mixed-example browser test also needs
// WLG_MERMAID_DIR + WLG_MERMAID_BROWSER; browser tests need Edge/Chrome (CHROME_PATH). Skips are reported with their reason.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve, relative, sep } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";
import { UI_SCRIPT_FILES, OPTIONAL_COPY_ASSETS, loadCopyAssets } from "../design-assets.mjs";
import { loadRegistry } from "../../ui/registry.mts";
import { CANONICAL_DESIGN_ASSETS, OPTIONAL_DIALOG_ASSETS, DESIGN_ASSET_DIR, UI_ASSET_DIR, DesignAssetError, loadComponentCss, loadDesignAssets, loadDialogAssets, loadModalScript, loadComponentScript } from "../design-assets.mjs";
import { HIGHLIGHT_DIR, MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..", "..", "..");
const script = join(here, "..", "cli.mjs");
const lf = (s) => s.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
const count = (s, needle) => s.split(needle).length - 1;
const stripStyle = (html) => html.replace(/<style>[^]*?<[/]style>/, "");

let base;
before(() => { base = mkdtempSync(join(tmpdir(), "gen-design-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const ENGINE = HIGHLIGHT_DIR;
const hasEngine = (() => { try { return JSON.parse(readFileSync(join(ENGINE, "node_modules", "highlight.js", "package.json"), "utf8")).version === "11.12.0"; } catch { return false; } })();
const needEngine = hasEngine ? {} : { skip: "highlight.js@11.12.0 is not installed (the generator's own install, or WLG_HIGHLIGHT_JS_DIR)" };
const hasMermaid = hasEngine && !!MERMAID_DIR && !!MERMAID_BROWSER && existsSync(MERMAID_BROWSER);
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const mixedSkip = !browserPath ? browserSkip : hasMermaid ? {} : { skip: "needs WLG_HIGHLIGHT_JS_DIR, WLG_MERMAID_DIR and WLG_MERMAID_BROWSER" };

let n = 0;
function doc(files, components) {
  const dir = join(base, `d${n++}`);
  const json = join(dir, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(dir, "out"));
  for (const [name, v] of Object.entries({ ...files, "page.json": { title: "Design <page>", components } })) {
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), JSON.stringify(v));
  }
  return { manifest: join(json, "page.json"), out: join(dir, "out", "document.html") };
}
const gen = (manifest, out, env = {}) => {
  const e = { ...process.env, ...env };
  if (!("WLG_HIGHLIGHT_JS_DIR" in env)) delete e.WLG_HIGHLIGHT_JS_DIR;
  return spawnSync(process.execPath, [script, manifest, out], { encoding: "utf8", env: e });
};
const SRC = "const a = 'x';\r\nlet b = \"</script>\";\r\n";
const PLAIN = "plain <b> & \"q\"\r\nline2\r\n";
const FILES = {
  "n/note.json": { type: "note", label: "Heads up", body: "Body text" },
  "c/plain.json": { type: "code", language: "plaintext", source: PLAIN },
  "c/js.json": { type: "code", language: "javascript", source: SRC },
  "f/form.json": { type: "form", field: { label: "Display name" } },
  "m/a.json": { type: "modal", title: "First", triggerLabel: "Open first", body: { ref: "f/form.json" } },
  "m/b.json": { type: "modal", title: "Second", triggerLabel: "Open second", body: { ref: "f/form.json" } },
};
function plainDoc() { return doc(FILES, ["n/note.json", "c/plain.json", "c/plain.json", "m/a.json", "m/b.json"]); }
function built(d, env) { const r = gen(d.manifest, d.out, env); assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout + r.stderr, ""); return readFileSync(d.out, "utf8"); }

// ---------- S1: canonical assets are the only design inputs ----------
test("S1: build allowlist is exactly core.css (packages/ui), the one shared sheet (tokens, then the base rules); design/components.css no longer exists", () => {
  assert.deepEqual([...CANONICAL_DESIGN_ASSETS], ["core.css"]);
  assert.equal(existsSync(join(DESIGN_ASSET_DIR, "components.css")), false, "components.css was merged into core.css (K3)");
  assert.equal(resolve(DESIGN_ASSET_DIR), join(root, "design"));
  assert.equal(resolve(UI_ASSET_DIR), join(root, "packages", "ui"));
  for (const f of CANONICAL_DESIGN_ASSETS) assert.ok(statSync(join(UI_ASSET_DIR, f)).isFile(), f);
  assert.deepEqual(loadDesignAssets().map((a) => a.name), ["core.css"]);
});

test("S1: only design-assets.mjs references design/, and only the allowlisted file names; experiments are not inputs", () => {
  const files = [join(here, "..", "cli.mjs")];
  const walk = (d) => { for (const e of readdirSync(d, { withFileTypes: true })) { const p = join(d, e.name); if (e.isDirectory()) { if (e.name !== "node_modules" && e.name !== "test" && e.name !== "vendor") walk(p); } else if (p.endsWith(".mjs")) files.push(p); } };
  walk(join(here, ".."));
  for (const f of files) {
    const src = readFileSync(f, "utf8");
    const rel = relative(root, f).split(sep).join("/");
    if (rel === "packages/generator/design-assets.mjs") {
      const names = [...src.matchAll(/["']([\w.-]+\.(?:css|js|mjs|html|json|md))["']/g)].map((m) => m[1]);
      assert.deepEqual([...new Set(names)].sort(), ["copy.js", "core.css", "dialog.js"],
        "core and shared scripts are named here; component assets come from their UI manifests");
      const code = loadRegistry().components.get("code");
      assert.equal(resolve(UI_ASSET_DIR, UI_SCRIPT_FILES["copy.js"]), resolve(code.dir, code.clientScript),
        "the copy script's path comes from the Code component manifest");
      assert.doesNotMatch(src, /readdirSync|glob|\bdesign\/(?:src|documentation-templates|system|boards|preview)/);
    } else {
      assert.doesNotMatch(src, /\.\.\/design|design\//, rel);
    }
  }
  // The repository now has dev dependencies (typescript, typebox, ajv in node_modules), so the guard is no longer "there is no node_modules":
  // it is that the generator and its CLI statically import nothing but relative files and node: built-ins (the tests under test/ are not scanned). Highlight.js and Mermaid are vendored (vendor/, built by build-vendor.mjs) and loaded lazily (highlight.mjs, mermaid.mjs), and none of them ships in a generated page.
  for (const f of files.filter((x) => !x.endsWith("build-validators.mjs"))) {   // the validator builder is a development tool: it loads Ajv on purpose and the generated validators carry no import of it (checked by the builder itself)
    const specifiers = [...readFileSync(f, "utf8").matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g)].map((m) => m[1]);
    for (const s of specifiers) assert.ok(s.startsWith(".") || s.startsWith("node:"), `${relative(root, f).split(sep).join("/")} imports the bare package ${s}`);
  }
});

test("S1: loadDesignAssets reads only the allowlist from the directory it is given (relocation) and rejects unsafe assets", () => {
  const uiDir = join(base, "ui-assets");
  mkdirSync(uiDir);
  writeFileSync(join(uiDir, "core.css"), ":root{--paper:#010101}\r\n.wlg-page{margin:0}\r\n");
  writeFileSync(join(uiDir, "components.css"), "@import 'x';body{display:none}"); // decoy: never read
  writeFileSync(join(uiDir, "board-experiment.css"), "@import 'x';body{display:none}"); // decoy: never read
  writeFileSync(join(uiDir, "components.js"), "throw new Error('never read')");
  assert.deepEqual(loadDesignAssets(uiDir), [{ name: "core.css", css: ":root{--paper:#010101}\n.wlg-page{margin:0}" }]);
  for (const [bad, what] of [["@import 'x';", "@import"], ["a{background:url(x.png)}", "url("], ["/* </style> */", "</style"], ["a{b:c} /* ok */ x{background:URL (http://e/x)}", "URL ("]]) {
    writeFileSync(join(uiDir, "core.css"), bad);
    assert.throws(() => loadDesignAssets(uiDir), (e) => e instanceof DesignAssetError && e.message.includes(what) && e.file.endsWith("core.css"), bad);
  }
  rmSync(join(uiDir, "core.css"));
  assert.throws(() => loadDesignAssets(uiDir), (e) => e instanceof DesignAssetError && /cannot read canonical design asset/.test(e.message) && e.file.endsWith("core.css"));
  assert.equal(loadDesignAssets().every((a) => !/\r/.test(a.css)), true);
});

test("S1: loadComponentCss reads packages/ui/components/<name>/<name>.css with the same offline checks and rejects bad names", () => {
  const uiDir = join(base, "ui-component-assets");
  mkdirSync(join(uiDir, "components", "note"), { recursive: true });
  const file = join(uiDir, "components", "note", "note.css");
  writeFileSync(file, ".wlg-note{margin:0}\r\n\r\n");
  assert.equal(loadComponentCss("note", uiDir), ".wlg-note{margin:0}");
  for (const [bad, what] of [["@import 'x';", "@import"], ["a{background:url(x.png)}", "url("], ["/* </style> */", "</style"], ["/* <!-- */", "<!--"], ["a{b:c} /* ok */ x{background:URL (http://e/x)}", "URL ("]]) {
    writeFileSync(file, bad);
    assert.throws(() => loadComponentCss("note", uiDir), (e) => e instanceof DesignAssetError && e.message.includes(what) && e.file.endsWith("note.css"), bad);
  }
  for (const bad of ["../note", "Note", "1note", "a/b", ""]) assert.throws(() => loadComponentCss(bad, uiDir), (e) => e instanceof DesignAssetError, bad);
  assert.throws(() => loadComponentCss("nope", uiDir), (e) => e instanceof DesignAssetError && /cannot read UI component stylesheet/.test(e.message));
  assert.equal(loadComponentCss("note"), lf(readFileSync(join(UI_ASSET_DIR, "components", "note", "note.css"), "utf8")));
});

test("S1: loadComponentCss reads the Table component's stylesheet (same checks, same text)", () => {
  assert.equal(loadComponentCss("table"), lf(readFileSync(join(UI_ASSET_DIR, "components", "table", "table.css"), "utf8")));
  const uiDir = join(base, "ui-table-assets");
  mkdirSync(join(uiDir, "components", "table"), { recursive: true });
  writeFileSync(join(uiDir, "components", "table", "table.css"), "a{background:url(x.png)}");
  assert.throws(() => loadComponentCss("table", uiDir), (e) => e instanceof DesignAssetError && e.message.includes("url(") && e.file.endsWith("table.css"));
  assert.doesNotMatch(loadComponentCss("table").replace(/\/\*[^]*?\*\//g, ""), /@import|url\s*\(|https?:\/\//i, "table.css");
});

test("S1: a page with a Table embeds the UI table.css verbatim exactly once; a page without one does not carry the table rules", () => {
  const withTable = built(doc({ ...FILES, "t/table.json": { type: "table", caption: "T", columns: ["A"], rows: [["x"]] } }, ["n/note.json", "t/table.json", "t/table.json"]));
  assert.equal(count(withTable, loadComponentCss("table")), 1);
  assert.ok(withTable.indexOf(loadComponentCss("table")) > withTable.indexOf("/* ui: core.css */"));
  const without = built(plainDoc());
  assert.equal(count(without, ".doc-table"), 0);
  assert.equal(count(without, "table.css"), 0);
});

test("S1: loadComponentCss reads the Comparison component's stylesheet (same checks, same text)", () => {
  assert.equal(loadComponentCss("comparison"), lf(readFileSync(join(UI_ASSET_DIR, "components", "comparison", "comparison.css"), "utf8")));
  const uiDir = join(base, "ui-comparison-assets");
  mkdirSync(join(uiDir, "components", "comparison"), { recursive: true });
  writeFileSync(join(uiDir, "components", "comparison", "comparison.css"), "a{background:url(x.png)}");
  assert.throws(() => loadComponentCss("comparison", uiDir), (e) => e instanceof DesignAssetError && e.message.includes("url(") && e.file.endsWith("comparison.css"));
  assert.doesNotMatch(loadComponentCss("comparison").replace(/\/\*[^]*?\*\//g, ""), /@import|url\s*\(|https?:\/\//i, "comparison.css");
});

const CMP = { type: "comparison", caption: "Options", recommended: 2, columns: ["Criterion", "A", "B"], rows: [["Speed", "Slow", "Fast"], ["Cost", [{ code: "low/er" }], "Higher"]] };
test("S1: a page with a Comparison embeds table.css then comparison.css, each verbatim exactly once, only when needed (also when it has a Table too)", () => {
  const onlyCmp = built(doc({ ...FILES, "t/cmp.json": CMP }, ["n/note.json", "t/cmp.json"]));
  assert.equal(count(onlyCmp, loadComponentCss("table")), 1);
  assert.equal(count(onlyCmp, loadComponentCss("comparison")), 1);
  assert.ok(onlyCmp.indexOf(loadComponentCss("comparison")) > onlyCmp.indexOf(loadComponentCss("table")), "the delta comes after Table's rules");
  assert.ok(onlyCmp.indexOf(loadComponentCss("table")) > onlyCmp.indexOf("/* ui: core.css */"));
  const both = built(doc({ ...FILES, "t/cmp.json": CMP, "t/table.json": { type: "table", caption: "T", columns: ["A"], rows: [["x"]] } }, ["t/table.json", "t/cmp.json", "t/cmp.json"]));
  assert.equal(count(both, loadComponentCss("table")), 1, "table.css once even with a Table and Comparisons");
  assert.equal(count(both, loadComponentCss("comparison")), 1);
  const onlyTable = built(doc({ ...FILES, "t/table.json": { type: "table", caption: "T", columns: ["A"], rows: [["x"]] } }, ["t/table.json"]));
  assert.equal(count(onlyTable, "comparison.css"), 0);
  assert.equal(count(onlyTable, ".wlg-compare [data-pick]"), 0);
  const without = built(plainDoc());
  assert.equal(count(without, "comparison.css"), 0);
  assert.equal(count(without, ".wlg-compare [data-pick]"), 0);
});

test("S1 public command: a Comparison (top-level and as a section ref) is rendered through comparison.mts with the common placement number", () => {
  const d = doc({
    ...FILES,
    "t/cmp.json": CMP,
    "s/sec.json": { type: "section", title: "Choose", level: 2, content: [{ ref: "t/cmp.json" }] },
  }, ["n/note.json", "t/cmp.json", "s/sec.json"]);
  const html = built(d);
  assert.equal(count(html, '<table class="doc-table wlg-compare">'), 2);
  assert.ok(html.includes('<caption id="table-2-caption">Options</caption>'), "top-level: second leaf");
  assert.ok(html.includes('<caption id="table-3-caption">Options</caption>'), "section ref: third leaf");
  assert.equal(count(html, '<th scope="col" data-pick>B<span class="wlg-compare__flag">Recommended</span></th>'), 2);
  assert.equal(count(html, '<tr><th scope="row">Speed</th><td>Slow</td><td data-pick>Fast</td></tr>'), 2);
  assert.equal(count(html, '<th scope="row">Cost</th><td><code class="doc-code">low/<wbr>er</code></td>'), 2);
  assert.equal(count(html, 'role="region" tabindex="0" aria-labelledby="table-2-caption"'), 1);
});

test("S1 public command: composition errors of a Comparison name its own file and pointer (recommended range, ragged row, schema)", () => {
  const run = (cmp) => { const d = doc({ "t/cmp.json": cmp }, ["t/cmp.json"]); const r = gen(d.manifest, d.out); return { status: r.status, err: r.stderr }; };
  let r = run({ ...CMP, recommended: 3 });
  assert.notEqual(r.status, 0);
  assert.ok(r.err.includes("/recommended") && r.err.includes("comparison recommended column 3 is outside the 3 columns; use an index from 1 to 2"), r.err);
  r = run({ ...CMP, recommended: 0 });
  assert.notEqual(r.status, 0);
  assert.ok(/t[\\/]cmp\.json/.test(r.err), r.err);
  r = run({ ...CMP, rows: [["Speed", "Slow"]] });
  assert.ok(r.err.includes("comparison row 0 has 2 columns of cells (spans counted) but there are 3 columns"), r.err);
  r = run({ ...CMP, rows: [["Speed", [{ link: "nowhere", text: "x" }], "y"]] });
  assert.ok(r.err.includes('link target "nowhere" is not a section anchor'), r.err);
  r = run({ ...CMP, rowHeaders: true });
  assert.notEqual(r.status, 0, "rowHeaders is a Table field, a Comparison always has row headers");
  const ok = run({ ...CMP, recommended: undefined });
  assert.equal(ok.status, 0, ok.err);
});

test("S1: the real canonical assets are offline-safe", () => {
  assert.doesNotMatch(loadComponentCss("note").replace(/\/\*[^]*?\*\//g, ""), /@import|url\s*\(|https?:\/\//i, "note.css");
  for (const a of loadDesignAssets()) assert.doesNotMatch(a.css.replace(/\/\*[^]*?\*\//g, ""), /@import|url\s*\(|https?:\/\//i, a.name);
});

// ---------- S1/S2: generated page uses them, once, with approved defaults ----------
test("S1: a page with a Note embeds the UI note.css verbatim exactly once, after the canonical assets; a page without one does not", () => {
  const html = built(plainDoc());
  const noteCss = loadComponentCss("note");
  assert.equal(count(html, noteCss), 1);
  assert.ok(html.indexOf(noteCss) > html.indexOf("/* ui: core.css */"));
});

test("S1: the page embeds each canonical stylesheet verbatim exactly once, however many components use it; no theme option, no copies", () => {
  const html = built(plainDoc());
  for (const f of CANONICAL_DESIGN_ASSETS) {
    const text = lf(readFileSync(join(UI_ASSET_DIR, f), "utf8"));
    assert.equal(count(html, text), 1, `${f} embedded verbatim once`);
    assert.equal(count(html, `/* ui: ${f} */`), 1);
  }
  assert.equal(count(html, "<style>"), 1);
  assert.match(html, /<body class="wlg-page">/);
  assert.doesNotMatch(html, /<html[^>]*data-(theme|glass)/, "defaults only: no theme attribute");
  // Intentional change (dialog contract): the document modal's <dialog> carries data-glass-fx like every other dialog; nothing else does.
  assert.doesNotMatch(stripStyle(html), /cmp-|preview-controls|WLG\./, "no experiment chrome or selectors in the markup");
  assert.equal(count(stripStyle(html), "data-glass-fx"), 2, "only the two modal dialogs");
  assert.equal(stripStyle(html).match(/<dialog[^>]* data-glass-fx/g).length, 2);
  const style = html.match(/<style>[^]*?<\/style>/)[0].replace(/\/\*[^]*?\*\//g, "");
  assert.doesNotMatch(style, /\.cmp-|preview-controls|WLG\.|data-glass-fx/, "no experiment rules in the stylesheet");
  assert.doesNotMatch(html.replace(/\/\*[^]*?\*\//g, ""), /<link|\ssrc=|@import|url\(|https?:\/\//i);
  assert.equal(count(html, "/* ui component: code.js */"), 1, "the shared copy script is emitted once for two code placements (intentional change: it replaces the generator's inline copy script)");
  assert.doesNotMatch(html, /querySelectorAll\(".code-block"\)/);
  assert.equal(count(html, 'querySelectorAll(".modal-host")'), 1, "modal behaviour emitted once for two modal placements");
  assert.equal(count(html, "<script>"), 3, "copy, the shared dialog script, the modal form script (intentional change: the dialog script is a generator input)");
  assert.equal(count(html, "/* ui: dialog.js */"), 1, "the shared dialog script once for two modal placements");
});

test("S1: components carry canonical classes (opaque note/code, muted label, glass modal) next to their stable hooks", () => {
  const html = built(plainDoc());
  const body = stripStyle(html);
  assert.match(body, /<aside class="note wlg-note" data-kind="note"><p class="note-label wlg-label"><svg class="note-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">[^]*?<\/svg><span>Heads up<\/span><\/p>/);
  assert.equal(count(body, 'class="wlg-code"'), 2);
  // Intentional change (code block contract): canonical classes and hooks only, human label, per-placement ids, accessible names (details: packages/generator/test/code-block-contract.test.mjs).
  assert.match(body, /<span class="wlg-label">Plain text<\/span><button type="button" class="wlg-button wlg-code__copy" data-wlg-copy="#wlg-code-2" aria-label="Copy Plain text">Copy<\/button>/);
  assert.match(body, /<dialog class="modal-dialog wlg-glass wlg-modal" id="modal-4-dialog"/);
  assert.match(body, /<button type="button" class="wlg-button" data-wlg-modal-open="modal-4-dialog" aria-haspopup="dialog">Open first<\/button>/, "canonical trigger attribute; hidden without JS by the canonical rule, not by [hidden]");
  assert.match(body, /class="modal-input wlg-input"/);
  assert.match(body, /class="modal-confirm wlg-button wlg-button--primary"/);
  assert.match(body, /<form method="dialog" class="wlg-modal__close-form"><button class="wlg-modal__close" aria-label="Close dialog"><span aria-hidden="true">×<\/span><\/button><\/form>/, "the canonical close icon, one label");
  assert.doesNotMatch(body.replace(/<script>[^]*?<\/script>/g, ""), /class="[^"]*modal-(open|head|close)|aria-controls|aria-describedby="modal-\d-dialog/);
});

test("S1: script and style are only emitted when a feature needs them", () => {
  const d = doc(FILES, ["n/note.json"]);
  const html = built(d);
  assert.doesNotMatch(html, /<script/);
  const m = doc(FILES, ["n/note.json", "m/a.json"]);
  const mh = built(m);
  assert.equal(count(mh, "<script>"), 2, "the shared dialog script and the modal form script");
  assert.equal(count(mh, '"Confirmed:"'), 1);
  assert.doesNotMatch(mh, /code-source|navigator\.clipboard/);
});

test("S1: loadComponentCss reads the Code component's stylesheet (same checks, same text)", () => {
  assert.equal(loadComponentCss("code"), lf(readFileSync(join(UI_ASSET_DIR, "components", "code", "code.css"), "utf8")));
  const uiDir = join(base, "ui-code-assets");
  mkdirSync(join(uiDir, "components", "code"), { recursive: true });
  writeFileSync(join(uiDir, "components", "code", "code.css"), "a{background:url(x.png)}");
  assert.throws(() => loadComponentCss("code", uiDir), (e) => e instanceof DesignAssetError && e.message.includes("url(") && e.file.endsWith("code.css"));
  assert.doesNotMatch(loadComponentCss("code").replace(/\/\*[^]*?\*\//g, ""), /@import|url\s*\(|https?:\/\//i, "code.css");
});

test("S1: a page with a code block embeds the UI code.css verbatim exactly once, after core.css; a page without one carries no Code rule, and core.css holds none", () => {
  const withCode = built(plainDoc());
  assert.equal(count(withCode, loadComponentCss("code")), 1);
  assert.equal(count(withCode, "/* ui component: code.css */"), 1);
  assert.ok(withCode.indexOf(loadComponentCss("code")) > withCode.indexOf("/* ui: core.css */"));
  const without = built(doc(FILES, ["n/note.json"]));
  assert.equal(count(without, "code.css"), 0);
  assert.equal(count(without, ".wlg-code__"), 0);
  assert.equal(count(without, ".wlg-code pre"), 0);
  assert.equal(count(without, ".hljs-"), 0);
  const core = lf(readFileSync(join(UI_ASSET_DIR, "core.css"), "utf8")).replace(/\/\*[^]*?\*\//g, "");
  assert.doesNotMatch(core, /\.hljs-|\.wlg-code__|\.wlg-code pre/, "core.css (rules, comments aside) holds no Code rule");
});

test("S1: loadComponentCss and loadModalScript read the Modal component's files (css through loadComponentCss; script with LF line endings, the offline check and no trailing newline)", () => {
  assert.equal(loadComponentCss("modal"), lf(readFileSync(join(UI_ASSET_DIR, "components", "modal", "modal.css"), "utf8")));
  assert.equal(loadModalScript(), lf(readFileSync(join(UI_ASSET_DIR, "components", "modal", "modal.js"), "utf8")));
  assert.equal(loadModalScript(), loadComponentScript("modal"));
  assert.ok(loadModalScript().replace(/^(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/, "").startsWith("(function(){") && !loadModalScript().endsWith("\n"), "the script as it is (a leading comment such as // @ts-check is allowed), no trailing newline");
  assert.doesNotMatch(loadComponentCss("modal").replace(/\/\*[^]*?\*\//g, ""), /@import|url\s*\(|https?:\/\//i, "modal.css");
  const uiDir = join(base, "ui-modal-assets");
  mkdirSync(join(uiDir, "components", "modal"), { recursive: true });
  writeFileSync(join(uiDir, "components", "modal", "modal.js"), "(function(){})();\r\n\r\n");
  assert.equal(loadModalScript(uiDir), "(function(){})();");
  writeFileSync(join(uiDir, "components", "modal", "modal.js"), "var s = '</SCRIPT>';");
  assert.throws(() => loadModalScript(uiDir), (e) => e instanceof DesignAssetError && e.message.includes("</SCRIPT") && e.file.endsWith("modal.js"));
  writeFileSync(join(uiDir, "components", "modal", "modal.css"), "a{background:url(x.png)}");
  assert.throws(() => loadComponentCss("modal", uiDir), (e) => e instanceof DesignAssetError && e.message.includes("url(") && e.file.endsWith("modal.css"));
  for (const bad of ["../modal", "Modal", "1modal", "a/b", ""]) assert.throws(() => loadComponentScript(bad, uiDir), (e) => e instanceof DesignAssetError, bad);
  assert.throws(() => loadComponentScript("nope", uiDir), (e) => e instanceof DesignAssetError && /cannot read UI component script/.test(e.message));
});

test("S1: a page with a modal embeds modal.css verbatim once (after core.css, before any picker CSS) and modal.js once after the dialog script; core.css holds no .wlg-modal rule", () => {
  const html = built(plainDoc());
  assert.equal(count(html, loadComponentCss("modal")), 1);
  assert.equal(count(html, "/* ui component: modal.css */"), 1);
  assert.ok(html.indexOf(loadComponentCss("modal")) > html.indexOf("/* ui: core.css */"));
  assert.equal(count(html, loadModalScript()), 1, "the modal script once for two placements");
  assert.ok(html.indexOf("/* ui: dialog.js */") < html.indexOf(loadModalScript()));
  assert.equal(count(html, "<script>\n" + loadModalScript() + "\n</script>"), 1, "inlined as its own script block");
  assert.doesNotMatch(lf(readFileSync(join(UI_ASSET_DIR, "core.css"), "utf8")).replace(/\/\*[^]*?\*\//g, ""), /wlg-modal|data-wlg-modal-open/, "core.css (rules, comments aside) holds no Modal rule");
});

test("S1: a page with the Theme Picker and no modal still embeds modal.css (the picker dialog is built on .wlg-modal), before the picker CSS, and no modal script; a page with neither carries no modal rule", () => {
  const d = doc(FILES, ["n/note.json"]);
  writeFileSync(d.manifest, JSON.stringify({ title: "Picker page", themePicker: true, components: ["n/note.json"] }));
  const picker = built(d);
  assert.equal(count(picker, loadComponentCss("modal")), 1);
  assert.ok(picker.indexOf(loadComponentCss("modal")) < picker.indexOf("/* canonical design asset: theme-picker.css */"), "the shared rules come first");
  assert.equal(count(picker, loadModalScript()), 0, "no modal form script without a modal");
  assert.equal(count(picker, ".modal-host"), 1, "only the .modal-host hook of modal.css, no modal markup");
  assert.equal(count(picker, '<section class="modal-host">'), 0);
  const neither = built(doc(FILES, ["n/note.json"]));
  assert.equal(count(neither, "modal.css"), 0);
  assert.equal(count(neither.replace(/\/\*[^]*?\*\//g, ""), "wlg-modal"), 0);
  assert.equal(count(neither, ".modal-host"), 0);
});

test("S1: a missing relocated asset would be reported like any other read failure, never as a partial page (public surface unchanged)", () => {
  const help = spawnSync(process.execPath, [script, "--help"], { encoding: "utf8" });
  assert.equal(help.status, 0);
  assert.match(help.stdout, /^Usage: node packages\/generator\/cli\.mjs <manifest\.json> <output\.html>/);
  assert.equal(spawnSync(process.execPath, [script, "one"], { encoding: "utf8" }).status, 2);
});

test("S1: no Highlight.js stylesheet is embedded any more (intentional change: the token colours are the --syntax-* mapping of code.css); the code element keeps its hljs classes", needEngine, () => {
  const d = doc(FILES, ["n/note.json", "c/js.json", "c/js.json", "c/plain.json"]);
  const html = built(d, { WLG_HIGHLIGHT_JS_DIR: ENGINE });
  assert.equal(count(html, "Theme: Default"), 0, "the default theme is not shipped");
  assert.doesNotMatch(html, /#F3F3F3|code\.hljs|\n\.hljs \{|#880000|#697070/i);
  assert.match(html, /<code id="wlg-code-2" class="hljs language-javascript">/);
  assert.equal(count(html, "<script>"), 1, "the copy script");
});

// ---------- Browser: colours, behaviour preserved, no duplicate listeners ----------
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(b, file) {
  await b.send("Page.navigate", { url: pathToFileURL(file).href });
  for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
}
const css = (b, sel, prop) => b.evaluate(`getComputedStyle(document.querySelector(${JSON.stringify(sel)}))[${JSON.stringify(prop)}]`);
function session(t) {
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  return async () => { b = await launchBrowser({ browserPath }); await b.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); return b; };
}

test("S1 browser: Graphite Mono / Tinted defaults reach the page (paper plane, opaque note and code, muted label, glass modal)", browserSkip, async (t) => {
  const d = plainDoc();
  built(d);
  const b = await session(t)();
  await b.send("Emulation.setDeviceMetricsOverride", { width: 800, height: 600, deviceScaleFactor: 1, mobile: false });
  await open(b, d.out);
  assert.equal(await b.evaluate("performance.getEntriesByType('resource').length"), 0, "offline");
  assert.equal(await css(b, "body", "backgroundColor"), "rgb(18, 18, 18)", "--paper");
  assert.equal(await css(b, "body", "color"), "rgb(242, 242, 242)", "--ink");
  assert.equal(await css(b, "body", "margin"), "0px");
  assert.equal(await css(b, ".note", "backgroundColor"), "rgb(30, 30, 30)", "opaque --surface");
  assert.equal(await css(b, ".note", "borderLeftColor"), "rgb(232, 232, 232)", "--accent");
  assert.equal(await css(b, ".note-label", "color"), "rgb(184, 184, 184)", "muted semantic label");
  assert.equal(await css(b, ".wlg-code__bar > .wlg-label", "color"), "rgb(184, 184, 184)");
  assert.equal(await css(b, ".wlg-code pre", "backgroundColor"), "rgb(11, 11, 11)", "opaque --code");
  assert.equal(await css(b, ".wlg-code pre code", "color"), "rgb(242, 242, 242)");
  assert.equal(await css(b, ".wlg-code pre code", "fontFamily"), "ui-monospace, Consolas, monospace");
  assert.equal(await css(b, ".modal-host [data-wlg-modal-open]", "borderRadius"), "16px", "--radius-inner");
  assert.equal(await css(b, ".modal-dialog", "borderRadius"), "24px", "--radius-outer");
  assert.equal(await css(b, "main", "maxWidth"), "1200px", "--page-max plus both gutters, below 75rem");
  assert.equal(await b.evaluate("document.documentElement.classList.contains('wlg-js')"), true);
  await b.evaluate("document.querySelector('.modal-host [data-wlg-modal-open]').click()");
  await sleep(100);
  assert.equal(await b.evaluate("document.querySelector('dialog').open"), true);
  assert.equal(await css(b, "dialog", "position"), "fixed", "native top-layer centring");
  const r = JSON.parse(await b.evaluate("JSON.stringify(document.querySelector('dialog').getBoundingClientRect())"));
  // Adapted to the scroll lock (dialog contract): while a dialog is open the scrollbar space is kept (scrollbar-gutter) so the page does not shift; the dialog is centred in that layout width.
  const vw = await b.evaluate("document.documentElement.getBoundingClientRect().width"), vh = await b.evaluate("document.documentElement.clientHeight");
  assert.ok(r.left >= 0 && r.top >= 0 && r.right <= vw && r.bottom <= vh, "dialog inside viewport");
  assert.ok(Math.abs(r.left + r.right - vw) < 2 && Math.abs(r.top + r.bottom - vh) < 2, `centred ${JSON.stringify([r, vw, vh])}`);
  assert.notEqual(await css(b, "dialog", "backgroundColor"), "rgba(0, 0, 0, 0)", "dialog has its own fill");
});

test("S2 browser: copy writes the exact JSON source once per click; modal confirm and Enter run once; nothing is submitted", browserSkip, async (t) => {
  const d = plainDoc();
  built(d);
  const b = await session(t)();
  await open(b, d.out);
  await b.evaluate("window.__w=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__w.push(t);return Promise.resolve();}}});");
  await b.evaluate("document.querySelectorAll('.wlg-code__copy')[1].click()");
  await sleep(60);
  assert.deepEqual(JSON.parse(await b.evaluate("JSON.stringify(window.__w)")), [PLAIN], "exactly one write with the verbatim source");
  assert.equal(await b.evaluate("document.querySelectorAll('[data-wlg-copy-status]')[1].textContent"), "Copied");
  const href = await b.evaluate("location.href");
  await b.evaluate("document.querySelector('.modal-host [data-wlg-modal-open]').click()");
  await sleep(80);
  assert.equal(await b.evaluate("document.activeElement.id"), "modal-4-field", "focus enters the dialog");
  assert.equal(await b.evaluate("(()=>{const f=document.querySelector('.modal-form');const e=new Event('submit',{cancelable:true,bubbles:true});f.dispatchEvent(e);return e.defaultPrevented})()"), true, "form is never submitted");
  assert.equal(await b.evaluate("document.querySelector('.modal-error').textContent"), "Enter a value to continue.", "one validation pass, empty value");
  await b.evaluate("(()=>{const i=document.querySelector('.modal-input');i.value='Ada';document.querySelector('.modal-confirm').click();})()");
  await sleep(60);
  assert.equal(await b.evaluate("document.querySelector('.modal-result').textContent"), "Confirmed: Ada");
  assert.equal(await b.evaluate("document.querySelector('dialog').open"), false);
  assert.equal(await b.evaluate("document.activeElement.hasAttribute('data-wlg-modal-open')"), true, "focus returns to its trigger");
  assert.equal(await b.evaluate("location.href"), href, "no navigation");
  assert.equal(await b.evaluate("document.querySelectorAll('.modal-result')[1].textContent"), "", "the other placement is untouched");
});

test("S1 browser: token colours are the palette's --syntax-* values (reversal: they used to be Highlight.js's stock default theme); the surface and block chrome around them are canonical (--code)", { ...needEngine, ...(browserPath ? {} : browserSkip) }, async (t) => {
  const d = doc(FILES, ["c/js.json"]);
  built(d, { WLG_HIGHLIGHT_JS_DIR: ENGINE });
  const b = await session(t)();
  await open(b, d.out);
  // The expected colour is whatever the token resolves to in the browser, read through a probe element.
  const expected = "(()=>{const p=document.createElement('span');p.style.color='var(--syntax-string)';document.body.appendChild(p);return getComputedStyle(p).color})()";
  assert.equal(await css(b, ".hljs-string", "color"), await b.evaluate(expected), "strings use --syntax-string");
  assert.notEqual(await css(b, ".hljs-string", "color"), "rgb(136, 0, 0)", "not Highlight.js's #880000");
  assert.equal(await css(b, ".wlg-code pre", "backgroundColor"), "rgb(11, 11, 11)", "--code surface (graphite-mono), not Highlight.js #F3F3F3");
  assert.equal(await css(b, "code.hljs", "backgroundColor"), "rgba(0, 0, 0, 0)", "code paints no surface of its own");
  assert.equal(await css(b, ".wlg-code pre", "borderRadius"), "16px", "canonical block chrome");
  assert.equal(await css(b, ".wlg-code pre", "borderTopColor"), "rgb(74, 74, 74)", "--line");
});

test("S2 browser: the code and diagram examples render canonical, offline, with exact copy", existsSync(join(root, "examples", "code")) ? mixedSkip : { skip: "examples/ is not versioned yet" }, async (t) => {
  const b = await session(t)();
  const env = { WLG_HIGHLIGHT_JS_DIR: ENGINE };
  for (const ex of ["code", "diagram"]) {
    const out = join(base, `${ex}.html`);
    const r = gen(join(root, "examples", ex, "artifacts", "json", "page.json"), out, { ...env, WLG_MERMAID_DIR: MERMAID_DIR, WLG_MERMAID_BROWSER: MERMAID_BROWSER });
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout + r.stderr, "");
    // Every referenced component in document order: the manifest refs, then the refs inside each section.
    const read = (file) => JSON.parse(readFileSync(join(root, "examples", ex, "artifacts", "json", file), "utf8"));
    const leaves = read("page.json").components.map(read).flatMap((c) => c.type === "section" ? c.content.filter((x) => x.ref).map((x) => read(x.ref)) : [c]);
    const sources = leaves.filter((c) => c.type === "code").map((c) => c.source);
    await open(b, out);
    assert.equal(await b.evaluate("performance.getEntriesByType('resource').length"), 0, ex + " offline");
    assert.equal(await css(b, "body", "backgroundColor"), "rgb(18, 18, 18)", ex);
    assert.equal(await b.evaluate("document.querySelectorAll('.wlg-code').length"), sources.length);
    if (ex === "diagram") {
      assert.equal(await b.evaluate("document.querySelectorAll('figure.wlg-figure svg[role=img]').length"), leaves.filter((c) => c.type === "diagram").length, "the diagram is inline SVG");
      assert.equal(await b.evaluate("document.images.length"), 0, "and not an image");
      for (const side of ["Top", "Right", "Bottom", "Left"]) assert.equal(await css(b, "figure.wlg-figure", "margin" + side), "0px", "the shared Diagram figure margin is zero (" + side + ")");
      assert.equal(await css(b, ".wlg-figure__art", "backgroundColor"), "rgb(11, 11, 11)", "the figure surface is --code (graphite-mono), not a white slab");
      assert.equal(await css(b, ".wlg-figure__art svg text", "fill"), "rgb(242, 242, 242)", "diagram text is --ink");
    }
    await b.evaluate("window.__w=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__w.push(t);return Promise.resolve();}}});document.querySelectorAll('.wlg-code__copy').forEach(x=>x.click())");
    await sleep(80);
    assert.deepEqual(JSON.parse(await b.evaluate("JSON.stringify(window.__w)")), sources, ex + ": one exact write per block");
  }
});

test("D50: UI_SCRIPT_FILES keeps the shared scripts' lookup keys; the dialog and copy allowlists only select names from it", () => {
  assert.deepEqual({ ...UI_SCRIPT_FILES }, { "dialog.js": "dialog.js", "copy.js": "components/code/code.js" });
  assert.ok(Object.isFrozen(UI_SCRIPT_FILES));
  for (const name of [...OPTIONAL_DIALOG_ASSETS, ...OPTIONAL_COPY_ASSETS]) assert.ok(Object.hasOwn(UI_SCRIPT_FILES, name), `${name} is defined in the table`);
  assert.deepEqual([...OPTIONAL_DIALOG_ASSETS, ...OPTIONAL_COPY_ASSETS].sort(), Object.keys(UI_SCRIPT_FILES).sort(), "every table name belongs to exactly one allowlist");
  const embedded = { "dialog.js": loadDialogAssets().js[0], "copy.js": loadCopyAssets().js[0] };
  for (const [name, path] of Object.entries(UI_SCRIPT_FILES)) {
    assert.equal(embedded[name].name, name);
    const text = readFileSync(join(UI_ASSET_DIR, path), "utf8").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    assert.equal(embedded[name].js, text, `${name} is read from ${path}`);
  }
});

// ---------- Dialog contract: the shared dialog script is a deliberate, explicit generator input (reverses "the generator does not embed components.js") ----------
test("dialog loader accepts no header and rejects closing tags in comments", () => {
  const dir = join(base, "dialog-no-header");
  mkdirSync(dir);
  writeFileSync(join(dir, "dialog.js"), "(function(){})();\r\n");
  assert.deepEqual(loadDialogAssets(dir).js, [{ name: "dialog.js", js: "(function(){})();" }]);
  writeFileSync(join(dir, "dialog.js"), "/* </SCRIPT> */\n(function(){})();");
  assert.throws(() => loadDialogAssets(dir), (e) => e instanceof DesignAssetError && e.message === 'optional design asset contains "</SCRIPT", which would break out of the embedded script');
});
test("dialog allowlist: exactly packages/ui/dialog.js (ui root), read only from the ui directory, with the same offline check as every optional script; components.js stays out", () => {
  assert.deepEqual([...OPTIONAL_DIALOG_ASSETS], ["dialog.js"]);
  assert.deepEqual([...CANONICAL_DESIGN_ASSETS], ["core.css"], "the canonical allowlist is core.css alone (components.css merged into it, K3)");
  const dir = join(base, "dialog-assets");
  mkdirSync(dir);
  writeFileSync(join(dir, "dialog.js"), "/* CONTRACT header */\r\n(function(){})();\r\n");
  writeFileSync(join(dir, "components.js"), "throw new Error('never read')");
  const ok = loadDialogAssets(dir);
  assert.deepEqual(ok.css, []);
  assert.deepEqual(ok.js, [{ name: "dialog.js", js: "/* CONTRACT header */\n(function(){})();" }]);
  writeFileSync(join(dir, "dialog.js"), "(function(){})();\r\n\r\n");
  assert.deepEqual(loadDialogAssets(dir).js, [{ name: "dialog.js", js: "(function(){})();" }]);
  writeFileSync(join(dir, "dialog.js"), "/* </SCRIPT> */\n(function(){})();");
  assert.throws(() => loadDialogAssets(dir), (e) => e instanceof DesignAssetError && e.message.includes("</SCRIPT") && e.file.endsWith("dialog.js"));
  writeFileSync(join(dir, "dialog.js"), "var s = '</script>';");
  assert.throws(() => loadDialogAssets(dir), (e) => e instanceof DesignAssetError && e.message.includes("</script") && e.file.endsWith("dialog.js"));
  assert.throws(() => loadDialogAssets(join(base, "missing")), (e) => e instanceof DesignAssetError && /cannot read optional design asset/.test(e.message));
  assert.doesNotMatch(loadDialogAssets().js[0].js, /<\/script/i, "the real file is offline-safe");
});

test("dialog script is embedded once verbatim, first among the page scripts of a modal page; pages without any dialog never get it", () => {
  const source = lf(readFileSync(join(UI_ASSET_DIR, "dialog.js"), "utf8")).replace(/\n+$/, "");
  const header = source.slice(0, source.indexOf("*/") + 2);
  assert.match(header, /^(?:\/\/[^\n]*\n)*\/\*[^]*CONTRACT[^]*Not here[^]*\*\/$/, "the source keeps the documentation (a leading // @ts-check line is allowed)");
  const html = built(plainDoc());
  assert.equal(count(html, source), 1, "the normalized source once, for two modal placements");
  assert.doesNotMatch(html.slice(html.indexOf("/* ui: dialog.js */")).split("</script>")[0], /<\/script/i);
  assert.ok(html.indexOf("/* ui: dialog.js */") < html.indexOf('querySelectorAll(".modal-host")'), "before the modal form script");
  for (const files of [["n/note.json"], ["n/note.json", "c/plain.json"]]) {
    const h = built(doc(FILES, files));
    assert.doesNotMatch(h, /WLGDialog|dialog\.js|wlg-dialog/, `no dialog script for ${files}`);
  }
});
