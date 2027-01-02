// The committed vendor/ engines: they match the pinned installs, and a copy of the packages generates code and diagrams with no install.
// Run: node --test packages/generator/test/vendor.test.mjs
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, sep } from "node:path";
import { after, test } from "node:test";
import { fileURLToPath } from "node:url";
import { findSystemBrowser } from "../browser.mjs";

const PACKAGES = fileURLToPath(new URL("../../", import.meta.url));
const browser = process.env.WLG_MERMAID_BROWSER || (await findSystemBrowser()).browser;
const base = mkdtempSync(join(tmpdir(), "vendor-test-"));
after(() => rmSync(base, { recursive: true, force: true }));

test("vendor/ is what build-vendor.mjs builds from the pinned installs", () => {
  const result = spawnSync(process.execPath, [join(PACKAGES, "generator", "build-vendor.mjs"), "--check"], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
});

test("a copy of packages/ without node_modules generates highlighted code and a diagram", { skip: browser ? false : "no Chrome, Edge or Chromium" }, () => {
  const copy = join(base, "packages");
  cpSync(PACKAGES, copy, { recursive: true, filter: (path) => !path.split(sep).includes("node_modules") });
  const write = (name, data) => writeFileSync(join(base, name), JSON.stringify(data));
  write("page.json", { title: "Isolated", components: ["code.json", "diagram.json"] });
  write("code.json", { type: "code", language: "javascript", source: "const a = 1;" });
  write("diagram.json", { type: "diagram", title: "Flow", textAlternative: "A leads to B.", source: "flowchart LR\n  A --> B" });
  const env = { ...process.env };
  for (const key of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "NODE_PATH"]) delete env[key];
  const result = spawnSync(process.execPath, [join(copy, "generator", "cli.mjs"), join(base, "page.json"), join(base, "page.html")], { encoding: "utf8", env, cwd: base });
  assert.equal(result.status, 0, result.stderr);
  const html = readFileSync(join(base, "page.html"), "utf8");
  assert.match(html, /<span class="hljs-keyword">const<\/span>/);
  assert.match(html, /<svg[^>]+id="wlg-diagram-2"/);
});

test("an invalid diagram is reported with Mermaid's parse error and none of the renderer's internals", { skip: browser ? false : "no Chrome, Edge or Chromium" }, () => {
  const write = (name, data) => writeFileSync(join(base, name), JSON.stringify(data));
  write("bad.json", { title: "Bad", components: ["broken.json"] });
  write("broken.json", { type: "diagram", title: "T", textAlternative: "x", source: "flowchart LR\n  A -->" });
  const env = { ...process.env };
  delete env.WLG_MERMAID_DIR;
  const result = spawnSync(process.execPath, [join(PACKAGES, "generator", "cli.mjs"), join(base, "bad.json"), join(base, "bad.html")], { encoding: "utf8", env });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Mermaid CLI failed \(exit 1\): (?:Error: )?Parse error on line/);
  assert.doesNotMatch(result.stderr, /node:internal|triggerUncaughtException/);
});

test("a browser that cannot start is reported with its message and none of the renderer's internals", () => {
  const write = (name, data) => writeFileSync(join(base, name), JSON.stringify(data));
  write("launch.json", { title: "Launch", components: ["flow.json"] });
  write("flow.json", { type: "diagram", title: "T", textAlternative: "x", source: "flowchart LR\n  A --> B" });
  // Node is a file, so it passes the checks, but it is not a browser.
  const env = { ...process.env, WLG_MERMAID_BROWSER: process.execPath };
  delete env.WLG_MERMAID_DIR;
  const result = spawnSync(process.execPath, [join(PACKAGES, "generator", "cli.mjs"), join(base, "launch.json"), join(base, "launch.html")], { encoding: "utf8", env });
  assert.equal(result.status, 1);
  assert.match(result.stderr, /Mermaid CLI failed \(exit 1\): Failed to launch the browser process/);
  assert.doesNotMatch(result.stderr, /node:internal|puppeteer-core\.mjs/);
});
