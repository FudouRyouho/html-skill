// Public-command tests for the Code block component. Run: node --test packages/generator/test/code-generation.test.mjs
// Engine-dependent tests need a trusted Highlight.js 11.12.0 install: set WLG_HIGHLIGHT_JS_DIR to a directory
// containing node_modules/highlight.js (e.g. `npm install highlight.js@11.12.0 --save-exact --ignore-scripts --prefix <os-temp>`).
// Without it those tests are skipped (reported), and the engine-free tests still run. Browser tests need Edge/Chrome (CHROME_PATH).
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { launchBrowser } from "./support/browser-harness.mjs";
import { fileURLToPath, pathToFileURL } from "node:url";
import { HIGHLIGHT_DIR } from "./support/engines.mjs";

const script = resolve(dirname(fileURLToPath(import.meta.url)), "..", "cli.mjs");
const ENGINE = HIGHLIGHT_DIR;
const hasEngine = (() => {
  try { return JSON.parse(readFileSync(join(ENGINE, "node_modules", "highlight.js", "package.json"), "utf8")).version === "11.12.0"; } catch { return false; }
})();
const needEngine = hasEngine ? {} : { skip: "highlight.js@11.12.0 is not installed (the generator's own install, or WLG_HIGHLIGHT_JS_DIR)" };

