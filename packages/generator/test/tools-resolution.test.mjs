// Resolution of the generation-time tools: the generator's own pinned installs by default, optional overrides, and the system browser search.
// Engine-free in the sense that nothing is rendered; the default-install tests need `npm install` to have been run in packages/generator.
// Run: node --test packages/generator/test/tools-resolution.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { posix, win32 } from "node:path";
import { browserCandidates, findSystemBrowser } from "../browser.mjs";
import { loadHighlighter, ToolError, PINNED as PINNED_HLJS } from "../highlight.mjs";
import { locateTools, DiagramToolError, PINNED_CLI, PINNED_MERMAID } from "../mermaid.mjs";

for (const [platform, isAbsolute] of [["win32", win32.isAbsolute], ["darwin", posix.isAbsolute], ["linux", posix.isAbsolute]]) {
  test(`browser candidates on ${platform} are fixed absolute paths, in a stable order`, () => {
    const env = { ProgramFiles: "C:\\Program Files", "ProgramFiles(x86)": "C:\\Program Files (x86)", LOCALAPPDATA: "C:\\Users\\u\\AppData\\Local" };
    const list = browserCandidates(platform, env);
    assert.ok(list.length >= 3);
    for (const p of list) assert.ok(isAbsolute(p), p);
    assert.deepEqual(list, browserCandidates(platform, env));
  });
}

test("windows candidates prefer Edge, then Chrome, then Chromium, and follow the program files variables", () => {
  const list = browserCandidates("win32", { ProgramFiles: "D:\\PF", "ProgramFiles(x86)": "D:\\PF86" });
  assert.equal(list[0], "D:\\PF\\Microsoft\\Edge\\Application\\msedge.exe");
  assert.ok(list.findIndex((p) => p.endsWith("msedge.exe")) < list.findIndex((p) => /Google.*chrome\.exe$/.test(p)));
  assert.ok(list.findIndex((p) => /Google.*chrome\.exe$/.test(p)) < list.findIndex((p) => /Chromium.*chrome\.exe$/.test(p)));
});

test("the search returns the first candidate that is a file and lists what it tried up to it", async () => {
  const list = browserCandidates("linux", {});
  const target = list[2];
  const found = await findSystemBrowser({ platform: "linux", env: {}, isFile: async (p) => p === target || p === list[5] });
  assert.equal(found.browser, target);
  assert.deepEqual(found.tried, list.slice(0, 3));
});

test("with no browser installed the search reports every location it probed and never consults PATH", async () => {
  const probed = [];
  const found = await findSystemBrowser({ platform: "linux", env: { PATH: "/tmp/evil" }, isFile: async (p) => { probed.push(p); return false; } });
  assert.equal(found.browser, null);
  assert.deepEqual(found.tried, probed);
  assert.deepEqual(found.tried, browserCandidates("linux", {}));
  assert.ok(!probed.some((p) => p.startsWith("/tmp/evil")));
});

test("locateTools without overrides uses the generator's own pinned install and the browser the search found", async () => {
  const tools = await locateTools({}, { findBrowser: async () => ({ browser: process.execPath, tried: [process.execPath] }) });
  assert.deepEqual(tools.versions, { cli: PINNED_CLI, mermaid: PINNED_MERMAID });
  assert.equal(tools.browser, process.execPath);
  assert.match(tools.cli.replaceAll("\\", "/"), /packages\/generator\/node_modules\/@mermaid-js\/mermaid-cli\/src\/cli\.js$/);
});

test("locateTools without a browser says where it looked and how to override", async () => {
  await assert.rejects(
    locateTools({}, { findBrowser: async () => ({ browser: null, tried: ["/opt/a/chrome", "/opt/b/edge"] }) }),
    (e) => e instanceof DiagramToolError && /none was found/.test(e.message) && e.message.includes("/opt/a/chrome") && e.message.includes("/opt/b/edge") && /WLG_MERMAID_BROWSER/.test(e.message),
  );
});

test("an explicit WLG_MERMAID_BROWSER wins over the search and is validated: relative, missing and non-file are rejected without searching", async () => {
  const never = async () => assert.fail("the search must not run when the override is set");
  await assert.rejects(locateTools({ WLG_MERMAID_BROWSER: "relative/edge" }, { findBrowser: never }), /must be an absolute path/);
  await assert.rejects(locateTools({ WLG_MERMAID_BROWSER: posix.join(process.cwd(), "no-such-browser.exe") }, { findBrowser: never }), /not usable/);
  await assert.rejects(locateTools({ WLG_MERMAID_BROWSER: process.cwd() }, { findBrowser: never }), /is not a file/);
  const tools = await locateTools({ WLG_MERMAID_BROWSER: process.execPath }, { findBrowser: never });
  assert.equal(tools.browser, process.execPath);
});

test("an override directory without the pinned install is rejected naming the override and the remedy", async () => {
  await assert.rejects(
    locateTools({ WLG_MERMAID_DIR: process.cwd() + "/no-such-dir", WLG_MERMAID_BROWSER: process.execPath }),
    (e) => e instanceof DiagramToolError && /cannot read Mermaid CLI in WLG_MERMAID_DIR=/.test(e.message) && /unset it/.test(e.message),
  );
});

test("Highlight.js loads from the generator's own install by default and highlights", async () => {
  const engine = await loadHighlighter({});
  assert.equal(engine.version, PINNED_HLJS);
  assert.match(engine.highlight("javascript", "const a = 1;"), /<span class="hljs-keyword">const<\/span>/);
  assert.equal(engine.highlight("no-such-language", "x"), null);
});

test("a Highlight.js override that does not hold the pinned install is rejected naming the override", async () => {
  await assert.rejects(
    loadHighlighter({ WLG_HIGHLIGHT_JS_DIR: process.cwd() + "/no-such-dir" }),
    (e) => e instanceof ToolError && /cannot read Highlight\.js in WLG_HIGHLIGHT_JS_DIR=/.test(e.message) && /plaintext/.test(e.message),
  );
});
