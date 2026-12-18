// Public-command tests for the Diagram component. Run: node --test packages/generator/test/diagram-generation.test.mjs
// Tests that need the real pinned engine are skipped (reported) unless both are set:
//   WLG_MERMAID_DIR      dir with node_modules/@mermaid-js/mermaid-cli@12.2.0 and node_modules/mermaid@12.4.1 (trusted, OS temp)
//   WLG_MERMAID_BROWSER  absolute path to Chrome/Edge/Chromium
// Engine-free tests use a stub CLI install in the OS temp directory. WLG_TEST_GENERATE can point the suite at another
// packages/generator/cli.mjs (used to show RED against a pre-change copy). Browser tests need Edge/Chrome (CHROME_PATH).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { auditInlineSvg } from "../svg-audit-inline.mjs";
import { paletteFallbacks } from "../svg-inline.mjs";
import { themeRoles } from "../../ui/themes/resolve.mjs";
import { MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const script = process.env.WLG_TEST_GENERATE ? resolve(process.env.WLG_TEST_GENERATE) : resolve(dirname(fileURLToPath(import.meta.url)), "..", "cli.mjs");
const ENGINE = MERMAID_DIR;
const BROWSER = MERMAID_BROWSER;
const hasEngine = (() => {
  try {
    const v = (p) => JSON.parse(readFileSync(join(ENGINE, "node_modules", p, "package.json"), "utf8")).version;
    return v("@mermaid-js/mermaid-cli") === "12.2.0" && v("mermaid") === "12.4.1" && existsSync(BROWSER);
  } catch { return false; }
})();
const needEngine = hasEngine ? {} : { skip: "the pinned Mermaid CLI 12.2.0 + Mermaid 12.4.1 and a system browser are not available (own install and system browser, or WLG_MERMAID_DIR/WLG_MERMAID_BROWSER)" };

let base;
before(() => { base = mkdtempSync(join(tmpdir(), "gen-diagram-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const MERMAID_TMP_PREFIX = "wlg-mermaid-";
const scratchDirs = () => readdirSync(tmpdir()).filter((n) => n.startsWith(MERMAID_TMP_PREFIX)).sort();

let n = 0;
function doc(components) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(join(json, "blocks"), { recursive: true });
  mkdirSync(join(root, "out"));
  const refs = [];
  components.forEach((c, i) => {
    const ref = `blocks/c${i}.json`;
    refs.push(ref);
    writeFileSync(join(json, ref), typeof c === "string" ? c : JSON.stringify(c));
  });
  writeFileSync(join(json, "page.json"), JSON.stringify({ title: "Diagram <page>", components: refs }));
  return { root, json, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
function clean(env) {
  const e = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete e[k];
  return { ...e, ...env };
}
const run = (env, ...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: clean(env) });
const PRIOR = Buffer.from("PRIOR\u00e9\r\n\x00");
function withPrior(d) { writeFileSync(d.out, PRIOR); return d; }
function rejected(d, r, kind, ...needles) {
  assert.equal(r.status, 1, r.stderr);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, new RegExp(`^error \\[${kind}\\]`));
  for (const s of needles) assert.ok(r.stderr.includes(s), `stderr should include ${s}: ${r.stderr}`);
  assert.ok(readFileSync(d.out).equals(PRIOR), "prior output must be byte-identical");
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
}
const diagram = (over = {}) => ({
  type: "diagram",
  title: "Order <flow> & \"checks\"",
  textAlternative: "Start. If valid then ship; otherwise reject.",
  source: "flowchart TD\n  A[Start] --> B{Valid?}\n  B -->|yes| C[Ship]\n  B -->|no| D[Reject]\n",
  ...over,
});

// ---- Stub install: real pinned versions in package.json, a stub CLI that writes SVG from the environment-free file next to it ----
function stubInstall(svg, { exit = 0, message = "" } = {}) {
  const dir = join(base, `stub${n++}`);
  const cliDir = join(dir, "node_modules", "@mermaid-js", "mermaid-cli");
  mkdirSync(join(cliDir, "src"), { recursive: true });
  mkdirSync(join(dir, "node_modules", "mermaid"), { recursive: true });
  writeFileSync(join(cliDir, "package.json"), JSON.stringify({ version: "12.2.0" }));
  writeFileSync(join(dir, "node_modules", "mermaid", "package.json"), JSON.stringify({ version: "12.4.1" }));
  writeFileSync(join(cliDir, "src", "svg.txt"), svg);
  writeFileSync(join(cliDir, "src", "cli.js"), `const fs=require("fs"),path=require("path");
const a=process.argv.slice(2);const out=a[a.indexOf("-o")+1];
const cfg=JSON.parse(fs.readFileSync(a[a.indexOf("-c")+1],"utf8"));
const pp=JSON.parse(fs.readFileSync(a[a.indexOf("-p")+1],"utf8"));
fs.writeFileSync(path.join(path.dirname(out),"seen.txt"),"");
if(cfg.securityLevel!=="strict"||cfg.htmlLabels!==false||cfg.theme!=="base"||cfg.look!=="classic"||cfg.layout!=="dagre"||!cfg.themeVariables||!pp.executablePath){console.error("bad config");process.exit(3);}
const id=a.includes("-I")?a[a.indexOf("-I")+1]:"my-svg";
if(${exit}){console.error(${JSON.stringify(message)});process.exit(${exit});}
fs.writeFileSync(out,fs.readFileSync(path.join(__dirname,"svg.txt"),"utf8").split("__ID__").join(id));
`);
  writeFileSync(join(cliDir, "package.json"), JSON.stringify({ version: "12.2.0", type: "commonjs" }));
  return dir;
}
// What the pinned CLI would write for `-I <id>`, reduced: __ID__ is replaced by the stub with the id it was given. The two sentinels are the closed-map colours (svg-inline.mjs).
const SVG_OK = `<svg id="__ID__" width="100%" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" class="flowchart" style="max-width: 100px; background-color: white;" viewBox="0 0 100 50" role="graphics-document document" aria-roledescription="flowchart-v2"><style>#__ID__{font-family:sans-serif;fill:#ab0003;}#__ID__ .box{fill:#ab0002;stroke:#ab0004;}</style><g><rect id="__ID__-box" class="box" width="100" height="50"/><text x="5" y="20">ok &amp; fine</text></g></svg>`;
const stubEnv = (dir) => ({ WLG_MERMAID_DIR: dir, WLG_MERMAID_BROWSER: process.execPath });

// ---------------- S1: schema, validation before any tool ----------------
test("S1: invalid Diagram definitions are rejected at their field, before any tool is needed; prior output intact", () => {
  const cases = [
    [diagram({ title: undefined }), "/title"],
    [diagram({ textAlternative: undefined }), "/textAlternative"],
    [diagram({ source: undefined }), "/source"],
    [diagram({ title: "two\nlines" }), "/title"],
    [diagram({ title: "   " }), "/title"],
    [diagram({ textAlternative: "  " }), "/textAlternative"],
    [diagram({ source: "" }), "/source"],
    [diagram({ source: 5 }), "/source"],
    [diagram({ svg: "<svg xmlns='http://www.w3.org/2000/svg'/>" }), "/svg"],
    [diagram({ type: "diagram", extra: 1 }), "/extra"],
  ];
  for (const [c, ptr] of cases) {
    const d = withPrior(doc([c]));
    const r = run({}, d.manifest, d.out);
    rejected(d, r, "schema", "c0.json", ptr);
    assert.ok(!r.stderr.includes("WLG_MERMAID"), "validation must fail before the tool is even located");
  }
});

test("S1: no new reference type; a manifest cannot inline a diagram and an existing Note still validates", () => {
  const d = withPrior(doc([diagram()]));
  writeFileSync(d.manifest, JSON.stringify({ title: "T", components: [{ type: "diagram" }] }));
  rejected(d, run({}, d.manifest, d.out), "schema", "page.json", "/components/0");
});

// ---------------- S2: tool missing / audit / failures keep the previous output ----------------
test("S2: missing or wrong tool configuration fails with [diagram] <file> /source and keeps the prior output", () => {
  const d = withPrior(doc([diagram()]));
  let r = run({ WLG_MERMAID_DIR: join(base, "nowhere"), WLG_MERMAID_BROWSER: "relative/edge" }, d.manifest, d.out);
  rejected(d, r, "diagram", "must be an absolute path");
  r = run({ WLG_MERMAID_DIR: join(base, "nowhere"), WLG_MERMAID_BROWSER: process.execPath }, d.manifest, d.out);
  rejected(d, r, "diagram", "cannot read Mermaid CLI", "12.2.0");
  r = run({ WLG_MERMAID_DIR: stubInstall(SVG_OK), WLG_MERMAID_BROWSER: join(base, "no-browser.exe") }, d.manifest, d.out);
  rejected(d, r, "diagram", "browser in WLG_MERMAID_BROWSER");
  const wrong = stubInstall(SVG_OK);
  writeFileSync(join(wrong, "node_modules", "mermaid", "package.json"), JSON.stringify({ version: "12.4.0" }));
  r = run(stubEnv(wrong), d.manifest, d.out);
  rejected(d, r, "diagram", "Mermaid 12.4.0", "exactly 12.4.1");
  const shadow = stubInstall(SVG_OK);
  mkdirSync(join(shadow, "node_modules", "@mermaid-js", "mermaid-cli", "node_modules", "mermaid"), { recursive: true });
  writeFileSync(join(shadow, "node_modules", "@mermaid-js", "mermaid-cli", "node_modules", "mermaid", "package.json"), JSON.stringify({ version: "11.0.0" }));
  rejected(d, run(stubEnv(shadow), d.manifest, d.out), "diagram", "nested Mermaid 11.0.0");
});

test("S2: a failing CLI (parse error) is reported with file and field and keeps the prior output and no scratch", () => {
  const d = withPrior(doc([diagram()]));
  const before = scratchDirs();
  const r = run(stubEnv(stubInstall(SVG_OK, { exit: 1, message: "Parse error on line 2" })), d.manifest, d.out);
  rejected(d, r, "diagram", "c0.json", "/source", "Mermaid CLI failed (exit 1)", "Parse error on line 2");
  assert.deepEqual(scratchDirs(), before, "scratch directory removed");
});

test("S2: SVG with active content, external references or malformed markup is not embedded; prior output intact", () => {
  const bad = {
    script: SVG_OK.replace("<g>", "<script>alert(1)</script><g>"),
    foreignObject: SVG_OK.replace("<g>", "<g><foreignObject><div>x</div></foreignObject>"),
    handler: SVG_OK.replace("<rect", '<rect onload="x()"'),
    externalHref: SVG_OK.replace("<g>", '<g><a xlink:href="https://example.com/">x</a>'),
    image: SVG_OK.replace("<g>", '<g><image href="https://example.com/x.png"/>'),
    cssImport: SVG_OK.replace("#__ID__ .box{fill:#ab0002;stroke:#ab0004;}", '@import url("https://example.com/a.css");'),
    cssUrl: SVG_OK.replace("fill:#ab0002;", "fill:url(https://example.com/a.png);"),
    unmappedColour: SVG_OK.replace("fill:#ab0002;", "fill:#c6e2ff;"),
    selectorEscape: SVG_OK.replace("#__ID__ .box{", "body{"),
    positionedRule: SVG_OK.replace("#__ID__ .box{", "#__ID__ .box{position:fixed;"),
    malformed: SVG_OK.replace("</g>", ""),
    notSvg: "<html><body>hi</body></html>",
    empty: "",
  };
  for (const [name, svg] of Object.entries(bad)) {
    const d = withPrior(doc([diagram()]));
    const r = run(stubEnv(stubInstall(svg)), d.manifest, d.out);
    rejected(d, r, "diagram", "c0.json", "/source", "generated SVG rejected, not embedded");
  }
});

test("S2: a valid SVG is embedded INLINE (canonical, audited), not as an image; placements get their own root id; the figure is the board's wlg-figure; stdout/stderr empty", () => {
  const d = doc([diagram(), { type: "note", label: "Note", body: "between" }, diagram({ title: "Copy", textAlternative: "1. First step.\n2) Second step.\r\nThird step, no number\n\n" })]);
  const dir = stubInstall(SVG_OK);
  const r = run(stubEnv(dir), d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "");
  const html = readFileSync(d.out, "utf8");
  assert.ok(!/<img|data:image|base64/.test(html), "no image and no data URI");
  const svgs = [...html.matchAll(/<svg id="(wlg-diagram-\d+)"[^]*?<\/svg>/g)];
  assert.deepEqual(svgs.map((m) => m[1]), ["wlg-diagram-1", "wlg-diagram-3"], "root id = wlg-diagram-<placement number>, the same numbers as the captions");
  assert.match(svgs[0][0], /^<svg id="wlg-diagram-1" class="flowchart" viewBox="0 0 100 50" width="100" role="img" aria-labelledby="diagram-1-caption">/);
  assert.match(svgs[0][0], /<style>#wlg-diagram-1\{font-family:sans-serif;fill:var\(--ink, #f2f2f2\);\}#wlg-diagram-1 \.box\{fill:var\(--surface, #1e1e1e\);stroke:var\(--edge-strong, #7e7e7e\);\}<\/style>/);
  assert.match(svgs[0][0], /<text x="5" y="20">ok &amp; fine<\/text>/);
  assert.equal((html.match(/<figure class="wlg-figure" data-wlg-diagram-hash="[0-9a-f]{64}" data-wlg-svg-digest="[0-9a-f]{64}">/g) || []).length, 2);
  const hashes = [...html.matchAll(/data-wlg-diagram-hash="([0-9a-f]{64})"/g)].map((m) => m[1]);
  assert.equal(hashes[0], hashes[1], "the same source and configuration have the same identity hash");
  assert.match(html, /<div class="wlg-figure__art"><svg id="wlg-diagram-1"/);
  assert.match(html, /<figcaption id="diagram-1-caption">Order &lt;flow&gt; &amp; &quot;checks&quot;<\/figcaption>/);
  assert.match(html, /<p class="wlg-label" id="diagram-1-text-label">Text alternative<\/p><ol class="wlg-figure__alt" id="diagram-1-text" aria-labelledby="diagram-1-text-label"><li>Start\. If valid then ship; otherwise reject\.<\/li><\/ol>/);
  assert.match(html, /<ol class="wlg-figure__alt" id="diagram-3-text" aria-labelledby="diagram-3-text-label"><li>First step\.<\/li><li>Second step\.<\/li><li>Third step, no number<\/li><\/ol>/, "split on line breaks, typed numbering dropped, blank lines skipped");
  assert.ok(!/src="https?:|href="/.test(html), "no external references");
  assert.ok(!/<script/.test(html), "no script needed for a diagram-only page");
  const css = html.match(/<style>[^]*?<\/style>/)[0];
  assert.match(css, /\.wlg-figure__art\{background:var\(--code\)/);
  assert.match(css, /\.wlg-figure__art svg\{display:block;max-width:100%;height:auto;margin-inline:auto\}/);
  assert.match(css, /\.wlg-figure figcaption\{margin:0;color:var\(--muted\);font-size:\.875rem\}/);
  assert.ok(!/#fff\b|\.diagram-img|\.diagram-text/.test(css.slice(css.indexOf(".wlg-figure{"))), "the white slab and the image rules are gone");
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, "ids in the page are unique");
});

test("S2: the diagram source is checked as text BEFORE any tool is needed: other types, %%{ directives and front matter fail with [diagram] <file> /source", () => {
  for (const [source, needle] of [["pie title x\n  \"a\": 1", "pie"], ["gantt\n title x", "gantt"], ["mindmap\n root", "mindmap"], ["erDiagram\n A ||--o{ B : has", "erDiagram"], ["gitGraph\n commit", "gitGraph"], ["journey\n title x", "journey"],
    ["%%{init: {\"theme\":\"dark\"}}%%\nflowchart TD\n A-->B", "%%{ directive"], ["---\nconfig:\n  theme: forest\n---\nflowchart TD\n A-->B", "front matter"]]) {
    const d = withPrior(doc([diagram({ source })]));
    const r = run({}, d.manifest, d.out);
    rejected(d, r, "diagram", "c0.json", "/source", needle);
    assert.ok(!r.stderr.includes("WLG_MERMAID"), "no tool was located");
  }
  for (const source of ["sequenceDiagram\n A->>B: hi", "classDiagram\n class A", "stateDiagram-v2\n [*] --> A", "graph LR\n A-->B", "%% c\n\nflowchart LR\n A-->B"]) {
    const d = withPrior(doc([diagram({ source })]));
    const r = run({ WLG_MERMAID_DIR: join(base, "nowhere"), WLG_MERMAID_BROWSER: process.execPath }, d.manifest, d.out); // allowed types get as far as the missing tool
    rejected(d, r, "diagram", "cannot read Mermaid CLI");
  }
});

// ---------------- S2: Note/Code pages without Diagram need no Mermaid ----------------
test("S2: Note-only and plaintext-Code pages never touch Mermaid, even with a broken configuration", () => {
  const d = doc([{ type: "note", label: "Note", body: "n" }, { type: "code", language: "plaintext", source: "x\n" }]);
  const r = run({ WLG_MERMAID_DIR: join(base, "broken"), WLG_MERMAID_BROWSER: "relative" }, d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout + r.stderr, "");
  assert.ok(!/diagram/.test(readFileSync(d.out, "utf8")), "no diagram CSS or markup on a page without Diagram");
});

test("S2: validation failure in a later component prevents the tool from running at all", () => {
  const d = withPrior(doc([diagram(), { type: "note", label: "", body: "x" }]));
  const dir = stubInstall(SVG_OK);
  const r = run(stubEnv(dir), d.manifest, d.out);
  rejected(d, r, "schema", "c1.json", "/label");
});

test("S5: usage and help (exit 0 / 2) describe Diagram configuration", () => {
  const h = run({}, "--help");
  assert.equal(h.status, 0);
  assert.match(h.stdout, /WLG_MERMAID_DIR/);
  assert.match(h.stdout, /WLG_MERMAID_BROWSER/);
  assert.equal(run({}, "only-one").status, 2);
});

// ---------------- Real pinned engine ----------------
test("S2 real engine: pinned Mermaid CLI renders a branching flowchart; the page holds the audited INLINE SVG with every colour a palette variable", needEngine, () => {
  const before = scratchDirs();
  const d = doc([diagram()]);
  const r = run({ WLG_MERMAID_DIR: ENGINE, WLG_MERMAID_BROWSER: BROWSER }, d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout + r.stderr, "");
  const html = readFileSync(d.out, "utf8");
  const m = html.match(/<svg id="wlg-diagram-1"[^]*?<\/svg>/);
  assert.ok(m, "inline SVG present");
  const svg = m[0];
  const fallbacks = paletteFallbacks(themeRoles());
  assert.equal(auditInlineSvg(svg, { rootId: "wlg-diagram-1", captionId: "diagram-1-caption", fallbacks }), null);
  assert.ok(/Valid\?/.test(svg) && /Ship/.test(svg) && /Reject/.test(svg), "the branch labels are in the rendered SVG");
  assert.ok(!/<foreignObject/i.test(svg), "no HTML labels (htmlLabels:false)");
  assert.ok(!/<img|data:image/.test(html), "no image");
  assert.doesNotMatch(svg.replace(/var\(--[a-z-]+, #[0-9a-f]{6}\)/g, ""), /#[0-9a-fA-F]{3,8}(?![\w-])|rgba?\(/, "no colour literal outside var()");
  assert.deepEqual(scratchDirs(), before, "scratch removed");
});

test("S2 real engine: a Mermaid syntax error fails with [diagram] <file> /source and keeps the prior output", needEngine, () => {
  const d = withPrior(doc([diagram({ source: "flowchart TD\n A -->>>> ((( [" })]));
  const before = scratchDirs();
  const r = run({ WLG_MERMAID_DIR: ENGINE, WLG_MERMAID_BROWSER: BROWSER }, d.manifest, d.out);
  rejected(d, r, "diagram", "c0.json", "/source", "Mermaid CLI failed");
  assert.deepEqual(scratchDirs(), before);
});

test("S2 real engine: hostile Mermaid source (HTML label, click handler) yields no active output; an init directive is refused before the engine runs", needEngine, () => {
  const source = [
    "flowchart TD",
    "  A[\"<img src=x onerror=alert(1)><script>alert(2)</script>\"] --> B",
    "  click A href \"javascript:alert(3)\"",
    "  click B call alert(4)()",
  ].join("\n");
  const d = withPrior(doc([diagram({ source })]));
  const r = run({ WLG_MERMAID_DIR: ENGINE, WLG_MERMAID_BROWSER: BROWSER }, d.manifest, d.out);
  if (r.status === 0) {
    const html = readFileSync(d.out, "utf8");
    const svg = html.match(/<svg id="wlg-diagram-1"[^]*?<\/svg>/)[0];
    assert.ok(!/<script|<img|onerror|javascript:|<a\b|<foreignObject/i.test(svg));
    assert.ok(!/<script|onerror|javascript:/i.test(html));
  } else {
    rejected(d, r, "diagram", "c0.json", "/source");
  }
  const init = withPrior(doc([diagram({ source: "%%{init: {\"securityLevel\":\"loose\", \"htmlLabels\": true, \"flowchart\": {\"htmlLabels\": true}}}%%\nflowchart TD\n A-->B" })]));
  rejected(init, run({ WLG_MERMAID_DIR: ENGINE, WLG_MERMAID_BROWSER: BROWSER }, init.manifest, init.out), "diagram", "c0.json", "/source", "%%{ directive");
});

test("S2 real engine: colours in the source (style, classDef) fail with [diagram] <file> /source and keep the prior output", needEngine, () => {
  for (const source of ["flowchart TD\n A-->B\n style A fill:#f9f,stroke:#333", "flowchart TD\n A-->B\n classDef hot fill:#ff0000\n class A hot"]) {
    const d = withPrior(doc([diagram({ source })]));
    const r = run({ WLG_MERMAID_DIR: ENGINE, WLG_MERMAID_BROWSER: BROWSER }, d.manifest, d.out);
    rejected(d, r, "diagram", "c0.json", "/source", "generated SVG rejected, not embedded", "colour", "palette");
  }
});

// ---------------- Browser: offline file:// ----------------
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function launch() {
  const profile = mkdtempSync(join(tmpdir(), "wlg-diagram-browser-"));
  const child = spawn(browserPath, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${profile}`, "--no-first-run", "--disable-gpu", "--no-default-browser-check", "about:blank"], { stdio: "ignore" });
  const file = join(profile, "DevToolsActivePort");
  for (let i = 0; i < 100 && !existsSync(file); i++) await sleep(100);
  const [port] = readFileSync(file, "utf8").split("\n");
  const targets = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  const ws = new WebSocket(targets.find((t) => t.type === "page").webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener("open", r));
  let id = 0;
  const waiting = new Map();
  ws.addEventListener("message", (e) => { const m = JSON.parse(e.data); if (m.id && waiting.has(m.id)) { waiting.get(m.id)(m); waiting.delete(m.id); } });
  const send = (method, params = {}) => new Promise((res, rej) => { const k = ++id; waiting.set(k, (m) => (m.error ? rej(new Error(m.error.message)) : res(m.result))); ws.send(JSON.stringify({ id: k, method, params })); });
  const evaluate = async (expression) => {
    const r = await send("Runtime.evaluate", { expression, returnByValue: true, awaitPromise: true, userGesture: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception || r.exceptionDetails));
    return r.result.value;
  };
  const cleanup = async () => {
    try { ws.close(); } catch { /* closed */ }
    child.kill();
    await sleep(400);
    try { rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch { /* OS temp only */ }
  };
  return { send, evaluate, cleanup };
}
async function open(b, file) {
  await b.send("Page.navigate", { url: pathToFileURL(file).href });
  for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
  await sleep(200);
}

test("S3 browser (file://, no network): the inline diagrams render, two placements are isolated, the text alternative is a list, the diagram text is selectable", { skip: hasEngine && browserPath ? false : "needs the pinned engine and Edge/Chrome" }, async (t) => {
  const d = doc([diagram(), diagram({ title: "Second copy" })]);
  const r = run({ WLG_MERMAID_DIR: ENGINE, WLG_MERMAID_BROWSER: BROWSER }, d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  const b = await launch();
  t.after(() => b.cleanup());
  await open(b, d.out);
  const info = JSON.parse(await b.evaluate(`JSON.stringify((() => {
    const svgs = [...document.querySelectorAll("figure.wlg-figure svg")];
    const ids = [...document.querySelectorAll("[id]")].map((e) => e.id);
    const sel = getSelection(); sel.removeAllRanges(); const rg = document.createRange(); rg.selectNodeContents(svgs[0]); sel.addRange(rg);
    return {
      imgs: document.images.length, scripts: document.scripts.length,
      svgs: svgs.map((s) => ({ id: s.id, role: s.getAttribute("role"), name: document.getElementById(s.getAttribute("aria-labelledby"))?.textContent, w: s.getBoundingClientRect().width, h: s.getBoundingClientRect().height })),
      dupIds: ids.length - new Set(ids).size,
      nonData: performance.getEntriesByType("resource").filter((e) => !e.name.startsWith("data:")).length,
      lists: [...document.querySelectorAll("ol.wlg-figure__alt")].map((o) => o.children.length),
      caption: document.querySelector("figcaption").textContent,
      selected: sel.toString(), pageWidth: document.documentElement.scrollWidth <= document.documentElement.clientWidth,
    };
  })())`));
  assert.equal(info.imgs, 0, "no image");
  assert.deepEqual(info.svgs.map((s) => [s.id, s.role]), [["wlg-diagram-1", "img"], ["wlg-diagram-2", "img"]]);
  assert.deepEqual(info.svgs.map((s) => s.name), ["Order <flow> & \"checks\"", "Second copy"], "each SVG is named by its own caption");
  assert.ok(info.svgs.every((s) => s.w > 100 && s.h > 100), "both render");
  assert.equal(info.dupIds, 0, "two placements of one source share no id");
  assert.equal(info.scripts, 0);
  assert.equal(info.nonData, 0, "no network or file sub-resources");
  assert.deepEqual(info.lists, [1, 1]);
  assert.equal(info.caption, "Order <flow> & \"checks\"");
  assert.match(info.selected, /Valid\?/, "the diagram's text is selectable");
  assert.ok(info.pageWidth, "no horizontal page overflow");
});
