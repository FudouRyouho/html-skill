// Generated code block contract (docs/decisions.md, "Code block contract" and "Syntax colours"): canonical markup and hooks, per-placement ids,
// human label from the fixed map, accessible names, ONE shared copy script (explicit allowlist), no Highlight.js colours shipped.
// Structural tests always run; the highlighted ones need WLG_HIGHLIGHT_JS_DIR (11.12.0). Browser checks of the same contract: packages/generator/test/code-block.browser.test.mjs.
// Run: node --test packages/generator/test/code-block-contract.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { CANONICAL_DESIGN_ASSETS, OPTIONAL_COPY_ASSETS, OPTIONAL_DIALOG_ASSETS, UI_ASSET_DIR, DesignAssetError, loadCopyAssets } from "../design-assets.mjs";
import { HIGHLIGHT_DIR } from "./support/engines.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const script = join(here, "..", "cli.mjs");
const lf = (s) => s.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
const count = (s, needle) => s.split(needle).length - 1;
const stripStyle = (html) => html.replace(/<style>[^]*?<[/]style>/, "");
const styleOf = (html) => html.match(/<style>[^]*?<[/]style>/)[0];
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "gen-code-block-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const ENGINE = HIGHLIGHT_DIR;
const hasEngine = (() => { try { return JSON.parse(readFileSync(join(ENGINE, "node_modules", "highlight.js", "package.json"), "utf8")).version === "11.12.0"; } catch { return false; } })();
const needEngine = hasEngine ? {} : { skip: "highlight.js@11.12.0 is not installed (the generator's own install, or WLG_HIGHLIGHT_JS_DIR)" };

let n = 0;
function build(files, components) {
  const dir = join(base, `d${n++}`);
  const json = join(dir, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(dir, "out"));
  for (const [name, v] of Object.entries({ ...files, "page.json": { title: "Code <page>", components } })) {
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), JSON.stringify(v));
  }
  const out = join(dir, "out", "document.html");
  const env = { ...process.env }; if (!hasEngine) delete env.WLG_HIGHLIGHT_JS_DIR;
  const r = spawnSync(process.execPath, [script, join(json, "page.json"), out], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return readFileSync(out, "utf8");
}
const PLAIN = "plain <b> & \"q\"\r\nline2\r\n";
const FILES = {
  "n/note.json": { type: "note", label: "Heads up", body: "Body" },
  "c/plain.json": { type: "code", language: "plaintext", source: PLAIN },
  "c/ts.json": { type: "code", language: "typescript", source: "const a: number = 1; // c\n" },
  "c/sh.json": { type: "code", language: "bash", source: "echo hi\n" },
  "c/diff.json": { type: "code", language: "diff", source: "@@ -1 +1 @@\n-old\n+new\n" },
  "c/ini.json": { type: "code", language: "ini", source: "[a]\nb=1\n" },
};

// ---------- the copy allowlist ----------
test("copy loader accepts no header and rejects closing tags in comments", () => {
  const dir = join(base, "copy-no-header");
  mkdirSync(join(dir, "components", "code"), { recursive: true });
  const codeJs = join(dir, "components", "code", "code.js");
  writeFileSync(codeJs, "/* </SCRIPT> */\n(function(){})();");
  assert.throws(() => loadCopyAssets(dir), (e) => e instanceof DesignAssetError && e.file === codeJs && e.message.includes("</SCRIPT"));
  writeFileSync(codeJs, "(function(){})();\r\n");
  assert.deepEqual(loadCopyAssets(dir).js, [{ name: "copy.js", js: "(function(){})();" }]);
});

