// Real-browser checks for generated `section` pages. Run: node --test packages/generator/test/section-component.browser.test.mjs
// Needs Edge/Chrome (CHROME_PATH or a standard install path); skipped, with a reason, otherwise. Engine-free. Scratch lives in the OS temp directory.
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
let base, page;
const WIDE = "A table whose cells hold a long sentence that has to wrap or scroll but never push the page wider than the viewport";
const files = {
  "overview.json": { type: "section", title: "Overview", level: 2, content: [
    { type: "paragraph", text: [{ text: "See " }, { link: "wide-table", text: "the wide table" }, { text: " and " }, { code: "a-very-long-inline-code-run-without-any-break-opportunity-at-all-1234567890" }, { text: "." }] },
    { type: "list", ordered: true, items: ["one", "two"] },
    { ref: "note.json" },
  ] },
  "wide.json": { type: "section", title: "Wide table", level: 3, content: [
    { ref: "tables/wide.json" },
  ] },
  "tables/wide.json": { type: "table", caption: "Wide", columns: ["Name", "Description", "Default", "Where used", "Notes"], rows: [
    ["alpha", WIDE, "yes", "everywhere", "none"],
    ["beta", "https-looking-but-plain-text-without-spaces-0123456789012345678901234567890123456789", "no", "nowhere", "x"],
  ] },
  "note.json": { type: "note", label: "Note", body: "A note inside a section." },
  "page.json": { title: "Sections browser page", components: ["overview.json", "wide.json"] },
};
before(() => {
  base = mkdtempSync(join(tmpdir(), "section-browser-"));
  const json = join(base, "artifacts", "json");
  mkdirSync(join(json, "tables"), { recursive: true });
  for (const [name, v] of Object.entries(files)) writeFileSync(join(json, name), JSON.stringify(v));
  page = join(base, "document.html");
  const env = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
  const r = spawnSync(process.execPath, [script, join(json, "page.json"), page], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
});
after(() => { rmSync(base, { recursive: true, force: true }); });

const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const j = async (b, expr) => JSON.parse(await b.evaluate(`JSON.stringify(${expr})`));

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`browser ${w}x${h}: no page overflow; the table scrolls inside its own wrapper; headings, link and note render`, browserSkip, async (t) => {
    const b = await launchBrowser({ browserPath });
    t.after(async () => { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); });
    await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await b.send("Page.enable");
    await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));" });
    await b.send("Page.navigate", { url: pathToFileURL(page).href });
    for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
    await sleep(300);
    const m = await j(b, `(()=>{
      const de=document.documentElement, wrap=document.querySelector('.doc-table-wrap'), table=wrap.querySelector('table'), wr=wrap.getBoundingClientRect();
      return {
        docScroll:de.scrollWidth, inner:innerWidth, bodyScroll:document.body.scrollWidth,
        wrapClient:wrap.clientWidth, wrapScroll:wrap.scrollWidth, wrapRight:wr.right, tableWidth:table.getBoundingClientRect().width,
        sectionOverflow:[...document.querySelectorAll('.doc-section')].filter(s=>s.getBoundingClientRect().right>innerWidth+1).length,
        headings:[...document.querySelectorAll('.doc-section>:is(h2,h3,h4)')].map(x=>[x.tagName,x.id]),
        labelled:[...document.querySelectorAll('section.doc-section')].every(s=>document.getElementById(s.getAttribute('aria-labelledby'))?.parentElement===s),
        th:[...wrap.querySelectorAll('th[scope=col]')].map(x=>x.getBoundingClientRect().width>0),
        caption:wrap.querySelector('caption').textContent, regionName:document.getElementById(wrap.getAttribute('aria-labelledby')).textContent,
        noteInside:!!document.querySelector('.doc-section .wlg-note'), errs:window.__errs,
        codeRight:document.querySelector('.doc-code').getBoundingClientRect().right,
      };
    })()`);
    assert.deepEqual(m.errs, []);
    assert.ok(m.docScroll <= m.inner, `page overflows horizontally: ${m.docScroll} > ${m.inner}`);
    assert.ok(m.bodyScroll <= m.inner, `body overflows: ${m.bodyScroll} > ${m.inner}`);
    assert.equal(m.sectionOverflow, 0);
    assert.ok(m.wrapRight <= m.inner + 1, "the table wrapper stays inside the viewport");
    assert.ok(m.codeRight <= m.inner + 1, "a long inline code run wraps instead of overflowing");
    if (w < 600) {
      assert.ok(m.wrapScroll > m.wrapClient, `narrow: the table must scroll inside its wrapper (${m.wrapScroll} vs ${m.wrapClient})`);
      assert.ok(m.tableWidth > m.wrapClient);
    }
    assert.deepEqual(m.headings, [["H2", "overview"], ["H3", "wide-table"]]);
    assert.ok(m.labelled);
    assert.deepEqual(m.th, [true, true, true, true, true]);
    assert.equal(m.caption, "Wide");
    assert.equal(m.regionName, "Wide");
    assert.ok(m.noteInside);
    // The in-page link goes to its heading.
    await b.evaluate("document.querySelector('a.doc-link').click()");
    await sleep(300);
    const hit = await j(b, "({hash:location.hash,top:document.getElementById('wide-table').getBoundingClientRect().top})");
    assert.equal(hit.hash, "#wide-table");
    assert.ok(hit.top >= 0 && hit.top < h, `the target is inside the viewport (top=${hit.top})`);
    // The wrapper is a keyboard-reachable scroll region.
    assert.equal(await b.evaluate("document.querySelector('.doc-table-wrap').tabIndex"), 0);
  });
}

