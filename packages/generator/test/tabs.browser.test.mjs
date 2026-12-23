// Real-browser checks for Tabs. Run: node --test packages/generator/test/tabs.browser.test.mjs
// 1. A page produced by the PUBLIC generator command works as one standalone file opened from disk, with and without JavaScript.
// 2. The built UI package's public client works in a host page that Generator never touches (served over loopback HTTP).
// Needs Edge/Chrome (CHROME_PATH or a standard install path); skipped, with a reason, otherwise. Scratch lives in the OS temp directory.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createServer } from "node:http";
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve, extname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";
import { navigateFile } from "./support/navigate-file.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let base, generated, dist;
before(() => {
  base = mkdtempSync(join(tmpdir(), "tabs-browser-"));
  const json = join(base, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  const files = {
    "n1.json": { type: "note", label: "First", body: "First panel body" },
    "n2.json": { type: "note", label: "Second", body: "Second panel body" },
    "c.json": { type: "code", language: "plaintext", source: "echo third\n" },
    "tabs.json": { type: "tabs", label: "Demo", panels: [
      { label: "One", content: [{ ref: "n1.json" }] },
      { label: "Two", content: [{ ref: "n2.json" }] },
      { label: "Three", content: [{ ref: "c.json" }] },
    ] },
    "page.json": { title: "Tabs browser", components: ["tabs.json"] },
  };
  for (const [name, value] of Object.entries(files)) writeFileSync(join(json, name), JSON.stringify(value));
  generated = join(base, "document.html");
  const env = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
  const r = spawnSync(process.execPath, [join(repo, "packages", "generator", "cli.mjs"), join(json, "page.json"), generated], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  dist = join(base, "dist");
  const built = spawnSync(process.execPath, [join(repo, "packages", "ui", "build-dist.mjs"), "--out", dist], { encoding: "utf8" });
  assert.equal(built.status, 0, built.stderr);
});
after(() => { rmSync(base, { recursive: true, force: true }); });

const KEYS = { ArrowRight: 39, ArrowLeft: 37, Home: 36, End: 35 };
async function press(b, key) {
  const vk = KEYS[key];
  await b.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(80);
}
function session(t) {
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  return async (timeouts) => {
    b = await launchBrowser({ browserPath, timeouts });
    await b.send("Emulation.setDeviceMetricsOverride", { width: 1000, height: 800, deviceScaleFactor: 1, mobile: false });
    await b.send("Page.enable");
    await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));" });
    return b;
  };
}
const visible = (b, id) => b.evaluate(`(() => { const e = document.getElementById(${JSON.stringify(id)}); return !!e && !e.hidden && e.getClientRects().length > 0; })()`);

test("generated page opened from disk: one standalone file, keyboard and click switch panels", browserSkip, async (t) => {
  const b = await session(t)();
  await navigateFile(b, generated);
  await sleep(200);
  assert.equal(await b.evaluate(`document.querySelectorAll('script[src], link[href]').length`), 0, "no external files");
  assert.equal(await b.evaluate(`document.querySelector('[data-wlg-tabs]').hasAttribute('data-wlg-tabs-ready')`), true);
  assert.equal(await b.evaluate(`getComputedStyle(document.querySelector('[role=tablist]')).display !== 'none'`), true);
  assert.deepEqual([await visible(b, "wlg-tabs-1-panel-1"), await visible(b, "wlg-tabs-1-panel-2"), await visible(b, "wlg-tabs-1-panel-3")], [true, false, false]);
  await b.evaluate(`document.getElementById('wlg-tabs-1-tab-1').focus()`);
  await press(b, "ArrowRight");
  assert.equal(await b.evaluate(`document.activeElement.id`), "wlg-tabs-1-tab-2");
  assert.deepEqual([await visible(b, "wlg-tabs-1-panel-1"), await visible(b, "wlg-tabs-1-panel-2")], [false, true]);
  await press(b, "End");
  assert.equal(await b.evaluate(`document.activeElement.id`), "wlg-tabs-1-tab-3");
  await press(b, "ArrowRight");
  assert.equal(await b.evaluate(`document.activeElement.id`), "wlg-tabs-1-tab-1", "wraps around");
  await b.evaluate(`document.getElementById('wlg-tabs-1-tab-2').click()`);
  assert.equal(await b.evaluate(`document.getElementById('wlg-tabs-1-tab-2').getAttribute('aria-selected')`), "true");
  assert.equal(await b.evaluate(`document.getElementById('wlg-tabs-1-tab-2').tabIndex + ',' + document.getElementById('wlg-tabs-1-tab-1').tabIndex`), "0,-1");
  assert.deepEqual(await b.evaluate(`window.__errs`), []);
});