let base;
before(() => { base = mkdtempSync(join(tmpdir(), "gen-code-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

let n = 0;
function doc(components, extra = {}) {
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
  writeFileSync(join(json, "page.json"), JSON.stringify({ title: "Code <page>", components: refs, ...extra }));
  return { root, json, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
const run = (env, ...args) => {
  const e = { ...process.env };
  delete e.WLG_HIGHLIGHT_JS_DIR;
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env: { ...e, ...env } });
};
const withEngine = { WLG_HIGHLIGHT_JS_DIR: ENGINE };
const PRIOR = Buffer.from("PRIOR\u00e9\r\n\x00");
function rejected(d, r, kind, ...needles) {
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, new RegExp(`^error \\[${kind}\\]`));
  for (const s of needles) assert.ok(r.stderr.includes(s), `stderr should include ${s}: ${r.stderr}`);
  assert.ok(readFileSync(d.out).equals(PRIOR), "prior output must be byte-identical");
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
}
const NASTY = "a\r\nb\nc\rd\t</script><!-- & \"q\" 'x' <b>\u00e9\ud83d\ude42\u2028\u2029\u0000 end\r\n";
const code = (language, source) => ({ type: "code", language, source });

test("S1/S3: plaintext code + note renders without the engine, no env needed; stdout/stderr empty", () => {
  const d = doc([{ type: "note", label: "Note", body: "n" }, code("plaintext", "x < y\r\n")]);
  const r = run({}, d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "");
  const html = readFileSync(d.out, "utf8");
  assert.match(html, /<span class="wlg-label">Plain text<\/span>/, "the label is the human word from the fixed map (intentional change: it used to print the raw key)");
  assert.match(html, /x &lt; y/);
  assert.doesNotMatch(html.replace(/<style>[^]*?<[/]style>/, ""), /hljs-|Highlight\.js 11/, "no highlight markup (the canonical core.css mapping in the style block is always present)");
  assert.doesNotMatch(html, /Highlight\.js 11/);
});

test("S3: plaintext may be empty; other languages may not (schema error at /source)", () => {
  const ok = doc([code("plaintext", "")]);
  assert.equal(run({}, ok.manifest, ok.out).status, 0);
  const bad = doc([code("javascript", "")]);
  writeFileSync(bad.out, PRIOR);
  rejected(bad, run(withEngine, bad.manifest, bad.out), "schema", "/source", "blocks");
});

test("S1: language is explicit; missing, extra and bad-format fields are schema errors", () => {
  for (const [c, ptr] of [
    [{ type: "code", source: "x" }, "/language"],
    [{ type: "code", language: "plaintext" }, "/source"],
    [{ type: "code", language: "js x", source: "x" }, "/language"],
    [{ type: "code", language: "plaintext", source: "x", theme: "dark" }, "/theme"],
    [{ type: "code", language: "plaintext", source: 5 }, "/source"],
  ]) {
    const d = doc([c]);
    writeFileSync(d.out, PRIOR);
    rejected(d, run({}, d.manifest, d.out), "schema", ptr);
  }
});

test("S3: non-plaintext language with a missing Highlight.js install is rejected with component, field and remedy; no downgrade", () => {
  const d = doc([code("javascript", "let a = 1;")]);
  writeFileSync(d.out, PRIOR);
  rejected(d, run({ WLG_HIGHLIGHT_JS_DIR: join(base, "no-engine") }, d.manifest, d.out), "highlight", "c0.json", "/language", "WLG_HIGHLIGHT_JS_DIR", "11.12.0", "plaintext");
});

test("S3: unreadable or mismatched Highlight.js install is rejected with the found version", () => {
  const fake = join(base, "fake-hljs");
  mkdirSync(join(fake, "node_modules", "highlight.js"), { recursive: true });
  writeFileSync(join(fake, "node_modules", "highlight.js", "package.json"), JSON.stringify({ version: "11.11.1" }));
  const d = doc([code("javascript", "let a = 1;")]);
  writeFileSync(d.out, PRIOR);
  rejected(d, run({ WLG_HIGHLIGHT_JS_DIR: fake }, d.manifest, d.out), "highlight", "c0.json", "/language", "11.11.1", "11.12.0");
  rejected(d, run({ WLG_HIGHLIGHT_JS_DIR: join(base, "nope") }, d.manifest, d.out), "highlight", "c0.json", "/language", "cannot read Highlight.js");
});

test("S3: the engine is only loaded after every input validated (a bad later component wins; env is never consulted)", () => {
  const d = doc([code("javascript", "x"), { type: "note", label: "", body: "b" }]);
  writeFileSync(d.out, PRIOR);
  rejected(d, run({ WLG_HIGHLIGHT_JS_DIR: join(base, "nope") }, d.manifest, d.out), "schema", "c1.json");
});

test("S3: unsupported language is rejected naming component and field; prior output kept", needEngine, () => {
  const d = doc([code("klingon", "qapla")]);
  writeFileSync(d.out, PRIOR);
  rejected(d, run(withEngine, d.manifest, d.out), "highlight", "c0.json", "/language", "\"klingon\"", "not supported", "plaintext");
});

test("S2: highlighted output embeds no Highlight.js stylesheet (intentional change: tokens come from core.css), no external loads, no runtime highlighter", needEngine, () => {
  const d = doc([code("javascript", "const a = 'x';\n"), code("json", "{\"k\": 1}"), code("plaintext", "p")]);
  const r = run(withEngine, d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  const html = readFileSync(d.out, "utf8");
  assert.match(html, /hljs-keyword/);
  assert.match(html, /class="hljs language-javascript"/);
  assert.equal(html.split(".hljs-keyword").length - 1 >= 1, true);
  assert.equal(html.split("Theme: Default").length - 1, 0, "the default CSS is not embedded any more (intentional change: the --syntax-* mapping replaces it)");
  assert.doesNotMatch(html.replace(/\/\*[^]*?\*\//g, ""), /<link|\ssrc=|@import|url\(|https?:\/\//i);
  assert.equal(html.split("<script").length - 1, 4, "one shared copy script + one JSON data script per block");
  assert.doesNotMatch(html, /hljs\.(highlight|registerLanguage)|highlightAll|highlightElement/);
});

test("S4: exact source (CRLF, specials, Unicode) is in the data script; </script and <!-- cannot break out", () => {
  const d = doc([code("plaintext", NASTY)]);
  assert.equal(run({}, d.manifest, d.out).status, 0);
  const html = readFileSync(d.out, "utf8");
  const m = html.match(/<script type="application\/json" class="code-source">([^]*?)<\/script>/);
  assert.ok(m);
  assert.doesNotMatch(m[1], /<|[\r\n\u2028\u2029\u0000]/);
  assert.equal(JSON.parse(m[1]), NASTY);
  assert.equal(html.split("<script").length - 1, 2);
  assert.doesNotMatch(html.replace(m[0], ""), /<\/script><!--|<b>é/);
});

test("S1: untrusted title never reaches markup unescaped", () => {
  const d = doc([code("plaintext", "x")], { title: "<img src=x onerror=1>" });
  assert.equal(run({}, d.manifest, d.out).status, 0);
  const html = readFileSync(d.out, "utf8");
  assert.doesNotMatch(html, /<img/);
});

test("PRESERVE: positional invocation; Note-only page has no script or code CSS; usage mentions the env var", () => {
  const d = doc([{ type: "note", label: "N", body: "b" }]);
  const r = run({}, d.manifest, d.out);
  assert.equal(r.status, 0);
  const html = readFileSync(d.out, "utf8");
  assert.doesNotMatch(html.replace(/<style>[^]*?<[/]style>/, ""), /<script|wlg-code|hljs/);
  const h = run({}, "--help");
  assert.equal(h.status, 0);
  assert.match(h.stdout, /WLG_HIGHLIGHT_JS_DIR/);
  assert.equal(run({}, "only-one").status, 2);
});

// ---- Browser (real Edge/Chrome over DevTools); skipped cleanly when no browser ----
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Bounded launch/cleanup lives in packages/generator/test/support/browser-harness.mjs (lifecycle proven in browser-harness.test.mjs).
const launch = () => launchBrowser({ browserPath });
async function open(b, file) {
  await b.send("Page.navigate", { url: pathToFileURL(file).href });
  for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
}

const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };

test("S4 browser: copy writes the exact source (CRLF, specials, Unicode); document is offline; fallback is honest", browserSkip, async (t) => {
  const comps = [code("plaintext", NASTY), code("plaintext", "")];
  if (hasEngine) comps.push(code("javascript", "const s = \"a\\r\\nb\";\r\nlet x = '</script>';\r\n"));
  const d = doc(comps);
  assert.equal(run(withEngine, d.manifest, d.out).status, 0);
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  b = await launch();
  await open(b, d.out);
  assert.equal(await b.evaluate("performance.getEntriesByType('resource').length"), 0, "no sub-resource loads");
  assert.equal(await b.evaluate("document.querySelectorAll('.wlg-code__copy:not([hidden])').length"), comps.length, "buttons appear only with JS");
  // The visible text node has CRLF normalized by the HTML parser; the clipboard input must not.
  assert.equal(await b.evaluate("document.querySelector('code').textContent.includes('\\r')"), false);
  await b.evaluate("window.__w=[];Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__w.push(t);return Promise.resolve();}}});");
  const sources = comps.map((c) => c.source);
  for (let i = 0; i < comps.length; i++) {
    await b.evaluate(`document.querySelectorAll('.wlg-code__copy')[${i}].click()`);
    await sleep(50);
  }
  const written = JSON.parse(await b.evaluate("JSON.stringify(window.__w)"));
  assert.deepEqual(written, sources, "writeText input equals the source verbatim");
  assert.equal(await b.evaluate("document.querySelector('[data-wlg-copy-status]').textContent"), "Copied");
  // Real OS clipboard: line endings may be normalized by the platform; compare modulo CR LF and lone CR -> LF only.
  await b.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
  await b.send("Browser.grantPermissions", { permissions: ["clipboardReadWrite", "clipboardSanitizedWrite"] }).catch(() => {});
  await b.evaluate("delete navigator.clipboard");
  const real = await b.evaluate("document.querySelector('.wlg-code__copy').click(),new Promise(r=>setTimeout(r,300)).then(()=>navigator.clipboard.readText()).catch(e=>'ERR:'+e.message)");
  if (typeof real === "string" && !real.startsWith("ERR:")) assert.equal(real.replace(/\r\n?/g, "\n"), NASTY.replace(/\r\n?/g, "\n"));
  else t.diagnostic(`real clipboard read unavailable in this browser: ${real}`);
  // Blocked clipboard: honest message and selection fallback; nothing claims success.
  await b.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:()=>Promise.reject(new Error('denied'))}});document.querySelector('.wlg-code__copy').click()");
  await sleep(100);
  assert.match(await b.evaluate("document.querySelector('[data-wlg-copy-status]').textContent"), /Clipboard blocked/);
  assert.ok((await b.evaluate("getSelection().toString().length")) > 0, "code is selected for manual copy");
});

