// Real-browser edge cases for the Tabs client module (packages/ui/components/tabs/client.mjs). Run: node --test packages/generator/test/tabs-client.browser.test.mjs
// The module is served as written from the source tree over loopback HTTP to a bare host page; each scenario builds its own markup in the page.
// Needs Edge/Chrome (CHROME_PATH or a standard install path); skipped, with a reason, otherwise.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const clientSource = resolve(repo, "packages", "ui", "components", "tabs", "client.mjs");
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Host</title></head><body><div id="root"></div>
<script type="module">
  import { initTabs } from '/client.mjs';
  window.initTabs = initTabs;
  window.__ready = true;
</script></body></html>`;

async function host() {
  const server = createServer((req, res) => {
    if (req.url === "/") res.writeHead(200, { "content-type": "text/html" }).end(PAGE);
    else if (req.url === "/client.mjs") res.writeHead(200, { "content-type": "text/javascript" }).end(readFileSync(clientSource));
    else res.writeHead(404).end();
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return { url: `http://127.0.0.1:${server.address().port}/`, close: () => new Promise((r) => server.close(r)) };
}

async function open(t) {
  const h = await host();
  t.after(() => h.close());
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  b = await launchBrowser({ browserPath, timeouts: { command: 30000 } });
  await b.send("Page.enable");
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));" });
  await b.send("Page.navigate", { url: h.url });
  for (let i = 0; i < 80 && !(await b.evaluate("window.__ready === true").catch(() => false)); i++) await sleep(50);
  assert.equal(await b.evaluate("window.__ready === true"), true, "the module loaded");
  return b;
}

// Markup helpers live in the page; the test passes only a scenario body. Result is returned by value.
const HELPERS = `
  const mk = (id, count = 2, extra = {}) => {
    const group = document.createElement('section');
    group.setAttribute('data-wlg-tabs', '');
    group.id = id;
    let html = '<div role="tablist">';
    for (let i = 1; i <= count; i++) html += '<button id="' + id + '-t' + i + '" type="button" role="tab" aria-selected="' + (extra.selected === i ? 'true' : 'false') + '" aria-controls="' + id + '-p' + i + '">T' + i + '</button>';
    html += '</div>';
    for (let i = 1; i <= count; i++) html += '<div id="' + id + '-p' + i + '" role="tabpanel" aria-labelledby="' + id + '-t' + i + '"><p>P' + i + '</p></div>';
    group.innerHTML = html;
    return group;
  };
  const root = document.getElementById('root');
  root.replaceChildren();
  const key = (el, k, init = {}) => { const e = new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true, ...init }); el.dispatchEvent(e); return e.defaultPrevented; };
  const sel = (group) => Array.from(group.querySelectorAll(':scope > [role=tablist] > [role=tab]')).map((t) => t.getAttribute('aria-selected') === 'true' ? 1 : 0).join('');
  const hid = (group) => Array.from(group.querySelectorAll(':scope > [role=tabpanel]')).map((p) => p.hidden ? 1 : 0).join('');
`;
const scenario = (b, body) => b.send("Runtime.evaluate", { expression: `(() => { ${HELPERS} ${body} })()`, returnByValue: true }).then((r) => {
  if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails));
  return r.result.value;
});

test("selection: the first aria-selected true wins, none means the first tab, and tab stops follow the selection", browserSkip, async (t) => {
  const b = await open(t);
  const out = await scenario(b, `
    const a = mk('a', 3, { selected: 2 }), n = mk('n', 3), m = mk('m', 3, { selected: 3 });
    m.querySelector('#m-t1').setAttribute('aria-selected', 'true');
    root.append(a, n, m);
    window.initTabs(document);
    const stops = (g) => Array.from(g.querySelectorAll('[role=tab]')).map((x) => x.tabIndex).join();
    return { a: [sel(a), hid(a), stops(a)], n: [sel(n), hid(n), stops(n)], m: [sel(m), hid(m)] };`);
  assert.deepEqual(out.a, ["010", "101", "-1,0,-1"]);
  assert.deepEqual(out.n, ["100", "011", "0,-1,-1"]);
  assert.deepEqual(out.m, ["100", "011"], "of several marked tabs the first wins");
});

