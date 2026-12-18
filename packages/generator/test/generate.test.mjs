// Public-command tests for packages/generator/cli.mjs. Run: node --test packages/generator/test/generate.test.mjs
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, symlinkSync, linkSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const script = resolve(dirname(fileURLToPath(import.meta.url)), "..", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "gen-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

let n = 0;
/** Fresh document: <doc>/artifacts/json/{page.json, notes/intro.json}, output <doc>/out/document.html. */
function doc(files = {}) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(join(json, "notes"), { recursive: true });
  mkdirSync(join(root, "out"));
  const all = {
    "page.json": { title: "Hello", lang: "es", components: ["notes/intro.json"] },
    "notes/intro.json": { type: "note", label: "Nota", body: "Cuidado con esto." },
    ...files,
  };
  for (const [name, v] of Object.entries(all)) {
    if (v === null) continue;
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), typeof v === "string" ? v : JSON.stringify(v));
  }
  return { root, json, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
const run = (...args) => spawnSync(process.execPath, [script, ...args], { encoding: "utf8" });
const PRIOR = Buffer.from("PRIOR-OUTPUT-\u00e9\r\n\x00bytes");
const withPrior = (d) => { writeFileSync(d.out, PRIOR); return d; };

/** Rejection contract: nonzero, empty stdout, tagged stderr, prior output byte-identical, no temp files. */
function assertRejected(d, r, kind, ...needles) {
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, new RegExp(`\\[${kind}\\]`));
  for (const s of needles) assert.ok(r.stderr.includes(s), `stderr should include ${s}: ${r.stderr}`);
  assert.ok(readFileSync(d.out).equals(PRIOR), "existing output must be byte-for-byte untouched");
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"], "no temp files left");
}

test("S1: valid manifest + note produce a standalone HTML, empty stdout/stderr, exit 0", () => {
  const d = doc();
  const r = run(d.manifest, d.out);
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, "");
  const html = readFileSync(d.out, "utf8");
  assert.match(html, /^<!doctype html>/i);
  assert.match(html, /<html lang="es">/);
  assert.match(html, /<title>Hello<\/title>/);
  assert.match(html, /Nota/);
  assert.match(html, /Cuidado con esto\./);
  assert.doesNotMatch(html, /<script|<link|src=|href=|@import|url\(/i);
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
});

test("S1: lang defaults to en; ordered refs keep order; same definition may be referenced twice", () => {
  const d = doc({
    "page.json": { title: "T", components: ["notes/b.json", "notes/intro.json", "notes/b.json"] },
    "notes/b.json": { type: "note", label: "B", body: "second-body" },
  });
  assert.equal(run(d.manifest, d.out).status, 0);
  const html = readFileSync(d.out, "utf8");
  assert.match(html, /<html lang="en">/);
  let at = -1;
  for (const s of ["second-body", "Cuidado con esto.", "second-body"]) {
    const i = html.indexOf(s, at + 1);
    assert.ok(i > at, s);
    at = i;
  }
});

test("S1: untrusted text is escaped everywhere", () => {
  const evil = `<script>alert(1)</script> & "q" 'a'`;
  const d = doc({
    "page.json": { title: evil, components: ["notes/intro.json"] },
    "notes/intro.json": { type: "note", label: evil, body: evil },
  });
  assert.equal(run(d.manifest, d.out).status, 0);
  const html = readFileSync(d.out, "utf8");
  assert.doesNotMatch(html, /<script/i);
  assert.ok(html.includes("&lt;script&gt;alert(1)&lt;/script&gt; &amp; &quot;q&quot; &#39;a&#39;"));
});

test("S3: existing output is replaced on success, no temp leftovers", () => {
  const d = withPrior(doc());
  assert.equal(run(d.manifest, d.out).status, 0);
  assert.ok(!readFileSync(d.out, "utf8").includes("PRIOR-OUTPUT"));
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
});

