// Generated code blocks in a real browser (docs/decisions.md, "Code block contract" and "Syntax colours"): token colours equal the palette's --syntax-* values for TypeScript,
// JSON, shell and DIFF samples; contrast on the rendered block background in all 16 palettes; the accessibility tree names the block and the button; the shared copy script
// copies the exact JSON payload (CR LF kept), says "Copied" on button and status and reverts after 1.8 s. Needs highlight.js 11.12.0 (WLG_HIGHLIGHT_JS_DIR) and Edge/Chrome.
// Scratch (generated page, browser profile) is in the OS temp directory. Run: node --test packages/generator/test/code-block.browser.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { browser, launch, load, sleep } from "./support/browser-page.mjs";
import { paletteOptions } from "../../ui/themes/resolve.mjs";
import { HIGHLIGHT_DIR } from "./support/engines.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const ENGINE = HIGHLIGHT_DIR;
const hasEngine = (() => { try { return JSON.parse(readFileSync(join(ENGINE, "node_modules", "highlight.js", "package.json"), "utf8")).version === "11.12.0"; } catch { return false; } })();
const skip = hasEngine ? (browser ? false : "no Edge/Chrome found (set CHROME_PATH)") : "highlight.js@11.12.0 is not installed (the generator's own install, or WLG_HIGHLIGHT_JS_DIR)";

const SOURCES = {
  ts: { language: "typescript", source: "import type { Handler } from \"./types\";\r\n// note\r\nexport async function load<T extends object>(url: string, limit = 2): Promise<Event<T>[]> {\r\n  return [] as Event<T>[];\r\n}\r\n" },
  json: { language: "json", source: "{\"events\": [\"evt_01\", 2, true, null], \"next\": {\"cursor\": \"sample_2\"}}\r\n" },
  sh: { language: "bash", source: "# install\r\ncurl --silent --get \"https://example.test/events\" | jq '.events[]' && echo \"done $HOME\"\r\n" },
  diff: { language: "diff", source: "--- a/x.ts\n+++ b/x.ts\n@@ -1,2 +1,2 @@\n-const a = 1;\n+const a = 2;\n context\n" },
  plain: { language: "plaintext", source: "plain <b> & text\r\nline two\r\n" },
};
let base, out, pickerOut;
before(() => {
  base = mkdtempSync(join(tmpdir(), "wlg-code-block-"));
  if (skip) return;
  const json = join(base, "artifacts", "json");
  mkdirSync(join(json, "c"), { recursive: true });
  for (const [k, v] of Object.entries(SOURCES)) writeFileSync(join(json, "c", `${k}.json`), JSON.stringify({ type: "code", ...v }));
  const page = { title: "Code", components: Object.keys(SOURCES).map((k) => `c/${k}.json`) };
  out = join(base, "document.html");
  pickerOut = join(base, "picker.html");
  for (const [file, themePicker] of [[out, false], [pickerOut, true]]) {
    writeFileSync(join(json, "page.json"), JSON.stringify({ ...page, themePicker }));
    const r = spawnSync(process.execPath, [join(repo, "packages", "generator", "cli.mjs"), join(json, "page.json"), file], { encoding: "utf8", env: { ...process.env, WLG_HIGHLIGHT_JS_DIR: ENGINE } });
    assert.equal(r.status, 0, r.stderr);
  }
});
after(() => { rmSync(base, { recursive: true, force: true }); });

