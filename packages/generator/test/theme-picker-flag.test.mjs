// Product contracts for the opt-in manifest flag `themePicker`. Run: node --test packages/generator/test/theme-picker-flag.test.mjs
// Published-example checks: examples/test/theme-picker-results.test.mjs. Browser checks: packages/generator/test/theme-picker-flag.browser.test.mjs.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CANONICAL_DESIGN_ASSETS, OPTIONAL_PICKER_ASSETS, loadPickerAssets, DesignAssetError, DESIGN_ASSET_DIR, UI_ASSET_DIR } from "../design-assets.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "theme-picker-flag-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

// ---------- Fixture: Note + plaintext Code + Modal(Form), run through the PUBLIC generator command ----------
const SOURCE = "node packages/generator/cli.mjs page.json out.html\n";
let n = 0;
function doc(base, page = {}) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  for (const d of ["notes", "code", "modals", "forms"]) mkdirSync(join(json, d), { recursive: true });
  mkdirSync(join(root, "out"));
  const files = {
    "notes/tip.json": { type: "note", kind: "tip", label: "Tip", body: "Pick a theme with the button in the header." },
    "code/run.json": { type: "code", language: "plaintext", source: SOURCE },
    "modals/name.json": { type: "modal", title: "Display name", triggerLabel: "Set name", body: { ref: "forms/display-name.json" } },
    "forms/display-name.json": { type: "form", field: { label: "Name" } },
    "page.json": { title: "Picker <flag> & \"page\"", components: ["notes/tip.json", "code/run.json", "modals/name.json"], ...page },
  };
  for (const [name, v] of Object.entries(files)) writeFileSync(join(json, name), JSON.stringify(v));
  return { root, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
function clean(env = {}) {
  const e = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete e[k];
  return { ...e, ...env };
}
const run = (d, env) => spawnSync(process.execPath, [script, d.manifest, d.out], { encoding: "utf8", env: clean(env) });
function generate(base, page, env) {
  const d = doc(base, page);
  const r = run(d, env);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "");
  return { ...d, html: readFileSync(d.out, "utf8") };
}
const flaggedDocument = (base) => generate(base, { themePicker: true });

// ---------- Schema ----------
test("schema: a non-boolean themePicker is [schema] naming the field and type; prior output stays byte-identical", () => {
  for (const bad of ["yes", 1, null, "true", {}]) {
    const d = doc(base, { themePicker: bad });
    const PRIOR = Buffer.from("PRIOR\u00e9\r\n\x00");
    writeFileSync(d.out, PRIOR);
    const r = run(d);
    assert.equal(r.status, 1, r.stderr);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /^error \[schema\] .*page\.json/);
    assert.ok(r.stderr.includes("/themePicker: must be boolean"), r.stderr);
    assert.ok(readFileSync(d.out).equals(PRIOR));
    assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
  }
});

// ---------- Flagless output ----------
const PICKER_TRACES = [/tp-bar/, /theme-dialog/, /data-theme-picker/, /canonical design asset: (glass-effects|theme-picker)\.css/, /design asset: (glass-effects|theme-picker)\.js/];
test("without the flag (absent or false) the output is identical and carries no picker markup, CSS or script", () => {
  const absent = generate(base, {});
  const off = generate(base, { themePicker: false });
  assert.equal(off.html, absent.html);
  for (const re of PICKER_TRACES) assert.doesNotMatch(absent.html, re);
  assert.deepEqual([...CANONICAL_DESIGN_ASSETS], ["core.css"], "the canonical allowlist is core.css alone (components.css merged into it, K3)");
  assert.deepEqual([...OPTIONAL_PICKER_ASSETS], ["glass-effects.css", "theme-picker.css", "glass-effects.js", "theme-picker.js"]);
  assert.ok(!OPTIONAL_PICKER_ASSETS.includes("components.js") && !CANONICAL_DESIGN_ASSETS.includes("components.js"));
});

