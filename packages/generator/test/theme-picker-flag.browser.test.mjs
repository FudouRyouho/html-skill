// Real-browser tests for the generated page with `"themePicker": true`. Run: node --test packages/generator/test/theme-picker-flag.browser.test.mjs
// Needs Edge/Chrome (CHROME_PATH or a standard install path); skipped, with a reason, otherwise. Engine-free. Scratch lives in the OS temp directory.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";
import { navigateFile } from "./support/navigate-file.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
const SOURCE = "node packages/generator/cli.mjs page.json out.html\n";
let base, flagged, plain;
let n = 0;
/** Note + plaintext Code + Modal(Form) generated through the PUBLIC command. */
function generate(page) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  for (const d of ["notes", "code", "modals", "forms"]) mkdirSync(join(json, d), { recursive: true });
  const files = {
    "notes/tip.json": { type: "note", kind: "tip", label: "Tip", body: "Pick a theme with the button in the header." },
    "code/run.json": { type: "code", language: "plaintext", source: SOURCE },
    "modals/name.json": { type: "modal", title: "Display name", triggerLabel: "Set name", body: { ref: "forms/display-name.json" } },
    "forms/display-name.json": { type: "form", field: { label: "Name" } },
    "page.json": { title: "Picker flag page", components: ["notes/tip.json", "code/run.json", "modals/name.json"], ...page },
  };
  for (const [name, v] of Object.entries(files)) writeFileSync(join(json, name), JSON.stringify(v));
  const out = join(root, "document.html");
  const env = { ...process.env };
  for (const k of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[k];
  const r = spawnSync(process.execPath, [script, join(json, "page.json"), out], { encoding: "utf8", env });
  assert.equal(r.status, 0, r.stderr);
  return { out, html: readFileSync(out, "utf8") };
}
before(() => { base = mkdtempSync(join(tmpdir(), "theme-picker-flag-browser-")); flagged = generate({ themePicker: true }); plain = generate({}); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const KEYS = { Enter: [13, "\r"], Escape: [27, undefined] };
async function press(b, key) {
  const [vk, text] = KEYS[key];
  await b.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(150);
}
function session(t) {
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  return async (w, h) => {
    b = await launchBrowser({ browserPath });
    await b.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await b.send("Page.enable");
    return b;
  };
}
const ERROR_HOOK = "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));addEventListener('unhandledrejection',e=>__errs.push('rejection: '+e.reason));"
  + "const __ce=console.error;console.error=function(){__errs.push([].join.call(arguments,' '));__ce.apply(console,arguments)};";
async function open(b, file) {
  await b.send("Page.addScriptToEvaluateOnNewDocument", { source: ERROR_HOOK });
  await navigateFile(b, file);
  await sleep(300);
}
test("navigation waits for the requested file to finish loading", async () => {
  const url = pathToFileURL(flagged.out).href;
  const states = [
    { href: "about:blank", readyState: "complete" },
    { href: url, readyState: "loading" },
    { href: url, readyState: "complete" },
  ];
  const observed = [];
  const browser = {
    async send(method, params) {
      if (method === "Page.navigate") assert.equal(params.url, url);
      return {};
    },
    async evaluate(expression) {
      const { href, readyState } = states[observed.length];
      observed.push({ href, readyState });
      return Function("location", "document", `return (${expression});`)({ href }, { readyState });
    },
  };
  await open(browser, flagged.out);
  assert.deepEqual(observed, states);
});
const j = async (b, expr) => JSON.parse(await b.evaluate(`JSON.stringify(${expr})`));
/** A real pointer click at the centre of the element. */
async function realClick(b, selector) {
  const r = await j(b, `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  const ev = { x: r[0], y: r[1], button: "left", clickCount: 1 };
  await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r[0], y: r[1] });
  await b.send("Input.dispatchMouseEvent", { type: "mousePressed", ...ev });
  await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...ev });
  await sleep(250);
}
const PAPER = "getComputedStyle(document.body).backgroundColor";
const picker = "document.getElementById('theme-dialog')";
const docModal = "document.getElementById('modal-3-dialog')";
const AXES = "[document.documentElement.dataset.theme??null,document.documentElement.dataset.glass??null]";

test("browser: selected page theme survives picker cancel and a confirmed selection persists", { ...browserSkip, timeout: 30000 }, async (t) => {
  const selected = generate({ theme: "violet-haven", themePicker: true });
  const b = await session(t)(1440, 900);
  await open(b, selected.out);
  const initialAxes = await j(b, AXES);
  assert.equal(await b.evaluate(PAPER), "rgb(23, 24, 37)", "initial paper is Violet Haven");
  assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Violet Haven · Tinted Separation");

  await realClick(b, "#theme-open");
  assert.equal(await b.evaluate(`${picker}.open`), true);
  assert.equal(await b.evaluate("document.querySelector('input[name=theme]:checked').value"), "violet-haven");
  assert.equal(await b.evaluate("document.querySelector('input[name=glass]:checked').value"), "tinted-separation");
  await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
  assert.deepEqual(await j(b, AXES), ["polar-navy", "tinted-separation"]);
  assert.equal(await b.evaluate(PAPER), "rgb(237, 244, 255)");
  assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Violet Haven · Tinted Separation");
  await realClick(b, ".tp-actions button[value=cancel]");
  assert.equal(await b.evaluate(`${picker}.open`), false);
  assert.deepEqual(await j(b, AXES), initialAxes);
  assert.equal(await b.evaluate(PAPER), "rgb(23, 24, 37)");
  assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Violet Haven · Tinted Separation");

  await realClick(b, "#theme-open");
  assert.equal(await b.evaluate("document.querySelector('input[name=theme]:checked').value"), "violet-haven");
  assert.equal(await b.evaluate("document.querySelector('input[name=glass]:checked').value"), "tinted-separation");
  await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
  await realClick(b, ".tp-actions button[value=confirm]");
  assert.equal(await b.evaluate(`${picker}.open`), false);
  assert.deepEqual(await j(b, AXES), ["polar-navy", "tinted-separation"]);
  assert.equal(await b.evaluate(PAPER), "rgb(237, 244, 255)");
  assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Polar Navy · Tinted Separation");
  await realClick(b, "#theme-open");
  assert.equal(await b.evaluate("document.querySelector('input[name=theme]:checked').value"), "polar-navy");
  assert.equal(await b.evaluate("document.querySelector('input[name=glass]:checked').value"), "tinted-separation");
  assert.deepEqual(await j(b, "__errs"), []);
});

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`browser ${w}x${h}: offline, the adapter opens the picker, preview/confirm/cancel/escape/close work, document modal and exact copy still work`, browserSkip, async (t) => {
    const b = await session(t)(w, h);
    await open(b, flagged.out);
    assert.equal(await b.evaluate("performance.getEntriesByType('resource').length"), 0, "offline: no sub-resource load");
    assert.equal(await b.evaluate("document.documentElement.hasAttribute('data-theme')||document.documentElement.hasAttribute('data-glass')"), false);
    assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Graphite Mono · Tinted Separation");
    assert.equal(await b.evaluate("document.querySelector('.wlg-pn')"), null);
    const base0 = await b.evaluate(PAPER);

    // Opened by a REAL pointer click: the generator's adapter calls showModal().
    await realClick(b, "#theme-open");
    assert.equal(await b.evaluate(`${picker}.open`), true);
    assert.equal(await b.evaluate("document.activeElement.value+'/'+document.activeElement.name"), "graphite-mono/theme");
    await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
    await b.evaluate("document.querySelector('.tp-finish[data-glass=\"frosted-diffusion\"]').click()");
    assert.deepEqual(await j(b, AXES), ["polar-navy", "frosted-diffusion"]);
    const previewPaper = await b.evaluate(PAPER);
    assert.notEqual(previewPaper, base0);
    assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Graphite Mono · Tinted Separation");
    assert.equal(await b.evaluate("document.querySelector('[data-tp-note]').textContent"), "Preview, not applied yet: Polar Navy · Frosted Diffusion");

    // Cancel (real click): rolls back; the document started without the attributes, so they are absent again.
    await realClick(b, ".tp-actions button[value=cancel]");
    assert.equal(await b.evaluate(`${picker}.open`), false);
    assert.equal(await b.evaluate(PAPER), base0);
    assert.deepEqual(await j(b, AXES), [null, null], "Cancel restores attribute-absent, not explicit defaults");
    assert.equal(await b.evaluate("document.activeElement.id"), "theme-open", "focus returns to the trigger");

    // Escape: same.
    await realClick(b, "#theme-open");
    await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
    assert.equal(await b.evaluate(PAPER), previewPaper);
    await press(b, "Escape");
    assert.equal(await b.evaluate(`${picker}.open`), false);
    assert.equal(await b.evaluate(PAPER), base0);
    assert.deepEqual(await j(b, AXES), [null, null]);
    assert.equal(await b.evaluate("document.activeElement.id"), "theme-open");

    // Close icon: same.
    await realClick(b, "#theme-open");
    await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
    await realClick(b, ".tp-dialog .wlg-modal__close");
    assert.equal(await b.evaluate(`${picker}.open`), false);
    assert.deepEqual(await j(b, AXES), [null, null]);

    // Confirm keeps; a later Escape restores the CONFIRMED choice.
    await realClick(b, "#theme-open");
    await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
    await b.evaluate("document.querySelector('.tp-finish[data-glass=\"frosted-diffusion\"]').click()");
    await realClick(b, ".tp-actions button[value=confirm]");
    assert.equal(await b.evaluate(`${picker}.open`), false);
    assert.equal(await b.evaluate(PAPER), previewPaper);
    assert.deepEqual(await j(b, AXES), ["polar-navy", "frosted-diffusion"]);
    assert.equal(await b.evaluate("document.querySelector('[data-tp-applied]').textContent"), "Polar Navy · Frosted Diffusion");
    assert.equal(await b.evaluate("document.activeElement.id"), "theme-open");
    await realClick(b, "#theme-open");
    await b.evaluate("document.querySelector('.tp-card[data-theme=\"graphite-mono\"]').click()");
    await press(b, "Escape");
    assert.deepEqual(await j(b, AXES), ["polar-navy", "frosted-diffusion"]);

    // The document's own modal under the confirmed theme.
    await realClick(b, ".modal-host [data-wlg-modal-open]");
    assert.equal(await b.evaluate(`${docModal}.open`), true);
    assert.equal(await b.evaluate("document.activeElement.id"), "modal-3-field");
    await press(b, "Enter");
    assert.equal(await b.evaluate(`${docModal}.open`), true, "blank is rejected");
    await b.send("Input.insertText", { text: "Grace" });
    await press(b, "Enter");
    assert.equal(await b.evaluate(`${docModal}.open`), false);
    assert.equal(await b.evaluate("document.getElementById('modal-3-result').textContent"), "Confirmed: Grace");
    assert.equal(await b.evaluate("document.activeElement.hasAttribute('data-wlg-modal-open')"), true);
    assert.equal(await b.evaluate(`${picker}.open`), false);

    // Exact copy payload.
    await b.evaluate("Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:t=>{window.__copied=t;return Promise.resolve()}}})");
    await b.evaluate("document.querySelector('.wlg-code__copy').click()"); await sleep(100);
    assert.equal(await b.evaluate("window.__copied"), SOURCE);

    assert.deepEqual(await j(b, "__errs"), [], "no script error, rejection or console.error");
    assert.equal(await b.evaluate("performance.getEntriesByType('resource').length"), 0);
  });
}

test("browser: document modal and picker coexist; opening the picker never leaves the document modal unreachable", browserSkip, async (t) => {
  const b = await session(t)(1440, 900);
  await open(b, flagged.out);
  // (a) document modal first: the pointer cannot reach the picker trigger, and the adapter ignores a scripted open.
  await realClick(b, ".modal-host [data-wlg-modal-open]");
  assert.equal(await b.evaluate(`${docModal}.open`), true);
  const hit = await b.evaluate("(()=>{const r=document.getElementById('theme-open').getBoundingClientRect();return document.elementFromPoint(r.left+r.width/2,r.top+r.height/2)===document.getElementById('theme-open')})()");
  assert.equal(hit, false, "a pointer over the picker trigger does not reach it while the document modal is open");
  await b.evaluate("document.getElementById('theme-open').click()"); await sleep(200);
  assert.equal(await b.evaluate(`${picker}.open`), false, "scripted open is refused while another dialog is open");
  assert.equal(await b.evaluate(`${docModal}.open`), true);
  assert.equal(await b.evaluate("document.activeElement.id"), "modal-3-field", "the document modal keeps focus");
  await press(b, "Escape");
  assert.equal(await b.evaluate(`${docModal}.open`), false);
  // (b) picker first, document modal opened by script (the pointer cannot reach its opener). Intentional change (dialog contract: at most one dialog open, the
  // guard lives in the shared dialog script): the second open request is IGNORED, in this direction too. It used to open on top of the picker.
  await realClick(b, "#theme-open");
  assert.equal(await b.evaluate(`${picker}.open`), true);
  await b.evaluate("document.querySelector('.modal-host [data-wlg-modal-open]').click()"); await sleep(200);
  assert.equal(await b.evaluate(`${docModal}.open`), false, "the document modal is not opened over the picker");
  assert.equal(await b.evaluate(`${picker}.open`), true, "the picker is still open and untouched");
  assert.equal(await b.evaluate("document.activeElement.closest('#theme-dialog') !== null"), true, "focus stays inside the picker");
  await press(b, "Escape");
  assert.equal(await b.evaluate(`${picker}.open`), false);
  assert.deepEqual(await j(b, "__errs"), []);
});

test("browser: in a sandbox without allow-forms the adapter closes the picker's <form method=dialog> buttons itself", browserSkip, async (t) => {
  const probe = `<script>addEventListener("message",function(e){var r;try{r=JSON.stringify(eval(e.data.expr));if(r===undefined)r="null"}catch(x){r="ERR "+x}parent.postMessage({id:e.data.id,r:r},"*")})</script>`;
  const b = await session(t)(1440, 900);
  const wrapper = join(base, "wrapper.html");
  writeFileSync(wrapper, "<!doctype html><title>w</title><body style='margin:0'>");
  await open(b, wrapper);
  const srcdoc = flagged.html.replace("</body>", () => probe + "</body>");
  await b.evaluate(`(()=>{window.__r={};addEventListener('message',e=>{window.__r[e.data.id]=e.data.r});window.__n=0;
    window.ask=expr=>new Promise(res=>{const id=++window.__n;const f=()=>{if(id in window.__r)res(window.__r[id]);else setTimeout(f,20)};f0.contentWindow.postMessage({id,expr},'*');f()});
    const f0=document.createElement('iframe');window.f0=f0;f0.setAttribute('sandbox','allow-scripts');f0.style.cssText='width:1000px;height:700px;border:0';
    f0.srcdoc=${JSON.stringify(srcdoc)};document.body.appendChild(f0);return 1})()`);
  const ask = async (expr) => JSON.parse(await b.evaluate(`ask(${JSON.stringify(expr)}).then(v=>v)`));
  await sleep(800);
  await b.evaluate("f0.focus()");
  const PAPER_IN = "getComputedStyle(document.body).backgroundColor";
  const base0 = await ask(PAPER_IN);
  await ask("document.getElementById('theme-open').click()"); await sleep(200);
  assert.equal(await ask("document.getElementById('theme-dialog').open"), true);
  await ask("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
  assert.notEqual(await ask(PAPER_IN), base0);
  await ask("document.querySelector('.tp-actions button[value=cancel]').click()"); await sleep(200);
  assert.equal(await ask("document.getElementById('theme-dialog').open"), false);
  assert.equal(await ask(PAPER_IN), base0);
  await ask("document.getElementById('theme-open').click()"); await sleep(200);
  await ask("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
  const previewed = await ask(PAPER_IN);
  await ask("document.querySelector('.tp-actions button[value=confirm]').click()"); await sleep(200);
  assert.equal(await ask("document.getElementById('theme-dialog').open"), false);
  assert.equal(await ask(PAPER_IN), previewed);
  assert.equal(await ask("document.querySelector('[data-tp-applied]').textContent"), "Polar Navy · Tinted Separation");
});

test("browser: without JavaScript the trigger is not shown and the bar is a static title", browserSkip, async (t) => {
  const b = await session(t)(1440, 900);
  await b.send("Emulation.setScriptExecutionDisabled", { value: true });
  await b.send("Page.navigate", { url: pathToFileURL(flagged.out).href });
  // Wait for the navigated document itself (about:blank is also "complete"); a fixed sleep raced the load.
  for (let i = 0; i < 100 && (await b.evaluate("document.readyState + ' ' + !!document.getElementById('theme-open')")) !== "complete true"; i++) await sleep(100);
  assert.equal(await b.evaluate("getComputedStyle(document.getElementById('theme-open')).display"), "none");
  assert.equal(await b.evaluate("getComputedStyle(document.querySelector('.tp-bar')).position"), "static");
});

// ---- Presentation (T3): measured in Edge ----
test("browser 1440x900: with no page index the header spans the available width, compacts onto the index zone, and focus scrolling clears the sticky bar", browserSkip, async (t) => {
  const b = await session(t)(1440, 900);
  await open(b, flagged.out);
  // At rest the bar uses the available page width (design default, up to 72rem), wider than the centre column (S7); compact, it sits on the reserved index zone.
  const box = (sel) => `(()=>{const r=document.querySelector('${sel}').getBoundingClientRect(),c=getComputedStyle(document.querySelector('${sel}'));return [r.left+parseFloat(c.paddingLeft),r.width-parseFloat(c.paddingLeft)-parseFloat(c.paddingRight)]})()`;
  const [mainLeft, mainWidth] = await j(b, box(".wlg-shell__body"));
  const [slotLeft, slotWidth] = await j(b, box(".wlg-shell__slot"));
  const [barLeft, barWidth] = await j(b, "(()=>{const r=document.querySelector('.tp-bar').getBoundingClientRect();return [r.left,r.width]})()");
  assert.ok(barWidth > mainWidth + 100 && barLeft + barWidth >= mainLeft + mainWidth - 0.5, `at rest bar ${barLeft}/${barWidth} spans the page, wider than main content ${mainLeft}/${mainWidth}`);
  // A spacer lets the short page scroll; compaction measures the zone, not the bar's own box.
  await b.evaluate("(()=>{const s=document.createElement('div');s.style.height='3000px';document.querySelector('main').appendChild(s);scrollTo(0,400)})()");
  await sleep(500);
  assert.equal(await b.evaluate("document.querySelector('.tp-bar').hasAttribute('data-compact')"), true);
  const [cLeft, cWidth] = await j(b, "(()=>{const r=document.querySelector('.tp-bar').getBoundingClientRect();return [r.left,r.width]})()");
  assert.ok(Math.abs(cLeft - slotLeft) <= 1, `compact bar left ${cLeft} vs index zone left ${slotLeft}`);
  assert.ok(Math.abs(cWidth - slotWidth) <= 1, `compact bar width ${cWidth} vs index zone width ${slotWidth}`);
  // Scroll-margin at desktop width: focusable content carries a margin that clears the sticky bar.
  const offset = await j(b, "(()=>{const bar=document.querySelector('.tp-bar').getBoundingClientRect();return {bottom:bar.bottom,margins:['.modal-host [data-wlg-modal-open]','.wlg-code__copy','pre'].map(s=>parseFloat(getComputedStyle(document.querySelector(s)).scrollMarginTop))}})()");
  for (const m of offset.margins) assert.ok(m >= offset.bottom, `scroll-margin-top ${m} clears the compact bar bottom ${offset.bottom}`);
  // Behaviour: focusing a control far below scrolls it out from under the bar.
  await b.evaluate("(()=>{const x=document.createElement('button');x.id='far';x.textContent='far';document.querySelector('main').appendChild(x);scrollTo(0,0);x.focus();})()");
  await sleep(300);
  const farTop = await b.evaluate("document.getElementById('far').getBoundingClientRect().top");
  const barBottom = await b.evaluate("document.querySelector('.tp-bar').getBoundingClientRect().bottom");
  assert.ok(farTop >= barBottom, `focused control top ${farTop} is below the bar bottom ${barBottom}`);
});

test("browser: opening and closing the picker or the document modal does not move the content (classic scrollbar, layout width, not the computed gutter)", browserSkip, async (t) => {
  const b = await session(t)(1280, 700);
  await open(b, flagged.out);
  await b.evaluate("(()=>{const s=document.createElement('div');s.style.height='3000px';document.body.appendChild(s);})()");
  const layout = () => b.evaluate("(()=>{const r=document.querySelector('main').getBoundingClientRect();return JSON.stringify([innerWidth-document.body.getBoundingClientRect().right,r.left,r.width])})()");
  const before = await layout();
  assert.ok(await b.evaluate("document.documentElement.scrollHeight>innerHeight"), "precondition: the page overflows");
  assert.equal(await b.evaluate("innerWidth-document.documentElement.clientWidth"), 15, "precondition: a classic 15px scrollbar is showing");
  for (const [trigger, id] of [["#theme-open", "theme-dialog"], ["[data-wlg-modal-open^=modal-]", null]]) {
    await b.evaluate(`document.querySelector(${JSON.stringify(trigger)}).focus()`);
    await press(b, "Enter");
    assert.equal(await b.evaluate("document.querySelectorAll('dialog[open]').length"), 1, `${trigger} opened by a real Enter`);
    assert.equal(await b.evaluate("document.documentElement.style.overflow"), "hidden");
    assert.equal(await layout(), before, `${trigger}: the content does not move while the dialog is open`);
    await press(b, "Escape");
    assert.equal(await b.evaluate("document.querySelectorAll('dialog[open]').length"), 0);
    assert.equal(await layout(), before, `${trigger}: the content is back after Escape`);
  }
});

test("browser: scrollbar-gutter applies only to a document that has the picker; the picker-less page is untouched", browserSkip, async (t) => {
  const b = await session(t)(1440, 900);
  await open(b, plain.out);
  assert.equal(await b.evaluate("getComputedStyle(document.documentElement).scrollbarGutter"), "auto");
  const b2 = await session(t)(1440, 900);
  await open(b2, flagged.out);
  assert.equal(await b2.evaluate("getComputedStyle(document.documentElement).scrollbarGutter"), "stable");
  // A page that loads the picker stylesheet but has no picker dialog is not affected either.
  const css = readFileSync(join(repo, "packages", "ui", "components", "theme-picker", "theme-picker.css"), "utf8");
  const bare = join(base, "bare.html");
  writeFileSync(bare, `<!doctype html><style>${css}</style><body><p>no picker</p>`);
  const b3 = await session(t)(1440, 900);
  await open(b3, bare);
  assert.equal(await b3.evaluate("getComputedStyle(document.documentElement).scrollbarGutter"), "auto");
});