test("keys: arrows wrap, Home and End jump, focus follows; Ctrl, Alt and Meta combinations and other keys do nothing", browserSkip, async (t) => {
  const b = await open(t);
  const out = await scenario(b, `
    const g = mk('k', 3); root.append(g); window.initTabs(document);
    const tabs = g.querySelectorAll('[role=tab]');
    tabs[0].focus();
    const log = [];
    const step = (k, init) => { const prevented = key(document.activeElement, k, init); log.push([k + (init ? '+' + Object.keys(init)[0] : ''), prevented, sel(g), document.activeElement.id]); };
    step('ArrowLeft'); step('ArrowRight'); step('End'); step('Home'); step('ArrowRight');
    step('ArrowRight', { ctrlKey: true }); step('ArrowRight', { altKey: true }); step('ArrowRight', { metaKey: true }); step('End', { ctrlKey: true });
    step('a'); step('Enter'); step('ArrowDown'); step('Tab');
    return log;`);
  assert.deepEqual(out, [
    ["ArrowLeft", true, "001", "k-t3"], ["ArrowRight", true, "100", "k-t1"], ["End", true, "001", "k-t3"], ["Home", true, "100", "k-t1"], ["ArrowRight", true, "010", "k-t2"],
    ["ArrowRight+ctrlKey", false, "010", "k-t2"], ["ArrowRight+altKey", false, "010", "k-t2"], ["ArrowRight+metaKey", false, "010", "k-t2"], ["End+ctrlKey", false, "010", "k-t2"],
    ["a", false, "010", "k-t2"], ["Enter", false, "010", "k-t2"], ["ArrowDown", false, "010", "k-t2"], ["Tab", false, "010", "k-t2"],
  ]);
});

test("nesting: a nested group is wired on its own and the outer group never sees its tabs or panels", browserSkip, async (t) => {
  const b = await open(t);
  const out = await scenario(b, `
    const outer = mk('o', 2), inner = mk('i', 3);
    outer.querySelector('#o-p1').append(inner);
    root.append(outer); window.initTabs(document);
    outer.querySelector('#o-t1').focus();
    key(outer.querySelector('#o-t1'), 'End');
    const afterOuterEnd = [sel(outer), sel(inner), document.activeElement.id];
    outer.querySelector('#o-t1').click(); // the inner group lives in the first outer panel, which must be visible to take focus
    inner.querySelector('#i-t1').focus();
    key(inner.querySelector('#i-t1'), 'End');
    const afterInnerEnd = [sel(outer), sel(inner), document.activeElement.id];
    inner.querySelectorAll('[role=tab]')[0].click();
    return { ready: [outer.hasAttribute('data-wlg-tabs-ready'), inner.hasAttribute('data-wlg-tabs-ready')], afterOuterEnd, afterInnerEnd, innerAfterClick: sel(inner), outerPanels: hid(outer), innerPanels: hid(inner) };`);
  assert.deepEqual(out.ready, [true, true]);
  assert.deepEqual(out.afterOuterEnd, ["01", "100", "o-t2"], "outer keys do not move the inner selection");
  assert.deepEqual(out.afterInnerEnd, ["10", "001", "i-t3"], "inner keys do not move the outer selection");
  assert.equal(out.innerAfterClick, "100");
  assert.equal(out.outerPanels, "01", "only the outer selection decides the outer panels");
  assert.equal(out.innerPanels, "011");
});

