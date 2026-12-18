// Real-Edge checks for the cheap layout fixes of generated pages (odd/tasks/text-components.md S7):
//  (a) with `themePicker: true` the bar uses the available page width on desktop;
//  (b) with `index: true` the page index sits on the LEFT of the reading column on desktop and stays stacked on a phone;
//  (c) inline code and paths in paragraphs and narrow table cells do not break inside a word segment.
// Run: node --test packages/generator/test/layout-fixes.browser.test.mjs. Needs Edge/Chrome (CHROME_PATH or a standard install path); skipped, with a reason, otherwise.
// Engine-free. Scratch lives in the OS temp directory. The pointer is a real one (Input.dispatchMouseEvent), not element.click().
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
const LONG = "A paragraph long enough to make the page scroll. ".repeat(30);
const sec = (title, level) => ({ type: "section", title, level, content: [{ type: "paragraph", text: LONG }, { type: "paragraph", text: LONG }] });
const files = {
  "a.json": { type: "section", title: "Alpha", level: 2, content: [
    { type: "paragraph", text: [{ text: "Read " }, { code: "docs/decisions.md" }, { text: " and " }, { code: "docs/architecture.md" }, { text: " first." }] },
    { ref: "tables/files.json" },
    { type: "paragraph", text: LONG },
  ] },
  "b.json": sec("Alpha detail", 3), "c.json": sec("Beta", 2), "d.json": sec("Gamma", 2),
};
// The table is its own component, referenced by section a (not a top-level component of the page).
const tables = { "tables/files.json": { type: "table", caption: "Files", columns: ["File", "Role", "Owner"], rows: [
  [[{ code: "docs/decisions.md" }], "Why things are the way they are", "everyone"],
  [[{ code: "docs/architecture.md" }], "How the parts fit together", "everyone"],
] } };
const comps = Object.keys(files);
let base;
const out = {};
function generate(name, page) {
  const root = join(base, name);
  const json = join(root, "artifacts", "json");
  mkdirSync(join(json, "tables"), { recursive: true });
  for (const [f, v] of Object.entries({ ...files, ...tables, "page.json": { title: "Layout fixes page", components: comps, ...page } })) writeFileSync(join(json, f), JSON.stringify(v));
  const file = join(root, "document.html");
  const env = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
  const r = spawnSync(process.execPath, [script, join(json, "page.json"), file], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return file;
}
before(() => {
  base = mkdtempSync(join(tmpdir(), "layout-fixes-"));
  out.plain = generate("plain", {});
  out.picker = generate("picker", { themePicker: true });
  out.index = generate("index", { index: true });
  out.both = generate("both", { index: true, themePicker: true });
});
after(() => { rmSync(base, { recursive: true, force: true }); });

const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (b, expr) => JSON.parse(await b.evaluate(`JSON.stringify(${expr})`));
async function open(t, file, w, h) {
  const b = await launchBrowser({ browserPath });
  t.after(async () => { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); });
  await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
  await b.send("Page.enable");
  await b.send("Page.navigate", { url: pathToFileURL(file).href });
  for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
  await sleep(500);
  return b;
}
async function realClick(b, selector) {
  const p = await j(b, `(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:"nearest"});const r=e.getBoundingClientRect();return {x:r.left+r.width/2,y:r.top+r.height/2}})()`);
  await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: p.x, y: p.y });
  await b.send("Input.dispatchMouseEvent", { type: "mousePressed", x: p.x, y: p.y, button: "left", clickCount: 1 });
  await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", x: p.x, y: p.y, button: "left", clickCount: 1 });
}

