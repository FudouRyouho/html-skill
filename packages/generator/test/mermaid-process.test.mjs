// Process-handling tests for the Mermaid CLI runner. Run: node --test packages/generator/test/mermaid-process.test.mjs
// A fake CLI (no engine, no browser) spawns a grandchild that inherits stdout/stderr and outlives it, which is what a browser
// helper process can do. Before the fix the generator waited for the pipes to close ("close"), so such a grandchild hung it.
// What this proves: the runner no longer depends on the pipes closing. What it does NOT prove: that the real Mermaid CLI on
// Windows leaves a grandchild holding the pipes (that was not reproduced; the fake models the mechanism only).
// The fake grandchild runs in the OS temp directory: a grandchild whose cwd is the scratch directory would keep it locked on
// Windows, and the best-effort removal in renderMermaid would then leave it behind until that process exits.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, readdirSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderMermaid, locateTools, DiagramToolError } from "../mermaid.mjs";

let base;
const grandchildPids = [];
before(() => { base = mkdtempSync(join(tmpdir(), "mermaid-process-test-")); });
after(() => {
  for (const pid of grandchildPids) { try { process.kill(pid, "SIGKILL"); } catch { /* already gone */ } }
  rmSync(base, { recursive: true, force: true });
});

let n = 0;
/** Fake install whose cli.js spawns a pipe-holding grandchild (self-expiring after 15s), then `then`. */
function fakeInstall(then) {
  const dir = join(base, `fake${n++}`);
  const cliDir = join(dir, "node_modules", "@mermaid-js", "mermaid-cli");
  mkdirSync(join(cliDir, "src"), { recursive: true });
  mkdirSync(join(dir, "node_modules", "mermaid"), { recursive: true });
  writeFileSync(join(cliDir, "package.json"), JSON.stringify({ version: "12.2.0" }));
  writeFileSync(join(dir, "node_modules", "mermaid", "package.json"), JSON.stringify({ version: "12.4.1" }));
  const pidFile = join(dir, "grandchild.pid");
  writeFileSync(join(cliDir, "src", "cli.js"), `const {spawn}=require("child_process");const fs=require("fs");
const g=spawn(process.execPath,["-e","setTimeout(()=>{},15000)"],{cwd:require("os").tmpdir(),stdio:["ignore","inherit","inherit"],detached:true,windowsHide:true});
fs.writeFileSync(${JSON.stringify(pidFile)},String(g.pid));g.unref();
${then}
`);
  return { dir, pidFile };
}
const toolsFor = (dir) => locateTools({ WLG_MERMAID_DIR: dir, WLG_MERMAID_BROWSER: process.execPath });
const track = (pidFile) => { if (existsSync(pidFile)) grandchildPids.push(Number(readFileSync(pidFile, "utf8"))); };
const scratch = () => readdirSync(tmpdir()).filter((x) => x.startsWith("wlg-mermaid-")).sort();

test("a CLI that hangs and leaves a pipe-holding grandchild is stopped and reported as a timeout within a bound", { timeout: 20000 }, async () => {
  const before = scratch();
  const { dir, pidFile } = fakeInstall("setInterval(()=>{},1000);");
  const tools = await toolsFor(dir);
  const t0 = Date.now();
  await assert.rejects(renderMermaid(tools, "flowchart TD\nA-->B\n", process.env, { timeoutMs: 500, graceMs: 500 }), (e) => {
    assert.ok(e instanceof DiagramToolError);
    assert.match(e.message, /^Mermaid CLI did not finish within [\d.]+s and was stopped$/);
    return true;
  });
  track(pidFile);
  assert.ok(Date.now() - t0 < 8000, `returned after ${Date.now() - t0}ms`);
  assert.deepEqual(scratch(), before, "scratch directory removed");
});

test("a CLI that exits but leaves a pipe-holding grandchild does not hang the generator", { timeout: 20000 }, async () => {
  const { dir, pidFile } = fakeInstall("console.error('boom');process.exit(4);");
  const tools = await toolsFor(dir);
  const t0 = Date.now();
  await assert.rejects(renderMermaid(tools, "flowchart TD\nA-->B\n", process.env, { timeoutMs: 30000, graceMs: 500 }), (e) => {
    assert.ok(e instanceof DiagramToolError);
    assert.match(e.message, /^Mermaid CLI failed \(exit 4\): boom$/);
    return true;
  });
  track(pidFile);
  assert.ok(Date.now() - t0 < 8000, `returned after ${Date.now() - t0}ms`);
});

test("a CLI that finishes normally (no grandchild) still yields its output and exit code", { timeout: 20000 }, async () => {
  const dir = join(base, `ok${n++}`);
  const cliDir = join(dir, "node_modules", "@mermaid-js", "mermaid-cli");
  mkdirSync(join(cliDir, "src"), { recursive: true });
  mkdirSync(join(dir, "node_modules", "mermaid"), { recursive: true });
  writeFileSync(join(cliDir, "package.json"), JSON.stringify({ version: "12.2.0" }));
  writeFileSync(join(dir, "node_modules", "mermaid", "package.json"), JSON.stringify({ version: "12.4.1" }));
  writeFileSync(join(cliDir, "src", "cli.js"), `const fs=require("fs");const a=process.argv;fs.writeFileSync(a[a.indexOf("-o")+1],"<svg/>");`);
  const svg = await renderMermaid(await toolsFor(dir), "flowchart TD\nA-->B\n");
  assert.equal(svg, "<svg/>");
});