test("S2/S3: manifest parse error names the file; prior output untouched", () => {
  const d = withPrior(doc({ "page.json": "{ not json" }));
  assertRejected(d, run(d.manifest, d.out), "parse", d.manifest);
});

test("S3: manifest schema errors carry JSON pointers; invalid manifest never reads components", () => {
  // The referenced component is also broken; only the manifest error must be reported.
  const d = withPrior(doc({
    "page.json": { title: "T", components: ["notes/intro.json", 5], extra: 1 },
    "notes/intro.json": "{ broken",
  }));
  const r = run(d.manifest, d.out);
  assertRejected(d, r, "schema", d.manifest, "/components/1", "/extra");
  assert.doesNotMatch(r.stderr, /\[parse\]/);
});

test("S3: missing required manifest field is reported with a path", () => {
  const d = withPrior(doc({ "page.json": { components: ["notes/intro.json"] } }));
  assertRejected(d, run(d.manifest, d.out), "schema", d.manifest, "title");
});

test("S2: valid component followed by invalid one -> nothing published, error names bad component", () => {
  const d = withPrior(doc({
    "page.json": { title: "T", components: ["notes/intro.json", "notes/bad.json"] },
    "notes/bad.json": { type: "note", label: "x" },
  }));
  assertRejected(d, run(d.manifest, d.out), "schema", realpathSync.native(join(d.json, "notes", "bad.json")), "body");
});

test("S2: component parse error names the component file", () => {
  const d = withPrior(doc({ "notes/intro.json": "{nope" }));
  assertRejected(d, run(d.manifest, d.out), "parse", realpathSync.native(join(d.json, "notes", "intro.json")));
});

test("S2: unknown component type is a schema error at /type", () => {
  const d = withPrior(doc({ "notes/intro.json": { type: "banner", label: "a", body: "b" } }));
  assertRejected(d, run(d.manifest, d.out), "schema", "/type");
});

test("S2: nested composition is not supported (extra property rejected)", () => {
  const d = withPrior(doc({ "notes/intro.json": { type: "note", label: "a", body: "b", components: ["x.json"] } }));
  assertRejected(d, run(d.manifest, d.out), "schema", "/components");
});

test("S2: missing manifest file is a read error; no output created", () => {
  const d = doc();
  const r = run(join(d.json, "nope.json"), d.out);
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /\[read\]/);
  assert.equal(existsSync(d.out), false);
});

test("S2: missing referenced component is a reference error naming source pointer and target", () => {
  const d = withPrior(doc({ "page.json": { title: "T", components: ["notes/gone.json"] } }));
  assertRejected(d, run(d.manifest, d.out), "reference", d.manifest, "/components/0", "notes/gone.json");
});

test("S2: component that is a directory is a reference error", () => {
  const d = withPrior(doc({ "page.json": { title: "T", components: ["notes"] } }));
  assertRejected(d, run(d.manifest, d.out), "reference", "/components/0");
});

test("S2: invalid UTF-8 component is rejected as parse or read, output untouched", () => {
  const d = withPrior(doc());
  writeFileSync(join(d.json, "notes", "intro.json"), Buffer.from([0x7b, 0xff, 0xfe, 0x7d]));
  const r = run(d.manifest, d.out);
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /\[(parse|read)\]/);
  assert.ok(readFileSync(d.out).equals(PRIOR));
});

for (const [label, ref] of [
  ["parent traversal", "../outside.json"],
  ["nested traversal", "notes/../../outside.json"],
  ["absolute posix", "/etc/passwd"],
  ["absolute windows drive", "C:/Windows/win.ini"],
  ["backslash", "notes\\intro.json"],
  ["UNC", "//server/share/x.json"],
  ["dot segment", "./notes/intro.json"],
  ["empty segment", "notes//intro.json"],
  ["NUL", "notes/intro\u0000.json"],
  ["trailing slash", "notes/"],
  ["URL", "https://example.com/x.json"],
  ["file URL", "file:///x.json"],
  ["colon stream", "notes/intro.json:stream"],
  ["not json extension", "notes/intro.txt"],
]) {
  test(`S1: malformed/escaping reference rejected before any read: ${label}`, () => {
    const d = withPrior(doc({ "page.json": { title: "T", components: [ref] } }));
    writeFileSync(join(d.root, "artifacts", "outside.json"), JSON.stringify({ type: "note", label: "x", body: "LEAK" }));
    const r = run(d.manifest, d.out);
    assertRejected(d, r, "reference", d.manifest, "/components/0");
  });
}