// ---- (b) index on the left ----
for (const [label, key] of [["index", "index"], ["index + themePicker", "both"]]) {
  for (const [w, h] of [[1440, 900], [1024, 768]]) {
    test(`browser ${w}x${h} (${label}): the index is LEFT of the reading column, no overlap, no overflow, links navigate, aria-current follows`, browserSkip, async (t) => {
      const b = await open(t, out[key], w, h);
      const m = await j(b, `(()=>{const n=document.querySelector('.wlg-pn').getBoundingClientRect(),body=document.querySelector('.wlg-pn-body').getBoundingClientRect(),p=document.querySelector('.wlg-pn-body .doc-p').getBoundingClientRect(),
        sum=getComputedStyle(document.querySelector('.wlg-pn summary')).display;
        return {nl:n.left,nr:n.right,nt:n.top,bl:body.left,pw:p.width,pt:p.top,doc:document.documentElement.scrollWidth,inner:innerWidth,sum,open:document.querySelector('.wlg-pn details').open};})()`);
      assert.ok(m.nr <= m.bl + 0.5, `index (right ${m.nr}) must not overlap the text column (left ${m.bl})`);
      assert.ok(m.nl < m.bl, "the index is on the left");
      assert.equal(m.sum, "none", "side-by-side form: no collapsible summary");
      assert.equal(m.open, true);
      assert.ok(m.pw <= 56 * 16 && m.pw >= 20 * 16, `comfortable measure for the reading column, got ${m.pw}px`);
      assert.ok(m.doc <= m.inner, `no horizontal overflow: ${m.doc} > ${m.inner}`);
      await realClick(b, '.wlg-pn a[href="#gamma"]');
      await sleep(700);
      const hit = await j(b, `({hash:location.hash,top:document.getElementById('gamma').getBoundingClientRect().top,cur:[...document.querySelectorAll('.wlg-pn [aria-current]')].map(x=>x.getAttribute('href'))})`);
      assert.equal(hit.hash, "#gamma");
      assert.ok(hit.top >= 0 && hit.top < h, `heading reached (top ${hit.top})`);
      assert.deepEqual(hit.cur, ["#gamma"]);
    });
  }
  test(`browser 390x844 (${label}): the index stays stacked above the text, no overflow`, browserSkip, async (t) => {
    const b = await open(t, out[key], 390, 844);
    const m = await j(b, `(()=>{const n=document.querySelector('.wlg-pn').getBoundingClientRect(),body=document.querySelector('.wlg-pn-body').getBoundingClientRect();
      return {nb:n.bottom,bt:body.top,nl:n.left,bl:body.left,doc:document.documentElement.scrollWidth,inner:innerWidth,sum:getComputedStyle(document.querySelector('.wlg-pn summary')).display};})()`);
    assert.ok(m.nb <= m.bt + 0.5, "stacked: the index is above the text");
    assert.ok(Math.abs(m.nl - m.bl) <= 1);
    assert.notEqual(m.sum, "none");
    assert.ok(m.doc <= m.inner, `no horizontal overflow: ${m.doc} > ${m.inner}`);
  });
}