const ROLE_OF = [
  [".hljs-keyword", "keyword"], [".hljs-string", "string"], [".hljs-number", "number"], [".hljs-title.function_", "function"], [".hljs-title.class_", "type"], [".hljs-built_in", "type"],
  [".hljs-attr", "property"], [".hljs-meta", "tag"], [".hljs-addition", "diff-add"], [".hljs-deletion", "diff-del"], [".hljs-comment", "comment"],
];
const PROBE = `(() => {
  const roleOf = ${JSON.stringify(ROLE_OF)};
  const colour = css => { const p = document.createElement('i'); p.style.color = css; document.body.append(p); const c = getComputedStyle(p).color; p.remove(); return c; };
  const expected = r => colour(r === 'comment' ? 'var(--syntax-comment, var(--muted))' : 'var(--syntax-' + r + ')');
  const out = { checks: [], roles: {}, bg: getComputedStyle(document.querySelector('.wlg-code pre')).backgroundColor, perBlock: {} };
  document.querySelectorAll('.wlg-code').forEach(block => {
    const lang = block.querySelector('code').className;
    let n = 0;
    for (const [sel, role] of roleOf) for (const e of block.querySelectorAll(sel)) { n++; out.checks.push({ lang, sel, role, actual: getComputedStyle(e).color, expected: expected(role) }); out.roles[role] = expected(role); }
    out.perBlock[lang] = n;
  });
  return JSON.stringify(out);
})()`;
const lum = (c) => { const v = c.match(/[\d.]+/g).slice(0, 3).map((n) => { n /= 255; return n <= 0.03928 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; }); return 0.2126 * v[0] + 0.7152 * v[1] + 0.0722 * v[2]; };
const ratio = (a, b) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05); };

test("generated TypeScript, JSON, shell and DIFF blocks: token colours equal the palette's --syntax-* in four palettes, and change with data-theme", { skip, timeout: 120000 }, async () => {
  const b = await launch();
  try {
    await load(b, pathToFileURL(pickerOut).href, { width: 1000, height: 900 });
    const seen = {};
    for (const theme of ["graphite-mono", "violet-haven", "rose-cream", "neon-district"]) {
      await b.evaluate(`document.documentElement.setAttribute('data-theme', '${theme}')`);
      const m = JSON.parse(await b.evaluate(PROBE));
      for (const lang of ["language-typescript", "language-json", "language-bash", "language-diff"]) assert.ok(Object.keys(m.perBlock).some((k) => k.includes(lang)) && Object.entries(m.perBlock).find(([k]) => k.includes(lang))[1] >= 2, `${theme}: ${lang} has mapped tokens`);
      for (const c of m.checks) assert.equal(c.actual, c.expected, `${theme}: ${c.lang} ${c.sel} is --syntax-${c.role}`);
      seen[theme] = m.roles;
    }
    assert.notEqual(seen["violet-haven"].keyword, seen["rose-cream"].keyword);
    assert.notEqual(seen["graphite-mono"].string, seen["neon-district"].string);
  } finally { await b.cleanup(); }
});

test("generated page: in all 16 palettes every mapped colour reaches 4.5:1 on the rendered pre background and diff add/remove differ", { skip, timeout: 180000 }, async (t) => {
  const ids = paletteOptions().map((p) => p.id);
  assert.equal(ids.length, 16);
  const b = await launch();
  try {
    await load(b, pathToFileURL(pickerOut).href, { width: 1000, height: 900 });
    let worst = { r: 99 }, minDist = 999;
    for (const theme of ids) {
      await b.evaluate(`document.documentElement.setAttribute('data-theme', '${theme}')`);
      const m = JSON.parse(await b.evaluate(PROBE));
      for (const c of m.checks) assert.equal(c.actual, c.expected, `${theme}: ${c.sel}`);
      for (const [role, col] of Object.entries(m.roles)) { const r = ratio(col, m.bg); if (r < worst.r) worst = { r, theme, role }; assert.ok(r >= 4.5, `${theme}: --syntax-${role} ${col} on ${m.bg} is ${r.toFixed(2)}:1`); }
      const [x, y] = [m.roles["diff-add"], m.roles["diff-del"]].map((c) => c.match(/[\d.]+/g).slice(0, 3).map(Number));
      const dist = Math.hypot(x[0] - y[0], x[1] - y[1], x[2] - y[2]);
      minDist = Math.min(minDist, dist);
      assert.ok(dist > 40, `${theme}: diff add/remove apart (${dist.toFixed(1)})`);
    }
    t.diagnostic(`MEASURED over 16 palettes (generated page): lowest contrast ${worst.r.toFixed(2)}:1 (${worst.theme}, ${worst.role}); smallest diff add/remove RGB distance ${minDist.toFixed(1)} of 441`);
  } finally { await b.cleanup(); }
});

