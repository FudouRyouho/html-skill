// Real-browser tests for the generated page with `"index": true`, alone and with `"themePicker": true`.
// Run: node --test packages/generator/test/page-index-flag.browser.test.mjs. Needs Edge/Chrome (CHROME_PATH or a standard install path); skipped, with a reason, otherwise.
// Engine-free. Scratch lives in the OS temp directory. The index schema is an OPEN QUESTION; only the flag's behaviour is checked here.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
const LONG = "A paragraph long enough to make the page scroll. ".repeat(40);
const sec = (title, level) => ({ type: "section", title, level, content: [{ type: "paragraph", text: LONG }, { type: "paragraph", text: LONG }] });
const files = {
  "a.json": sec("Alpha", 2), "b.json": sec("Alpha detail", 3), "c.json": sec("Beta", 2), "d.json": sec("Gamma", 2), "e.json": sec("Gamma detail", 3),
};
const comps = Object.keys(files);
let base, indexed, both;
function generate(name, page) {
  const root = join(base, name);
  const json = join(root, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  for (const [f, v] of Object.entries({ ...files, "page.json": { title: "Index browser page", components: comps, ...page } })) writeFileSync(join(json, f), JSON.stringify(v));
  const out = join(root, "document.html");
  const env = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
  const r = spawnSync(process.execPath, [script, join(json, "page.json"), out], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return out;
}
before(() => { base = mkdtempSync(join(tmpdir(), "page-index-browser-")); indexed = generate("i", { index: true }); both = generate("b", { index: true, themePicker: true }); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (b, expr) => JSON.parse(await b.evaluate(`JSON.stringify(${expr})`));

for (const [label, getFile] of [["index", () => indexed], ["index + themePicker", () => both]]) {
  for (const [w, h] of [[1440, 900], [390, 844]]) {
    test(`browser ${w}x${h} (${label}): no overflow, no script errors, links reach their headings and the current one is marked`, browserSkip, async (t) => {
      const b = await launchBrowser({ browserPath });
      t.after(async () => { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); });
      await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
      await b.send("Page.enable");
      await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));" });
      await b.send("Page.navigate", { url: pathToFileURL(getFile()).href });
      for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
      await sleep(400);
      const m = await j(b, `(()=>{const de=document.documentElement,nav=document.querySelector('.wlg-pn'),sum=nav.querySelector('summary');
        return {errs:window.__errs,docScroll:de.scrollWidth,inner:innerWidth,navRight:nav.getBoundingClientRect().right,
          links:[...nav.querySelectorAll('.wlg-pn__list a')].map(a=>[a.textContent,a.getAttribute('href')]),
          sumShown:getComputedStyle(sum).display!=='none',open:nav.querySelector('details').open,
          picker:!!document.querySelector('.tp-bar')};})()`);
      assert.deepEqual(m.errs, []);
      assert.ok(m.docScroll <= m.inner, `page overflows horizontally: ${m.docScroll} > ${m.inner}`);
      assert.ok(m.navRight <= m.inner + 1);
      assert.deepEqual(m.links, [["Alpha", "#alpha"], ["Alpha detail", "#alpha-detail"], ["Beta", "#beta"], ["Gamma", "#gamma"], ["Gamma detail", "#gamma-detail"]]);
      assert.equal(m.picker, label.includes("themePicker"));
      // With an index the page container is wider than the 46rem breakpoint of page-index.css on desktop (S7): side-by-side form (no summary, always open);
      // on a phone the stacked collapsible form. Real-pointer side-by-side geometry is covered by packages/generator/test/layout-fixes.browser.test.mjs.
      const wide = w >= 1024;
      if (wide) {
        assert.equal(m.sumShown, false, "side-by-side form: the summary is hidden");
        assert.equal(m.open, true);
      } else {
        assert.ok(m.sumShown, "stacked form: the summary is visible");
        assert.equal(m.open, false, "stacked form starts collapsed once navigation.js measured it");
      }
      // Open it and choose a link: the heading is reached, the index closes again, the current link is marked.
      if (!wide) {
        await b.evaluate("document.querySelector('.wlg-pn summary').click()");
        await sleep(200);
      }
      assert.equal(await b.evaluate("document.querySelector('.wlg-pn details').open"), true);
      await b.evaluate("document.querySelector('.wlg-pn a[href=\"#gamma\"]').click()");
      await sleep(600);
      const hit = await j(b, `(()=>{const a=document.querySelector('.wlg-pn a[href="#gamma"]'),t=document.getElementById('gamma').getBoundingClientRect().top;
        return {hash:location.hash,top:t,current:[...document.querySelectorAll('.wlg-pn [aria-current]')].map(x=>x.getAttribute('href')),closed:!document.querySelector('.wlg-pn details').open,
          clearOfNav:t>=document.querySelector('.wlg-pn').getBoundingClientRect().bottom-1};})()`);
      assert.equal(hit.hash, "#gamma");
      assert.ok(hit.top >= 0 && hit.top < h, `heading in viewport (top=${hit.top})`);
      assert.deepEqual(hit.current, ["#gamma"]);
      assert.equal(hit.closed, !wide ? true : false, wide ? "the side-by-side index stays open" : "choosing a link closes the stacked index");
      if (!wide) assert.ok(hit.clearOfNav, "the sticky index does not cover the target heading");
      if (label.includes("themePicker")) {
        // After scrolling the picker bar is compact and takes the left edge and width of the index.
        const bar = await j(b, `(()=>{const a=document.querySelector('.tp-bar').getBoundingClientRect(),n=document.querySelector('.wlg-pn').getBoundingClientRect();return {compact:document.querySelector('.tp-bar').hasAttribute('data-compact'),dl:Math.abs(a.left-n.left),dw:Math.abs(a.width-n.width)};})()`);
        assert.ok(bar.compact, "compact after scroll");
        assert.ok(bar.dl <= 1.5 && bar.dw <= 1.5, `compact bar aligns with the index: ${JSON.stringify(bar)}`);
      }
    });
  }
}