test("generated page without JavaScript: the tab list is hidden and every panel stays readable", browserSkip, async (t) => {
  const b = await session(t)();
  await b.send("Emulation.setScriptExecutionDisabled", { value: true });
  await navigateFile(b, generated);
  await sleep(200);
  assert.equal(await b.evaluate(`getComputedStyle(document.querySelector('[role=tablist]')).display`).catch(() => "unreadable"), "none");
  assert.deepEqual([await visible(b, "wlg-tabs-1-panel-1"), await visible(b, "wlg-tabs-1-panel-2"), await visible(b, "wlg-tabs-1-panel-3")], [true, true, true]);
});

const TYPES = { ".css": "text/css", ".mjs": "text/javascript", ".html": "text/html" };
async function host() {
  const { render } = await import(pathToFileURL(join(dist, "components", "tabs", "tabs.mjs")).href);
  const panel = (label) => ({ type: "tab-panel", label, children: { content: [{ type: "paragraph" }] } });
  const group = (n, label) => render({ type: "tabs", label, children: { panel: [panel("A"), panel("B")] } }, { n, renderChild: () => `<p>Host content ${n}</p>` });
  const page = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Host</title>
<link rel="stylesheet" href="/ui/base.css"><link rel="stylesheet" href="/ui/components/tabs/tabs.css"></head>
<body style="background:var(--paper);color:var(--ink)"><main>${group(1, "First")}<div id="late"></div><template id="t">${group(2, "Late")}</template></main>
<script type="module">
  import { initTabs } from '/ui/components/tabs/client.mjs';
  window.initTabs = initTabs;
  initTabs(document);
</script></body></html>`;
  const server = createServer((req, res) => {
    const path = req.url.split("?")[0];
    try {
      if (path === "/") { res.writeHead(200, { "content-type": TYPES[".html"] }).end(page); return; }
      if (!path.startsWith("/ui/") || path.includes("..")) { res.writeHead(404).end(); return; }
      const file = path === "/ui/base.css" ? join(dist, "base.css") : join(dist, path.slice(4));
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "application/octet-stream" }).end(readFileSync(file));
    } catch { res.writeHead(404).end(); }
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => { server.closeAllConnections(); server.close(r); }) };
}

test("the built UI client works in a host page without Generator: scoped init, late root, no double wiring", browserSkip, async (t) => {
  const h = await host();
  t.after(() => h.close());
  // The first HTTP navigation of a fresh profile can take over 20 s on some machines (the request reaches this server late), so it gets a wider bound.
  const b = await session(t)({ command: 60000 });
  await b.send("Page.navigate", { url: h.url });
  for (let i = 0; i < 600 && !(await b.evaluate(`document.querySelector('[data-wlg-tabs-ready]') !== null`).catch(() => false)); i++) await sleep(50);
  assert.equal(await b.evaluate(`document.querySelectorAll('[data-wlg-tabs-ready]').length`), 1);
  assert.equal(await b.evaluate(`document.documentElement.classList.contains('wlg-js') || !!window.WLG || !!window.WLGTabs`), false, "no global enhancement state");
  assert.equal(await b.evaluate(`getComputedStyle(document.body).getPropertyValue('--paper').trim().startsWith('#')`), true, "styled base loaded");
  await b.evaluate(`document.getElementById('wlg-tabs-1-tab-1').focus()`);
  await press(b, "ArrowRight");
  assert.equal(await b.evaluate(`document.activeElement.id`), "wlg-tabs-1-tab-2");
  // A group inserted later is wired by calling init on its own root; the first group stays untouched.
  await b.evaluate(`(() => { const f = document.getElementById('t').content.cloneNode(true); window.__late = f.firstElementChild; document.getElementById('late').append(f); })()`);
  assert.equal(await b.evaluate(`window.__late.hasAttribute('data-wlg-tabs-ready')`), false, "not enhanced before init");
  assert.equal(await b.evaluate(`getComputedStyle(window.__late.querySelector('[role=tablist]')).display`), "none", "readable until wired");
  const counts = await b.send("Runtime.evaluate", { expression: `(() => {
      window.initTabs(window.__late); window.initTabs(document);
      const late = window.__late, obs = new MutationObserver(() => {});
      obs.observe(late, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
      late.querySelectorAll('[role=tab]')[1].click();
      const changes = obs.takeRecords().length; obs.disconnect();
      return [changes, document.querySelectorAll('[data-wlg-tabs-ready]').length, document.getElementById('wlg-tabs-1-panel-2').hidden];
    })()`, returnByValue: true });
  assert.deepEqual(counts.result.value, [2, 2, false], "one handler per tab, both groups enhanced, the first group unchanged");
  assert.deepEqual(await b.evaluate(`window.__errs`), []);
});