test("invalid groups stay untouched: nothing hidden, no ready mark, no handlers; valid siblings still work", browserSkip, async (t) => {
  const b = await open(t);
  const out = await scenario(b, `
    const cases = {
      oneTab: mk('c1', 1),
      noId: (() => { const g = mk('c2'); g.querySelector('#c2-t2').removeAttribute('id'); return g; })(),
      dupTabId: (() => { const g = mk('c3'); g.querySelector('#c3-t2').id = 'c3-t1'; return g; })(),
      dupPanelId: (() => { const g = mk('c4'); g.querySelector('#c4-p2').id = 'c4-p1'; return g; })(),
      noControls: (() => { const g = mk('c5'); g.querySelector('#c5-t1').removeAttribute('aria-controls'); return g; })(),
      emptyControls: (() => { const g = mk('c6'); g.querySelector('#c6-t1').setAttribute('aria-controls', ''); return g; })(),
      missingTarget: (() => { const g = mk('c7'); g.querySelector('#c7-t1').setAttribute('aria-controls', 'nowhere'); return g; })(),
      wrongLabel: (() => { const g = mk('c8'); g.querySelector('#c8-p1').setAttribute('aria-labelledby', 'c8-t2'); return g; })(),
      sharedPanel: (() => { const g = mk('c9'); g.querySelector('#c9-t2').setAttribute('aria-controls', 'c9-p1'); return g; })(),
      extraPanel: (() => { const g = mk('c10'); const p = document.createElement('div'); p.setAttribute('role', 'tabpanel'); p.id = 'c10-p3'; g.append(p); return g; })(),
      twoLists: (() => { const g = mk('c11'); const l = document.createElement('div'); l.setAttribute('role', 'tablist'); g.append(l); return g; })(),
      noList: (() => { const g = mk('c12'); g.querySelector('[role=tablist]').removeAttribute('role'); return g; })(),
      tabOutsideList: (() => { const g = mk('c13'); const s = document.createElement('span'); s.id = 'c13-t2'; g.querySelector('#c13-t2').replaceWith(s); g.append(g.querySelector('#c13-t1')); return g; })(),
    };
    const valid = mk('v'); 
    root.append(...Object.values(cases), valid);
    window.initTabs(document);
    const report = {};
    for (const [name, g] of Object.entries(cases)) {
      g.querySelectorAll('[role=tab]').forEach((x) => x.click());
      report[name] = [g.hasAttribute('data-wlg-tabs-ready'), g.querySelectorAll('[hidden]').length, Array.from(g.querySelectorAll('[role=tab]')).some((x) => x.hasAttribute('tabindex'))];
    }
    valid.querySelectorAll('[role=tab]')[1].click();
    return { report, valid: [valid.hasAttribute('data-wlg-tabs-ready'), sel(valid), hid(valid)] };`);
  for (const [name, state] of Object.entries(out.report)) assert.deepEqual(state, [false, 0, false], name);
  assert.deepEqual(out.valid, [true, "01", "10"]);
  assert.deepEqual(await b.evaluate("window.__errs"), []);
});

test("init: the scope itself counts, repeating it adds no handlers, another copy's mark is respected, bad scopes throw", browserSkip, async (t) => {
  const b = await open(t);
  const out = await scenario(b, `
    const g = mk('r'); root.append(g);
    window.initTabs(g); window.initTabs(g); window.initTabs(document); window.initTabs(root);
    const obs = new MutationObserver(() => {});
    obs.observe(g, { subtree: true, attributes: true, attributeFilter: ['aria-selected'] });
    g.querySelectorAll('[role=tab]')[1].click();
    const changes = obs.takeRecords().length; obs.disconnect();
    const foreign = mk('f'); foreign[Symbol.for('html-skill.tabs.wired')] = true; root.append(foreign);
    window.initTabs(document);
    const errors = [];
    for (const bad of [null, undefined, {}, 'x', 3]) { try { window.initTabs(bad); errors.push('no error'); } catch (e) { errors.push(e.constructor.name); } }
    const empty = document.createElement('div'); window.initTabs(empty);
    return { selfWired: g.hasAttribute('data-wlg-tabs-ready'), changes, foreign: [foreign.hasAttribute('data-wlg-tabs-ready'), foreign.querySelectorAll('[hidden]').length], errors };`);
  assert.equal(out.selfWired, true);
  assert.equal(out.changes, 2, "one handler: one deselect and one select");
  assert.deepEqual(out.foreign, [false, 0], "a group wired by another copy of the module is left to it");
  assert.deepEqual(out.errors, ["TypeError", "TypeError", "TypeError", "TypeError", "TypeError"]);
});

test("a group wired only after insertion keeps working when its panels contain interactive content and later groups are added", browserSkip, async (t) => {
  const b = await open(t);
  const out = await scenario(b, `
    const first = mk('x'); first.querySelector('#x-p1').innerHTML = '<button id="inside">Inside</button>';
    root.append(first); window.initTabs(document);
    first.querySelector('#inside').click();
    const late = mk('y', 3); root.append(late);
    const before = late.hasAttribute('data-wlg-tabs-ready');
    window.initTabs(late);
    late.querySelectorAll('[role=tab]')[2].click();
    return { insideKeepsSelection: sel(first), before, late: [late.hasAttribute('data-wlg-tabs-ready'), sel(late), hid(late)], firstReady: first.hasAttribute('data-wlg-tabs-ready') };`);
  assert.equal(out.insideKeepsSelection, "10");
  assert.equal(out.before, false);
  assert.deepEqual(out.late, [true, "001", "110"]);
  assert.equal(out.firstReady, true);
});