test("S1: symlinked file inside artifacts pointing outside is rejected (canonical escape)", (t) => {
  const d = withPrior(doc());
  const outside = join(d.root, "secret.json");
  writeFileSync(outside, JSON.stringify({ type: "note", label: "x", body: "LEAK" }));
  try { symlinkSync(outside, join(d.json, "notes", "link.json"), "file"); }
  catch (e) { t.skip(`symlink not permitted: ${e.code}`); return; }
  writeFileSync(d.manifest, JSON.stringify({ title: "T", components: ["notes/link.json"] }));
  assertRejected(d, run(d.manifest, d.out), "reference", "/components/0");
});

test("S1: symlinked directory escaping the artifact directory is rejected", (t) => {
  const d = withPrior(doc());
  const outsideDir = join(d.root, "elsewhere");
  mkdirSync(outsideDir);
  writeFileSync(join(outsideDir, "n.json"), JSON.stringify({ type: "note", label: "x", body: "LEAK" }));
  try { symlinkSync(outsideDir, join(d.json, "lnk"), "junction"); }
  catch (e) { t.skip(`symlink not permitted: ${e.code}`); return; }
  writeFileSync(d.manifest, JSON.stringify({ title: "T", components: ["lnk/n.json"] }));
  assertRejected(d, run(d.manifest, d.out), "reference", "/components/0");
});

test("S3: output must not overwrite the manifest or a component source", () => {
  const d = doc();
  const mBefore = readFileSync(d.manifest);
  let r = run(d.manifest, d.manifest);
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /\[output\]/);
  assert.ok(readFileSync(d.manifest).equals(mBefore));

  const comp = join(d.json, "notes", "intro.json");
  const cBefore = readFileSync(comp);
  r = run(d.manifest, comp);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /\[output\]/);
  assert.ok(readFileSync(comp).equals(cBefore));
});

test("S3: output that is a symlink to a source is refused", (t) => {
  const d = doc();
  const comp = join(d.json, "notes", "intro.json");
  const alias = join(d.root, "out", "alias.html");
  try { symlinkSync(comp, alias, "file"); }
  catch (e) { t.skip(`symlink not permitted: ${e.code}`); return; }
  const cBefore = readFileSync(comp);
  const r = run(d.manifest, alias);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /\[output\]/);
  assert.ok(readFileSync(comp).equals(cBefore));
});

test("S3: output that is a hard link to a source is refused", () => {
  const d = doc();
  const comp = join(d.json, "notes", "intro.json");
  const alias = join(d.root, "out", "hard.html");
  linkSync(comp, alias);
  const cBefore = readFileSync(comp);
  const r = run(d.manifest, alias);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /\[output\]/);
  assert.ok(readFileSync(comp).equals(cBefore));
});

test("S3: unwritable output location fails, creates nothing", () => {
  const d = doc();
  const r = run(d.manifest, join(d.root, "no-such-dir", "document.html"));
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /\[output\]/);
  assert.equal(existsSync(join(d.root, "no-such-dir")), false);
});

test("S3: output path that is a directory fails; no temp leftovers", () => {
  const d = doc();
  mkdirSync(join(d.root, "out", "adir"));
  const r = run(d.manifest, join(d.root, "out", "adir"));
  assert.notEqual(r.status, 0);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /\[output\]/);
  assert.deepEqual(readdirSync(join(d.root, "out")), ["adir"]);
});