// ---- (a) picker bar width ----
test("browser 1440x900 (themePicker only): the bar uses the available page width, wider than the 42rem reading column; compact it sits on the reading column", browserSkip, async (t) => {
  const b = await open(t, out.picker, 1440, 900);
  const m = await j(b, `(()=>{const r=document.querySelector('.tp-bar').getBoundingClientRect();return {w:r.width,l:r.left,r:r.right,inner:document.documentElement.clientWidth};})()`);
  assert.ok(m.w > 42 * 16 + 100, `bar ${m.w}px must be wider than the reading column`);
  assert.ok(m.l >= 0 && m.r <= m.inner + 0.5);
  assert.ok(m.w >= Math.min(72 * 16, m.inner - 2 * 40) - 2, `bar ${m.w}px uses the available width (viewport ${m.inner})`);
  await b.evaluate("scrollTo(0,400)");
  await sleep(500);
  const c = await j(b, `(()=>{const r=document.querySelector('.tp-bar').getBoundingClientRect(),cs=getComputedStyle(document.querySelector('main')),mr=document.querySelector('main').getBoundingClientRect();
    return {compact:document.querySelector('.tp-bar').hasAttribute('data-compact'),dl:Math.abs(r.left-(mr.left+parseFloat(cs.paddingLeft))),w:r.width,doc:document.documentElement.scrollWidth,inner:innerWidth};})()`);
  assert.ok(c.compact);
  assert.ok(c.dl <= 1.5, `compact bar left aligns with the reading column (${c.dl})`);
  assert.ok(c.w <= 42 * 16, `compact bar is the reading column width (${c.w})`);
  assert.ok(c.doc <= c.inner);
});
test("browser 1440x900 (index + themePicker): the bar spans the page, the compact bar sits on the index", browserSkip, async (t) => {
  const b = await open(t, out.both, 1440, 900);
  const m = await j(b, `(()=>{const r=document.querySelector('.tp-bar').getBoundingClientRect(),n=document.querySelector('.wlg-pn').getBoundingClientRect(),body=document.querySelector('.wlg-pn-body').getBoundingClientRect();return {cw:document.documentElement.clientWidth,bl:r.left,br:r.right,nl:n.left,bodyR:body.right};})()`);
  // Above 75rem the page is uncapped and the index sits at the gutter (as on the validated Document page board, commit aec3658); the 72rem bar stays centered over it.
  assert.ok(Math.abs(m.bl - (m.cw - m.br)) <= 1.5, "the bar is centered over the page");
  assert.ok(m.br >= m.bodyR - 1.5, "the bar reaches the right edge of the text column");
  assert.ok(m.br - m.bl >= 72 * 16 - 2, `the bar spans the page width (${m.br - m.bl}px)`);
  await b.evaluate("scrollTo(0,500)");
  await sleep(500);
  const c = await j(b, `(()=>{const r=document.querySelector('.tp-bar').getBoundingClientRect(),n=document.querySelector('.wlg-pn').getBoundingClientRect();return {compact:document.querySelector('.tp-bar').hasAttribute('data-compact'),dl:Math.abs(r.left-n.left),dw:Math.abs(r.width-n.width),bb:r.bottom,nt:n.top};})()`);
  assert.ok(c.compact && c.dl <= 1.5 && c.dw <= 1.5, JSON.stringify(c));
  assert.ok(c.bb <= c.nt + 0.5, "the compact bar stays above the index");
});

// ---- (c) no break inside word segments ----
for (const key of ["plain", "both"]) {
  for (const [w, h] of [[390, 844], [1440, 900]]) {
    test(`browser ${w}x${h} (${key}): paths in a paragraph and in a narrow table cell do not break inside "decisions" / "architecture"; no page overflow; copy text unchanged`, browserSkip, async (t) => {
      const b = await open(t, out[key], w, h);
      const m = await j(b, `(()=>{
        const lines=(scope,seg)=>{const res=[];const wk=document.createTreeWalker(scope,NodeFilter.SHOW_TEXT);let n;
          while((n=wk.nextNode())){const i=n.data.indexOf(seg);if(i<0)continue;const r=document.createRange();r.setStart(n,i);r.setEnd(n,i+seg.length);
            const tops=new Set([...r.getClientRects()].filter(x=>x.width>0).map(x=>Math.round(x.top)));res.push(tops.size);}return res;};
        const p=document.querySelector('.doc-section>p.doc-p'),td=document.querySelector('.doc-table tbody');
        const codes=[...document.querySelectorAll('code.doc-code')].map(c=>c.textContent);
        return {pd:lines(p,'decisions'),pa:lines(p,'architecture'),td:lines(td,'decisions'),ta:lines(td,'architecture'),codes,
          wbr:document.querySelectorAll('code.doc-code wbr').length,doc:document.documentElement.scrollWidth,inner:innerWidth,
          wrapRight:document.querySelector('.doc-table-wrap').getBoundingClientRect().right};})()`);
      for (const k of ["pd", "pa", "td", "ta"]) {
        assert.ok(m[k].length >= 1, k + " found");
        assert.ok(m[k].every((n) => n === 1), `${k}: segment broken over several lines ${JSON.stringify(m[k])}`);
      }
      assert.deepEqual(m.codes.slice(0, 2), ["docs/decisions.md", "docs/architecture.md"], "copy/selection text is unchanged");
      assert.ok(m.wbr > 0);
      assert.ok(m.doc <= m.inner, `no horizontal overflow ${m.doc} > ${m.inner}`);
      assert.ok(m.wrapRight <= m.inner + 1);
    });
  }
}