// A 300-character unbroken word in every text position must not widen the page (table cells scroll inside their wrapper).
const LONG = "W".repeat(300);
for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`browser ${w}x${h}: a 300-character word in a paragraph, list item, heading, link and table cell does not widen the page`, browserSkip, async (t) => {
    const dir = mkdtempSync(join(tmpdir(), "section-longword-"));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const json = join(dir, "artifacts", "json");
    mkdirSync(json, { recursive: true });
    const lw = {
      "a.json": { type: "section", title: LONG, level: 2, content: [
        { type: "paragraph", text: LONG },
        { type: "paragraph", text: [{ text: "See " }, { link: "b", text: LONG }] },
        { type: "list", ordered: false, items: [LONG, [{ text: LONG }]] },
        { ref: "tables/long.json" },
      ] },
      "tables/long.json": { type: "table", caption: "Long", columns: ["Name", "Value"], rows: [["x", LONG]] },
      "b.json": { type: "section", title: "B", level: 2, content: [{ type: "paragraph", text: "b" }] },
      "page.json": { title: "Long words", components: ["a.json", "b.json"] },
    };
    mkdirSync(join(json, "tables"), { recursive: true });
    for (const [name, v] of Object.entries(lw)) writeFileSync(join(json, name), JSON.stringify(v));
    const out = join(dir, "document.html");
    const env = { ...process.env };
    for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
    const r = spawnSync(process.execPath, [script, join(json, "page.json"), out], { encoding: "utf8", env });
    assert.equal(r.status, 0, r.stderr);
    const b = await launchBrowser({ browserPath });
    t.after(async () => { const c = await b.cleanup(); if (!c.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); });
    await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await b.send("Page.enable");
    await b.send("Page.navigate", { url: pathToFileURL(out).href });
    for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
    await sleep(300);
    const m = await j(b, `(()=>{
      const wrap=document.querySelector('.doc-table-wrap'), r=(s)=>[...document.querySelectorAll(s)].map(e=>Math.round(e.getBoundingClientRect().right));
      return { doc:document.documentElement.scrollWidth, inner:innerWidth, body:document.body.scrollWidth, wrapRight:wrap.getBoundingClientRect().right,
        p:r('p.doc-p'), li:r('.doc-list li'), h:r('.doc-section>h2'), a:r('a.doc-link'), wrapScrolls:wrap.scrollWidth>wrap.clientWidth };
    })()`);
    assert.ok(m.doc <= m.inner, `page overflows horizontally: ${m.doc} > ${m.inner}`);
    assert.ok(m.body <= m.inner, `body overflows: ${m.body} > ${m.inner}`);
    assert.ok(m.wrapRight <= m.inner + 1, "table wrapper inside the viewport");
    for (const k of ["p", "li", "h", "a"]) for (const x of m[k]) assert.ok(x <= m.inner + 1, `${k} right edge ${x} > ${m.inner}`);
  });
}