test("usage: --help prints usage on stdout, exit 0; wrong arity fails on stderr", () => {
  let r = run("--help");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Usage: node packages\/generator\/cli\.mjs <manifest\.json> <output\.html>/);
  assert.equal(r.stderr, "");
  for (const args of [[], ["only-one"], ["a", "b", "c"]]) {
    r = run(...args);
    assert.notEqual(r.status, 0);
    assert.equal(r.stdout, "");
    assert.match(r.stderr, /Usage: node packages\/generator\/cli\.mjs/);
  }
});

// Design confinement (only the allowlisted canonical assets, only via design-assets.mjs) is asserted in design-integration.test.mjs.
test("S1: generator sources do not depend on ajv or any bare package (the repo now has dev dependencies in node_modules; the generator at run time has none)", () => {
  const root = resolve(dirname(script), "..", "..");
  for (const f of ["packages/generator/cli.mjs", "packages/generator/pipeline.mjs", "packages/generator/render.mjs", "packages/generator/paths.mjs", "packages/generator/design-assets.mjs"]) {
    const src = readFileSync(join(root, f), "utf8");
    assert.doesNotMatch(src, /from\s+["']ajv|require\(["']ajv/);
    for (const m of src.matchAll(/(?:\bfrom\s+|\bimport\s*\(\s*|\bimport\s+)["']([^"']+)["']/g)) assert.ok(m[1].startsWith(".") || m[1].startsWith("node:"), `${f} imports the bare package ${m[1]}`);
  }
});

// ---------------- Note kind icons (inline SVG, muted label colour, no accent) ----------------
const KINDS = ["note", "tip", "important", "warning", "caution"];
const noteBlock = (html) => html.match(/<aside class="note wlg-note"[^]*?<\/aside>/)[0];

test("Note kind: absent kind behaves as note; a Note-only page still has no script", () => {
  const a = doc({ "notes/intro.json": { type: "note", label: "L", body: "b" } });
  const b = doc({ "notes/intro.json": { type: "note", label: "L", kind: "note", body: "b" } });
  assert.equal(run(a.manifest, a.out).status, 0);
  assert.equal(run(b.manifest, b.out).status, 0);
  const ha = readFileSync(a.out, "utf8");
  assert.equal(ha, readFileSync(b.out, "utf8"));
  assert.match(noteBlock(ha), /data-kind="note"/);
  assert.doesNotMatch(ha, /<script/);
});

test("Note kind: unknown or non-string kind is a [schema] error at /kind; prior output preserved", () => {
  for (const kind of ["info", "TIP", "", 3, null]) {
    const d = withPrior(doc({ "notes/intro.json": { type: "note", label: "L", kind, body: "b" } }));
    assertRejected(d, run(d.manifest, d.out), "schema", realpathSync.native(join(d.json, "notes", "intro.json")), "/kind");
  }
});

test("Note kind: label/body rules and unknown-property rejection are unchanged", () => {
  const d = withPrior(doc({ "notes/intro.json": { type: "note", kind: "tip", label: "", body: "b" } }));
  assertRejected(d, run(d.manifest, d.out), "schema", "/label");
  const e = withPrior(doc({ "notes/intro.json": { type: "note", kind: "tip", label: "x" } }));
  assertRejected(e, run(e.manifest, e.out), "schema", "body");
  const f = withPrior(doc({ "notes/intro.json": { type: "note", kind: "tip", label: "x", body: "b", extra: 1 } }));
  assertRejected(f, run(f.manifest, f.out), "schema");
});

test("Note kind: a page without a Note carries no note icon CSS, no .wlg-note rule or markup", () => {
  const d = doc({ "page.json": { title: "T", components: ["c/p.json"] }, "c/p.json": { type: "code", language: "plaintext", source: "x\n" } });
  assert.equal(run(d.manifest, d.out).status, 0);
  const html = readFileSync(d.out, "utf8");
  assert.doesNotMatch(html, /note-icon|<svg/);
  assert.doesNotMatch(html, /\.wlg-note|\.note-label|\.note-body|ui component: note\.css/, "no Note rule of any kind");
});