test("copy allowlist: exactly the Code component script (packages/ui/components/code/code.js, embed name copy.js), read only from the ui directory, with the same offline check as dialog.js", () => {
  assert.deepEqual([...OPTIONAL_COPY_ASSETS], ["copy.js"]);
  assert.deepEqual([...CANONICAL_DESIGN_ASSETS], ["core.css"], "the canonical allowlist is core.css alone (components.css merged into it, K3)");
  assert.deepEqual([...OPTIONAL_DIALOG_ASSETS], ["dialog.js"], "the dialog allowlist is unchanged");
  const dir = join(base, "copy-assets");
  mkdirSync(join(dir, "components", "code"), { recursive: true });
  const codeJs = join(dir, "components", "code", "code.js");
  writeFileSync(join(dir, "copy.js"), "throw new Error('never read: the copy script is not read from the root')");
  writeFileSync(codeJs, "/* CONTRACT header */\r\n(function(){})();\r\n");
  writeFileSync(join(dir, "components.js"), "throw new Error('never read')");
  const ok = loadCopyAssets(dir);
  assert.deepEqual(ok.css, []);
  assert.deepEqual(ok.js, [{ name: "copy.js", js: "/* CONTRACT header */\n(function(){})();" }], "LF line endings, one block, header retained");
  writeFileSync(codeJs, "var s = '</script>';");
  assert.throws(() => loadCopyAssets(dir), (e) => e instanceof DesignAssetError && e.message.includes("</script") && e.file === codeJs);
  assert.throws(() => loadCopyAssets(join(base, "missing")), (e) => e instanceof DesignAssetError && /cannot read optional design asset/.test(e.message));
  assert.doesNotMatch(loadCopyAssets().js[0].js, /<\/script/i, "the real file is offline-safe");
});