// ---------- Flagged output ----------
test("picker works offline from a product runtime without design/", () => {
  const runtime = join(base, "product-runtime");
  for (const name of ["generator", "ui"]) {
    cpSync(join(repo, "packages", name), join(runtime, "packages", name), {
      recursive: true,
      filter: (path) => !["node_modules", "dist"].includes(path.split(/[\\/]/).at(-1)),
    });
  }
  assert.equal(existsSync(join(runtime, "design")), false);
  const invoke = (d) => spawnSync(process.execPath, [join(runtime, "packages", "generator", "cli.mjs"), d.manifest, d.out], { encoding: "utf8", env: clean() });
  const build = (page) => {
    const d = doc(base, page);
    const r = invoke(d);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(r.stdout, "");
    assert.equal(r.stderr, "");
    return readFileSync(d.out, "utf8");
  };
  const absent = build({});
  assert.equal(build({ themePicker: false }), absent);
  for (const re of PICKER_TRACES) assert.doesNotMatch(absent, re);

  const invalid = doc(base, { themePicker: "yes" });
  const prior = Buffer.from("PRIOR\u00e9\r\n\x00");
  writeFileSync(invalid.out, prior);
  const rejected = invoke(invalid);
  assert.equal(rejected.status, 1);
  assert.equal(rejected.stdout, "");
  assert.match(rejected.stderr, /^error \[schema\] .*page\.json/);
  assert.ok(rejected.stderr.includes("/themePicker: must be boolean"));
  assert.deepEqual(readFileSync(invalid.out), prior);
  assert.deepEqual(readdirSync(dirname(invalid.out)), ["document.html"]);

  const html = build({ themePicker: true });
  assert.match(html, /data-theme-picker/);
  assert.match(html, /<dialog id="theme-dialog"/);
  assert.equal((html.match(/<label class="tp-card"/g) || []).length, 16);
  assert.ok(!/<link |<img |<iframe |<script[^>]* src=/i.test(html));
  assert.ok(!/@import|url\s*\(|https?:\/\//i.test(html.replace(/\/\*[^]*?\*\//g, "")));
  assert.equal(build({ themePicker: true }), html);
});

test("with the flag the page embeds only the picker assets and the exported markup; nothing else from design/", () => {
  const { html } = flaggedDocument(base);
  const text = (f) => readFileSync(join(DESIGN_ASSET_DIR, f), "utf8").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  for (const f of OPTIONAL_PICKER_ASSETS.filter((x) => x.endsWith(".css"))) assert.ok(html.includes(`/* canonical design asset: ${f} */`), f);
  for (const f of OPTIONAL_PICKER_ASSETS.filter((x) => x.endsWith(".js"))) assert.ok(html.includes(`/* design asset: ${f} */`), f);
  for (const f of OPTIONAL_PICKER_ASSETS) {
    const component = f.startsWith('theme-picker.') ? 'theme-picker' : 'glass-effects';
    const asset = readFileSync(join(UI_ASSET_DIR, 'components', component, f), 'utf8').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    assert.ok(html.includes(asset), `${f} is embedded verbatim`);
  }
  for (const f of ["patterns.css", "data-border.css", "data-border.js"]) {
    assert.ok(!html.includes(text(f).slice(0, 400)), `${f} is not embedded`);
  }
  for (const f of ["page-index.css", "page-index.js"]) {
    const ui = readFileSync(join(UI_ASSET_DIR, "components", "page-index", f), "utf8").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    assert.ok(!html.includes(ui.slice(0, 400)), `${f} is not embedded without the index flag`);
  }
  assert.ok(!/data-wlg-modal-form|initModals/.test(html), "components.js is not shipped");
  assert.match(html, /<body class="wlg-page">\n<header class="tp-bar wlg-glass" data-glass-fx>\n<p class="tp-bar__title">Picker &lt;flag&gt; &amp; &quot;page&quot;<\/p>/);
  assert.equal((html.match(/<dialog /g) || []).length, 2, "the document modal and the picker");
  assert.equal((html.match(/<label class="tp-card"/g) || []).length, 16);
  assert.equal((html.match(/<label class="tp-finish"/g) || []).length, 2);
  assert.match(html, /<dialog id="theme-dialog" class="wlg-modal wlg-glass tp-dialog"/);
  assert.equal((html.match(/<script>/g) || []).length, 5, "copy, document modal, glass-effects, theme-picker, picker adapter");
  assert.ok(!/<link |<img |<iframe |<script[^>]* src=/i.test(html));
  assert.ok(!/@import|url\s*\(|https?:\/\//i.test(html.replace(/\/\*[^]*?\*\//g, "")), "no loadable reference");
  assert.equal(generate(base, { themePicker: true }).html, html, "deterministic");
});

test("the UI Picker assets enforce the same offline checks as the canonical stylesheet", async () => {
  const uiDir = join(base, "ui");
  const component = (f) => f.startsWith("theme-picker.") ? "theme-picker" : "glass-effects";
  const file = (root, f) => join(root, "components", component(f), f);
  for (const name of ["theme-picker", "glass-effects"]) cpSync(join(UI_ASSET_DIR, "components", name), join(uiDir, "components", name), { recursive: true });
  cpSync(join(UI_ASSET_DIR, "labels.mts"), join(uiDir, "labels.mts"));
  const real = (f) => readFileSync(file(UI_ASSET_DIR, f), "utf8");
  const seed = (override = {}) => {
    for (const f of OPTIONAL_PICKER_ASSETS) writeFileSync(file(uiDir, f), override[f] ?? real(f));
  };
  seed();
  const ok = await loadPickerAssets(uiDir);
  assert.deepEqual(ok.css.map((a) => a.name), ["glass-effects.css", "theme-picker.css"]);
  assert.deepEqual(ok.js.map((a) => a.name), ["glass-effects.js", "theme-picker.js"]);
  assert.match(ok.markup("T"), /^<header class="tp-bar/);
  const cases = [
    ...["theme-picker.css", "glass-effects.css"].flatMap((f) => ["@import 'x.css';", ".a{background:url(x.png)}", ".a{content:'http://x'}", "</style><script>", "<!-- x"].map((b) => [{ [f]: real(f) + "\n" + b }, f, b])),
    ...["theme-picker.js", "glass-effects.js"].map((f) => [{ [f]: real(f) + "\n/* </script> */" }, f, "</script"]),
  ];
  for (const [override, f, bad] of cases) {
    seed(override);
    await assert.rejects(loadPickerAssets(uiDir), (e) => {
      assert.ok(e instanceof DesignAssetError, String(e));
      assert.ok(e.file.endsWith(f), e.file);
      assert.match(e.message, /contains/);
      return true;
    }, `${f} with ${bad}`);
  }
  // a comment mentioning url( is not a load, exactly like the canonical check
  seed({ "theme-picker.css": real("theme-picker.css") + "\n/* url(x) @import http://x */" });
  await loadPickerAssets(uiDir);
});

// ---------- Docs and help ----------