test("accessibility tree (Edge): each block is a group named by its label, each button is 'Copy <label>', and the blocks add no landmark", { skip, timeout: 60000 }, async () => {
  const b = await launch();
  try {
    await load(b, pathToFileURL(out).href, { width: 1000, height: 900 });
    await b.send("Accessibility.enable");
    const { nodes } = await b.send("Accessibility.getFullAXTree");
    const live = nodes.filter((n) => !n.ignored);
    const named = (role) => live.filter((n) => n.role?.value === role).map((n) => n.name?.value);
    assert.deepEqual(named("group"), ["TypeScript", "JSON", "Shell", "Diff", "Plain text"]);
    assert.deepEqual(named("button").filter((n) => n.startsWith("Copy")), ["Copy TypeScript", "Copy JSON", "Copy Shell", "Copy Diff", "Copy Plain text"]);
    assert.deepEqual(live.filter((n) => ["region", "complementary", "navigation", "banner", "contentinfo"].includes(n.role?.value)).map((n) => n.role.value), [], "no landmark is added by the code blocks");
    assert.equal(live.filter((n) => n.role?.value === "status").length, 5, "one status per block");
    const focusable = live.filter((n) => n.role?.value === "group" && (n.properties ?? []).some((p) => p.name === "focusable" && p.value.value === true));
    assert.equal(focusable.length, 5, "every focusable pre is a named group");
  } finally { await b.cleanup(); }
});

test("generated copy: exact JSON payload with CR LF, 'Copied' on button and status, back after 1.8 s; the aria-label does not change; blocks are independent", { skip, timeout: 60000 }, async () => {
  const b = await launch();
  try {
    await load(b, pathToFileURL(out).href, { width: 1000, height: 900 });
    await b.evaluate(`window.__w = []; Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText: t => { window.__w.push(t); return Promise.resolve(); } } }); 0`);
    const btn = (i) => `document.querySelectorAll('.wlg-code__copy')[${i}]`;
    const st = (i) => `document.querySelectorAll('[data-wlg-copy-status]')[${i}]`;
    assert.equal(await b.evaluate(`document.querySelector('code').textContent.includes('\\r')`), false, "the visible text has LF only");
    await b.evaluate(`${btn(0)}.click()`); await sleep(80);
    assert.deepEqual(await b.evaluate("window.__w"), [SOURCES.ts.source], "the writeText input equals the source verbatim, CR LF included");
    assert.equal(await b.evaluate(`${btn(0)}.textContent + '|' + ${st(0)}.textContent + '|' + ${btn(0)}.getAttribute('aria-label')`), "Copied|Copied|Copy TypeScript");
    assert.equal(await b.evaluate(`${btn(1)}.textContent + '|' + ${st(1)}.textContent`), "Copy|", "the second block is untouched");
    await sleep(1900);
    assert.equal(await b.evaluate(`${btn(0)}.textContent + '|' + ${st(0)}.textContent`), "Copy|", "reverted after 1.8 s, status cleared (it never cleared before: bug fixed)");
    await b.evaluate(`${btn(4)}.click()`); await sleep(80);
    assert.equal((await b.evaluate("window.__w"))[1], SOURCES.plain.source, "a plaintext block copies its exact source too");
    assert.equal(await b.evaluate(`document.querySelectorAll('.wlg-code__copy:not([hidden])').length`), 5, "buttons are shown once the script ran");
  } finally { await b.cleanup(); }
});