// ---------- markup ----------
test("markup: canonical classes and hooks, per-placement ids, label always shown, accessible names, only code-source stays generator-only", () => {
  const html = build(FILES, ["c/plain.json", "n/note.json", "c/plain.json"]);
  const body = stripStyle(html);
  for (const [i, id] of [[1, 1], [2, 3]]) {
    const block = `<div class="wlg-code"><div class="wlg-code__bar"><span class="wlg-label">Plain text</span><button type="button" class="wlg-button wlg-code__copy" data-wlg-copy="#wlg-code-${id}" aria-label="Copy Plain text">Copy</button><span class="wlg-label" role="status" data-wlg-copy-status></span></div><pre tabindex="0" role="group" aria-label="Plain text"><code id="wlg-code-${id}" class="language-plaintext">`;
    assert.ok(body.includes(block), `block ${i}`);
  }
  assert.equal(count(body, 'class="wlg-code"'), 2);
  assert.doesNotMatch(body.replace(/<script>[^]*?<\/script>/g, ""), /code-block|code-bar|code-lang|code-copy|code-status|aria-live|\shidden[\s>]/, "the duplicate hooks, the hidden attribute and the redundant aria-live are gone");
  assert.equal(count(body, '<script type="application/json" class="code-source">'), 2, "the JSON payload stays (exact copy source)");
  const ids = [...body.matchAll(/\sid="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "unique ids");
  for (const m of body.replace(/<script>[^]*?<\/script>/g, "").matchAll(/data-wlg-copy="#([^"]+)"/g)) assert.ok(ids.includes(m[1]), `${m[0]} points at an existing id`);
  assert.doesNotMatch(body, /aria-labelledby/, "the names are aria-label (measured: aria-labelledby on the label gives the UPPERCASE text-transform name)");
});

test("copy script: embedded once with comments, only on a page with a code block; the old inline COPY_SCRIPT is gone", () => {
  const source = lf(readFileSync(join(UI_ASSET_DIR, "components", "code", "code.js"), "utf8"));
  const header = source.slice(0, source.indexOf("*/") + 2);
  assert.match(header, /^(?:\/\/[^\n]*\n)*\/\*[^]*CONTRACT[^]*Payload[^]*\*\/$/);   // a leading `// @ts-check` line is allowed
  const html = build(FILES, ["c/plain.json", "c/plain.json"]);
  assert.equal(count(html, source), 1, "the normalized script, once for two placements");
  assert.equal(count(html, "/* ui component: code.js */"), 1);
  assert.doesNotMatch(html, /querySelectorAll\("\.code-block"\)|code-copy|code-status/, "no second copy implementation");
  assert.equal(count(html, "<script>"), 1, "plaintext-only: the copy script only");
  const none = build(FILES, ["n/note.json"]);
  assert.doesNotMatch(none, /<script|WLGCopy|data-wlg-copy/, "no code block, no copy script");
  const adapter = styleOf(none).replace(/\/\* ui: core\.css \*\/[^]*?(?=\n\/\* canonical design asset:|\n\/\* ui component:)/, "");
  assert.doesNotMatch(adapter, /hljs|code-source|wlg-code/, "no code rule when the page has no code block");
  assert.doesNotMatch(styleOf(none), /ui component: code\.css/, "no code block, no code.css");
});

test("a page with code and a modal embeds each shared script once: dialog, copy and the modal form script", () => {
  const html = build({ ...FILES, "f/form.json": { type: "form", field: { label: "Name" } }, "m/a.json": { type: "modal", title: "T", triggerLabel: "Open", body: { ref: "f/form.json" } } }, ["c/plain.json", "m/a.json"]);
  assert.equal(count(html, "/* ui component: code.js */"), 1);
  assert.equal(count(html, "/* ui: dialog.js */"), 1);
  assert.equal(count(html, "<script>"), 3);
});

// ---------- highlighting: tokens, not Highlight.js colours ----------
test("no Highlight.js stylesheet ships: a highlighted page's style is the canonical assets plus the adapter only, with no colour literal from default.css", needEngine, () => {
  const html = build(FILES, ["c/ts.json", "c/diff.json", "c/plain.json"]);
  const style = styleOf(html);
  assert.doesNotMatch(style, /Theme: Default|Highlight\.js 11|#880000|#697070|#ab5656|#397300|#695\b|#1f7199|#38a\b|#444a?\b|#F3F3F3/i);
  const components = style.slice(style.indexOf("/* ui: core.css */"), style.indexOf("/* ui component: code.css */"));
  assert.ok(components.includes("/* ui: core.css */") && !components.includes("/* ui component:"), "core.css (tokens and base rules) comes first, then the ui code.css block");
  assert.doesNotMatch(components, /hljs|wlg-code__/, "core.css holds no Code rule (they live in packages/ui/components/code/code.css)");
  const outside = style.replace(/\/\* ui: core\.css \*\/[^]*?(?=\n\/\* canonical design asset:|\n\/\* ui component:)/, "").replace(/\n\/\* ui component: code\.css \*\/[^]*?(?=\n\/\* ui component: document\.css)/, "");
  assert.equal(count(style, "/* ui component: code.css */"), 1, "code.css once");
  assert.doesNotMatch(outside, /hljs/, "no .hljs rule beyond the code.css mapping");
  assert.match(style, /\.wlg-code[^{]*\.hljs-keyword[^{]*\{[^}]*var\(--syntax-keyword\)/);
  assert.match(html, /<code id="wlg-code-1" class="hljs language-typescript">/);
});

test("labels: highlighted blocks show the human label from the map, the button is named after it; unknown keys fall back", needEngine, () => {
  const html = build(FILES, ["c/ts.json", "c/sh.json", "c/diff.json", "c/ini.json"]);
  for (const [i, label] of [[1, "TypeScript"], [2, "Shell"], [3, "Diff"], [4, "Ini"]]) {
    assert.match(html, new RegExp(`<span class="wlg-label">${label}</span><button type="button" class="wlg-button wlg-code__copy" data-wlg-copy="#wlg-code-${i}" aria-label="Copy ${label}">Copy</button>`), label);
    assert.match(html, new RegExp(`<pre tabindex="0" role="group" aria-label="${label}">`));
  }
});

test("diff: the Highlight.js addition/deletion spans keep their leading +/- (the non-colour cue) in the visible text", needEngine, () => {
  const html = build(FILES, ["c/diff.json"]);
  assert.match(html, /<span class="hljs-deletion">-old<\/span>/);
  assert.match(html, /<span class="hljs-addition">\+new<\/span>/);
});
