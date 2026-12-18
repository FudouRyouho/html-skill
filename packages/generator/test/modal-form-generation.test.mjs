// Public-command tests for Modal -> Form composition. Run: node --test packages/generator/test/modal-form-generation.test.mjs
// Browser tests need Edge/Chrome (CHROME_PATH or a standard install path); they are skipped, with a reason, otherwise.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, readdirSync, existsSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";

const script = resolve(dirname(fileURLToPath(import.meta.url)), "..", "cli.mjs");
let base;
before(() => { base = mkdtempSync(join(tmpdir(), "gen-modal-test-")); });
after(() => { rmSync(base, { recursive: true, force: true }); });

const FORM = { type: "form", field: { label: "Display name" } };
const modal = (extra = {}) => ({ type: "modal", title: "Try a display name", triggerLabel: "Open example", body: { ref: "forms/display-name.json" }, ...extra });

let n = 0;
/** Document: <root>/artifacts/json/{page.json, ...files}; output <root>/out/document.html. */
function doc(files, components) {
  const root = join(base, `d${n++}`);
  const json = join(root, "artifacts", "json");
  mkdirSync(json, { recursive: true });
  mkdirSync(join(root, "out"));
  const all = { "forms/display-name.json": FORM, ...files, "page.json": { title: "Modal <page>", components } };
  for (const [name, v] of Object.entries(all)) {
    if (v === null) continue;
    mkdirSync(dirname(join(json, name)), { recursive: true });
    writeFileSync(join(json, name), typeof v === "string" ? v : JSON.stringify(v));
  }
  return { root, json, manifest: join(json, "page.json"), out: join(root, "out", "document.html") };
}
const two = () => doc({ "m/a.json": modal({ title: "First" }), "m/b.json": modal({ title: "Second" }) }, ["m/a.json", "m/b.json"]);
const run = (...args) => {
  const env = { ...process.env };
  delete env.WLG_HIGHLIGHT_JS_DIR; delete env.WLG_MERMAID_DIR; delete env.WLG_MERMAID_BROWSER;
  return spawnSync(process.execPath, [script, ...args], { encoding: "utf8", env });
};
const PRIOR = Buffer.from("PRIOR-OUTPUT-\u00e9\r\n\x00bytes");
function rejected(d, r, kind, ...needles) {
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, new RegExp(`^error \\[${kind}\\]`));
  for (const s of needles) assert.ok(r.stderr.includes(s), `stderr should include ${s}: ${r.stderr}`);
  assert.ok(readFileSync(d.out).equals(PRIOR), "previous output must be byte-identical");
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"], "no temp files left");
}
const generated = (d) => { const r = run(d.manifest, d.out); assert.equal(r.status, 0, r.stderr); assert.equal(r.stdout, ""); assert.equal(r.stderr, ""); return readFileSync(d.out, "utf8"); };
const withPrior = (d) => { writeFileSync(d.out, PRIOR); return d; };

test("document file type retains Note fallback schema error", () => {
  const d = withPrior(doc({ "d.json": { type: "document" } }, ["d.json"]));
  const r = run(d.manifest, d.out);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
  assert.equal(r.stderr, `error [schema] ${join(d.json, "d.json")}: \n  /label: must have required property 'label'\n  /body: must have required property 'body'\n  /type: must be equal to constant\n`);
  assert.ok(readFileSync(d.out).equals(PRIOR));
  assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
});

test("legacy placement errors precede invalid content and preserve output", () => {
  const cases = [
    [{ "bad.json": { type: "form" } }, ["bad.json"], d => `error [composition] ${d.manifest} /components/0: "bad.json" is a "form", which is only valid as the body.ref of a modal, not as a top-level component\n`],
    [{ "s.json": { type: "section", title: "S", level: 2, content: [{ ref: "bad.json" }] }, "bad.json": { type: "form" } }, ["s.json"], d => `error [composition] ${join(d.json, "s.json")} /content/0/ref: "bad.json" is a "form", which is only valid as the body.ref of a modal; a section may reference only note, code, diagram, modal, table or comparison\n`],
    [{ "s.json": { type: "section", title: "S", level: 2, content: [{ ref: "bad.json" }] }, "bad.json": { type: "section", content: [{ ref: "missing.json" }] } }, ["s.json"], d => `error [composition] ${join(d.json, "s.json")} /content/0/ref: "bad.json" is a "section"; a section may reference only note, code, diagram, modal, table or comparison (sections are flat and do not nest)\n`],
    ...[[{ type: "note" }, "note"], [{}, "(none)"]].map(([body, actual]) => [{ "m.json": modal({ body: { ref: "bad.json" } }), "bad.json": body }, ["m.json"], d => `error [composition] ${join(d.json, "m.json")} /body/ref: modal slot "body" expects a "form" but "bad.json" is "${actual}"\n`]),
  ];
  for (const [files, components, expected] of cases) {
    const d = withPrior(doc(files, components));
    const r = run(d.manifest, d.out);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, "");
    assert.equal(r.stderr, expected(d));
    assert.ok(readFileSync(d.out).equals(PRIOR));
    assert.deepEqual(readdirSync(dirname(d.out)), ["document.html"]);
  }
});

// ---------- S1: contract, identity ----------
test("S1: two placements of one form get distinct, deterministic ids that all resolve; form file is not identity", () => {
  const d = two();
  const html = generated(d);
  assert.equal(html, (generated(d), readFileSync(d.out, "utf8")), "deterministic");
  const ids = [...html.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.equal(new Set(ids).size, ids.length, `ids unique: ${ids}`);
  for (const k of [1, 2]) {
    for (const part of ["dialog", "title", "form", "field", "error", "result"]) assert.ok(ids.includes(`modal-${k}-${part}`), `modal-${k}-${part}`);
    assert.ok(html.includes(`data-wlg-modal-open="modal-${k}-dialog"`), "the canonical trigger attribute names the dialog");
    assert.ok(!html.includes(`aria-controls="modal-${k}-dialog"`), "aria-controls is not part of the contract (dialog contract: one trigger attribute)");
    assert.ok(html.includes(`for="modal-${k}-field"`));
    assert.ok(html.includes(`aria-labelledby="modal-${k}-title"`));
    assert.ok(html.includes(`aria-describedby="modal-${k}-error"`));
  }
  assert.equal((html.match(/Display name/g) || []).length, 2);
  assert.match(html, /<dialog /);
  assert.match(html, /<button type="button" class="wlg-button" data-wlg-modal-open="modal-1-dialog" aria-haspopup="dialog">/, "canonical opener; hidden without JS by core.css (html:not(.wlg-js) [data-wlg-modal-open]), not by [hidden]");
  assert.doesNotMatch(html.replace(/<(style|script)>[^]*?<\/\1>/g, ""), /class="[^"]*modal-open|<dialog[^>]*aria-describedby/);
});

test("S1: same modal definition placed twice is two instances", () => {
  const d = doc({ "m/a.json": modal() }, ["m/a.json", "m/a.json"]);
  const html = generated(d);
  assert.ok(html.includes('id="modal-1-field"') && html.includes('id="modal-2-field"'));
});

test("S1: wrong-slot types are composition errors naming the modal, slot and both types", () => {
  for (const [other, actual] of [[{ type: "note", label: "N", body: "b" }, "note"], [modal(), "modal"], [{ type: "code", language: "plaintext", source: "" }, "code"], [{ nothing: 1 }, "(none)"]]) {
    const d = withPrior(doc({ "m/a.json": modal({ body: { ref: "forms/other.json" } }), "forms/other.json": other }, ["m/a.json"]));
    rejected(d, run(d.manifest, d.out), "composition", "m", "a.json", "/body/ref", 'expects a "form"', `is "${actual}"`);
    assert.ok(!/\[schema\]/.test(run(d.manifest, d.out).stderr), "valid non-form is not reported as an invalid form/note");
  }
});

test("S1: a form as a top-level component is a composition error at the manifest slot; one nesting level only", () => {
  const d = withPrior(doc({}, ["forms/display-name.json"]));
  rejected(d, run(d.manifest, d.out), "composition", "page.json", "/components/0", "body.ref");
  const deep = withPrior(doc({ "m/a.json": modal({ body: { ref: "m/b.json" } }), "m/b.json": modal() }, ["m/a.json"]));
  rejected(deep, run(deep.manifest, deep.out), "composition", "/body/ref", 'is "modal"');
});

test("S1: reference errors are reported at the modal's /body/ref; refs resolve against the manifest directory", () => {
  const cases = [
    [{ ref: "forms/missing.json" }, "does not exist"],
    [{ ref: "../outside.json" }, "'..'"],
    [{ ref: "/etc/x.json" }, "relative"],
    [{ ref: "forms\\x.json" }, "'/'"],
    [{ ref: "forms/display-name.txt" }, ".json"],
  ];
  for (const [body, msg] of cases) {
    const d = withPrior(doc({ "m/a.json": modal({ body }), "m/forms/display-name.json": FORM }, ["m/a.json"]));
    rejected(d, run(d.manifest, d.out), "reference", "a.json", "/body/ref", msg);
  }
  const sib = withPrior(doc({ "m/a.json": modal(), "forms/display-name.json": null, "m/forms/display-name.json": FORM }, ["m/a.json"]));
  rejected(sib, run(sib.manifest, sib.out), "reference", "/body/ref", "does not exist"); // present only beside the modal, not the manifest
  const ok = doc({ "m/a.json": modal(), "m/forms/display-name.json": { type: "form", field: { label: "WRONG" } } }, ["m/a.json"]);
  assert.ok(!generated(ok).includes("WRONG"), "manifest-relative target wins");
});

test("S1: symlink escaping the document is rejected (skipped where symlinks are denied)", (t) => {
  const d = withPrior(doc({ "m/a.json": modal({ body: { ref: "link.json" } }) }, ["m/a.json"]));
  const outside = join(d.root, "outside.json");
  writeFileSync(outside, JSON.stringify(FORM));
  try { symlinkSync(outside, join(d.json, "link.json")); } catch { return t.skip("symlinks not permitted"); }
  rejected(d, run(d.manifest, d.out), "reference", "/body/ref", "outside");
});

test("S1: invalid modal/form fields are schema errors at the underlying field", () => {
  const cases = [
    [{ "m/a.json": modal({ title: "" }) }, "a.json", "/title"],
    [{ "m/a.json": modal({ triggerLabel: "  " }) }, "a.json", "/triggerLabel"],
    [{ "m/a.json": modal({ children: [] }) }, "a.json", "/children"],
    [{ "m/a.json": modal({ body: { ref: "forms/display-name.json", extra: 1 } }) }, "a.json", "/body/extra"],
    [{ "m/a.json": modal({ body: {} }) }, "a.json", "/body/ref"],
    [{ "m/a.json": modal({ body: "forms/display-name.json" }) }, "a.json", "/body"],
    [{ "m/a.json": modal(), "forms/display-name.json": { type: "form", field: { label: "" } } }, "display-name.json", "/field/label"],
    [{ "m/a.json": modal(), "forms/display-name.json": { type: "form", field: { label: "x", action: "/post" } } }, "display-name.json", "/field/action"],
    [{ "m/a.json": modal(), "forms/display-name.json": { type: "form", action: "https://x.test" , field: { label: "x" } } }, "display-name.json", "/action"],
  ];
  for (const [files, file, ptr] of cases) {
    const d = withPrior(doc(files, ["m/a.json"]));
    rejected(d, run(d.manifest, d.out), "schema", file, ptr);
  }
});

test("S1/S3: whole composition is validated before any external tool runs", () => {
  // A valid diagram and highlighted code precede a bad modal; with no tools configured the reference error must win.
  const d = withPrior(doc({
    "c/d.json": { type: "diagram", title: "T", textAlternative: "t", source: "flowchart TD\n A-->B\n" },
    "c/j.json": { type: "code", language: "javascript", source: "let a;" },
    "m/a.json": modal({ body: { ref: "forms/missing.json" } }),
  }, ["c/d.json", "c/j.json", "m/a.json"]));
  rejected(d, run(d.manifest, d.out), "reference", "/body/ref");
  const e = withPrior(doc({
    "c/d.json": { type: "diagram", title: "T", textAlternative: "t", source: "flowchart TD\n A-->B\n" },
    "m/a.json": modal(), "forms/display-name.json": { type: "form", field: {} },
  }, ["c/d.json", "m/a.json"]));
  rejected(e, run(e.manifest, e.out), "schema", "/field/label");
});

// ---------- S3: overwrite guards, prior output ----------
test("S3: output may not be a nested form or a modal source; previous bytes survive", () => {
  const d = doc({ "m/a.json": modal() }, ["m/a.json"]);
  const formPath = join(d.json, "forms", "display-name.json");
  const before = readFileSync(formPath);
  const r = run(d.manifest, formPath);
  assert.equal(r.status, 1);
  assert.equal(r.stdout, "");
  assert.match(r.stderr, /^error \[output\].*would overwrite source file/);
  assert.ok(readFileSync(formPath).equals(before));
  const r2 = run(d.manifest, join(d.json, "m", "a.json"));
  assert.match(r2.stderr, /^error \[output\]/);
});

test("S3: a rejected run leaves a previous successful document byte-identical", () => {
  const d = two();
  generated(d);
  const good = readFileSync(d.out);
  writeFileSync(join(d.json, "forms", "display-name.json"), JSON.stringify({ type: "note", label: "n", body: "b" }));
  const r = run(d.manifest, d.out);
  assert.equal(r.status, 1);
  assert.ok(readFileSync(d.out).equals(good));
});

// ---------- S2/S4: local only, escaping, no dependencies ----------
test("S2: no sending, storage or outside resources; untrusted text is escaped", () => {
  const evil = `<b onerror=alert(1)> "q" 'a' & </script><!--`;
  const d = doc({ "m/a.json": modal({ title: evil, triggerLabel: evil }), "forms/display-name.json": { type: "form", field: { label: evil } } }, ["m/a.json"]);
  const html = generated(d);
  assert.ok(!html.includes("<b onerror"), "label/title/trigger escaped");
  assert.equal((html.match(/&lt;b onerror=alert\(1\)&gt;/g) || []).length, 3);
  assert.equal((html.match(/<\/script>/g) || []).length, 2, "only the generator's own two scripts close (the shared dialog script and the modal form script)");
  assert.doesNotMatch(html, /\baction=|method=(?!"dialog")|fetch\(|XMLHttpRequest|sendBeacon|WebSocket|localStorage|sessionStorage|indexedDB|document\.cookie|<link|\bsrc=|@import|url\(|https?:/i);
  assert.doesNotMatch(html, /innerHTML|insertAdjacentHTML|outerHTML|eval\(/);
});

// ---------- PRESERVE ----------
test("PRESERVE: pages without Modal/Form carry no modal markup, CSS or script; unknown type stays a Note schema error", () => {
  const d = doc({ "n.json": { type: "note", label: "Nota", body: "Texto" }, "c.json": { type: "code", language: "plaintext", source: "x" } }, ["n.json", "c.json"]);
  const html = generated(d);
  const markup = html.replace(/<style>[^]*?<[/]style>/, ""); // canonical stylesheet is shared; only markup and script must be modal-free
  assert.doesNotMatch(markup, /modal-|<dialog|class="modal/i);
  const bad = withPrior(doc({ "n.json": { type: "banner", label: "x", body: "y" } }, ["n.json"]));
  rejected(bad, run(bad.manifest, bad.out), "schema", "n.json", "/type");
});

test("help documents Modal and Form", () => {
  const r = run("--help");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /Modal/);
  assert.match(r.stdout, /body\.ref/);
  assert.equal(run("one").status, 2);
});

// ---------- Browser ----------
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function open(b, file) {
  await b.send("Page.navigate", { url: pathToFileURL(file).href });
  for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
}
const KEYS = { Enter: [13, "\r"], Escape: [27, undefined], Tab: [9, undefined] };
async function press(b, key) {
  const [vk, text] = KEYS[key];
  await b.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk, ...(text ? { text } : {}) });
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key, code: key, windowsVirtualKeyCode: vk, nativeVirtualKeyCode: vk });
  await sleep(60);
}
const type = async (b, text) => { await b.send("Input.insertText", { text }); await sleep(30); };
function session(t) {
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  return async () => { b = await launchBrowser({ browserPath }); await b.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {}); return b; };
}
const tallPage = () => {
  const filler = Array.from({ length: 40 }, (_, i) => ({ type: "note", label: "N", body: "filler ".repeat(30) + i }));
  const files = { "m/a.json": modal({ title: "First" }), "m/b.json": modal({ title: "Second" }) };
  const comps = [];
  filler.forEach((f, i) => { files[`n/${i}.json`] = f; });
  for (let i = 0; i < 20; i++) comps.push(`n/${i}.json`);
  comps.push("m/a.json");
  for (let i = 20; i < 40; i++) comps.push(`n/${i}.json`);
  comps.push("m/b.json");
  return doc(files, comps);
};
const M0 = "modal-21", M1 = "modal-42"; // placements are the 21st and 42nd manifest entries of tallPage()
const S = (k, sel) => `document.querySelectorAll('.modal-host')[${k}].querySelector('${sel}')`;
const state = (b, k) => b.evaluate(`(()=>{const h=document.querySelectorAll('.modal-host')[${k}];const a=document.activeElement;return JSON.stringify({open:h.querySelector('dialog').open,value:h.querySelector('.modal-input').value,error:h.querySelector('.modal-error').textContent,errHidden:h.querySelector('.modal-error').hidden,invalid:h.querySelector('.modal-input').getAttribute('aria-invalid'),result:h.querySelector('.modal-result').textContent,focus:a&&a.id||a&&a.hasAttribute('data-wlg-modal-open')&&'opener'||a&&a.classList[0]||a&&a.tagName,y:scrollY})})()`).then(JSON.parse);

test("browser: keyboard flow, validation, isolation, discard, focus, no document scroll, no network", browserSkip, async (t) => {
  const d = tallPage();
  generated(d);
  const b = await session(t)();
  await b.send("Emulation.setDeviceMetricsOverride", { width: 700, height: 500, deviceScaleFactor: 1, mobile: false });
  await open(b, d.out);
  assert.equal(await b.evaluate("performance.getEntriesByType('resource').length"), 0);
  assert.equal(await b.evaluate("Array.from(document.querySelectorAll('.modal-host [data-wlg-modal-open]')).filter(e=>e.getClientRects().length>0).length"), 2, "openers shown with JS");
  await b.evaluate(`${S(0, ".modal-host [data-wlg-modal-open]")}.scrollIntoView({block:'center'})`);
  const y0 = await b.evaluate("scrollY");
  assert.ok(y0 > 100, "page is scrolled");
  await b.evaluate(`${S(0, ".modal-host [data-wlg-modal-open]")}.focus({preventScroll:true})`);
  await press(b, "Enter"); // keyboard opens
  let s = await state(b, 0);
  assert.equal(s.open, true);
  assert.equal(s.focus, M0 + "-field", "focus moves into the dialog field");
  assert.equal(s.y, y0, "no document scroll on open");
  assert.equal(await b.evaluate(`${S(0, "dialog")}.getAttribute('aria-labelledby')`), M0 + "-title");
  // blank rejection (empty, then whitespace); draft preserved; other instance untouched
  await press(b, "Enter");
  s = await state(b, 0);
  assert.equal(s.open, true); assert.equal(s.invalid, "true"); assert.ok(s.error.length > 0); assert.equal(s.errHidden, false); assert.equal(s.focus, M0 + "-field");
  assert.equal(await b.evaluate(`${S(0, ".modal-input")}.getAttribute('aria-describedby')`), M0 + "-error");
  await type(b, "   ");
  await press(b, "Enter");
  s = await state(b, 0);
  assert.equal(s.open, true); assert.equal(s.value, "   ", "input preserved on rejection"); assert.equal(s.invalid, "true");
  const o = await state(b, 1);
  assert.deepEqual([o.open, o.value, o.error, o.result], [false, "", "", ""], "other instance untouched");
  // valid confirm with surrounding spaces -> trimmed, closed, result local to instance, focus back on opener
  await type(b, "  Ada  ");
  await press(b, "Enter");
  s = await state(b, 0);
  assert.equal(s.open, false);
  assert.equal(s.result, "Confirmed: Ada");
  assert.equal(s.focus, "opener");
  assert.equal(s.y, y0, "no document scroll on close");
  assert.equal((await state(b, 1)).result, "");
  // reopen: clean draft; Escape discards, keeps prior result
  await press(b, "Enter");
  s = await state(b, 0);
  assert.equal(s.open, true); assert.equal(s.value, ""); assert.equal(s.error, "");
  await type(b, "draft1");
  await press(b, "Escape");
  s = await state(b, 0);
  assert.equal(s.open, false); assert.equal(s.result, "Confirmed: Ada"); assert.equal(s.focus, "opener");
  // Cancel and close buttons (keyboard-activated) discard too
  for (const sel of [".modal-cancel", ".wlg-modal__close"]) {
    await press(b, "Enter");
    await type(b, "draft2");
    await b.evaluate(`${S(0, sel)}.focus()`);
    await press(b, "Enter");
    s = await state(b, 0);
    assert.equal(s.open, false, sel); assert.equal(s.result, "Confirmed: Ada", sel); assert.equal(s.focus, "opener", sel);
    await press(b, "Enter");
    assert.equal((await state(b, 0)).value, "", "reopen starts clean after " + sel);
    await press(b, "Escape");
  }
  // second instance independent; confirming it leaves the first result alone
  await b.evaluate(`${S(1, ".modal-host [data-wlg-modal-open]")}.focus({preventScroll:true})`);
  await press(b, "Enter");
  assert.equal((await state(b, 1)).focus, M1 + "-field");
  await type(b, "<img src=x onerror=document.title='pwn'>");
  await press(b, "Enter");
  s = await state(b, 1);
  assert.equal(s.result, "Confirmed: <img src=x onerror=document.title='pwn'>");
  assert.equal(await b.evaluate(`${S(1, ".modal-result")}.children.length + '|' + document.title`), "0|Modal <page>", "result is text, not markup");
  assert.equal((await state(b, 0)).result, "Confirmed: Ada");
});

test("browser: fixed viewport with internal scroll for a tall dialog; document does not scroll", browserSkip, async (t) => {
  const label = Array.from({ length: 150 }, (_, i) => `word${i}`).join(" ");
  const d = doc({ "m/a.json": modal(), "forms/display-name.json": { type: "form", field: { label } } }, ["m/a.json"]);
  generated(d);
  const b = await session(t)();
  await b.send("Emulation.setDeviceMetricsOverride", { width: 420, height: 260, deviceScaleFactor: 1, mobile: false });
  await open(b, d.out);
  await b.evaluate(`${S(0, ".modal-host [data-wlg-modal-open]")}.click()`);
  const m = JSON.parse(await b.evaluate(`(()=>{const d=${S(0, "dialog")};const r=d.getBoundingClientRect();const before=d.scrollTop;d.scrollTop=9999;return JSON.stringify({top:r.top,bottom:r.bottom,h:innerHeight,sh:d.scrollHeight,ch:d.clientHeight,moved:d.scrollTop-before,docScroll:scrollY,pos:getComputedStyle(d).position})})()`));
  assert.ok(m.top >= 0 && m.bottom <= m.h, `dialog within viewport: ${JSON.stringify(m)}`);
  assert.ok(m.sh > m.ch && m.moved > 0, `dialog scrolls internally ${JSON.stringify(m)}`);
  assert.equal(m.docScroll, 0);
  assert.equal(m.pos, "fixed");
});

test("browser: without JavaScript the opener is not presented", browserSkip, async (t) => {
  const d = two();
  generated(d);
  const b = await session(t)();
  await b.send("Emulation.setScriptExecutionDisabled", { value: true });
  await open(b, d.out);
  const hidden = await b.evaluate("Array.from(document.querySelectorAll('.modal-host [data-wlg-modal-open]')).map(e=>e.offsetParent===null&&e.getClientRects().length===0)");
  assert.deepEqual(hidden, [true, true]);
  assert.equal(await b.evaluate("Array.from(document.querySelectorAll('dialog')).some(d=>d.open||d.getClientRects().length>0)"), false);
});

test("browser: Enter confirms inside a sandboxed iframe that blocks form submission", browserSkip, async (t) => {
  const d = two();
  const html = generated(d);
  // Test-only probe (appended to a copy held in memory): answers eval requests from the embedding page.
  const probe = `<script>addEventListener("message",function(e){var r;try{r=JSON.stringify(eval(e.data.expr));if(r===undefined)r="null"}catch(x){r="ERR "+x}parent.postMessage({id:e.data.id,r:r},"*")})</script>`;
  const b = await session(t)();
  await b.send("Emulation.setDeviceMetricsOverride", { width: 700, height: 500, deviceScaleFactor: 1, mobile: false });
  const wrapper = join(d.root, "wrapper.html");
  writeFileSync(wrapper, "<!doctype html><title>w</title><body style='margin:0'>");
  await open(b, wrapper);
  await b.evaluate(`(()=>{window.__r={};addEventListener('message',e=>{window.__r[e.data.id]=e.data.r});window.__n=0;
    window.ask=expr=>new Promise(res=>{const id=++window.__n;const f=()=>{if(id in window.__r)res(window.__r[id]);else setTimeout(f,20)};f0.contentWindow.postMessage({id,expr},'*');f()});
    const f0=document.createElement('iframe');window.f0=f0;f0.setAttribute('sandbox','allow-scripts');f0.style.cssText='width:680px;height:480px;border:0';
    f0.srcdoc=${JSON.stringify(html.replace("</body>", probe + "</body>"))};document.body.appendChild(f0);return 1})()`);
  const ask = async (expr) => { const v = await b.evaluate(`ask(${JSON.stringify(expr)}).then(v=>v)`); return JSON.parse(v); };
  for (let i = 0; i < 50; i++) { try { if (await b.evaluate("f0.contentWindow&&f0.contentDocument===null")) break; } catch { /* retry */ } await sleep(100); }
  await sleep(300);
  assert.equal(await ask("Array.from(document.querySelectorAll('.modal-host [data-wlg-modal-open]')).filter(e=>e.getClientRects().length>0).length"), 2, "script runs in the sandbox");
  // A plain form in this same sandbox: does the browser really drop submission (and the submit event)?
  await b.evaluate("f0.focus()");
  await ask("(()=>{const f=document.createElement('form');f.innerHTML='<input id=probe-in>';f.addEventListener('submit',e=>{window.__sub=1;e.preventDefault()});document.body.appendChild(f);document.getElementById('probe-in').focus();return 1})()");
  await press(b, "Enter");
  const nativeSubmitFired = await ask("!!window.__sub");
  t.diagnostic(`plain form Enter fired submit in this sandbox: ${nativeSubmitFired}`);
  await ask("document.querySelector('.modal-host [data-wlg-modal-open]').focus()");
  await press(b, "Enter");
  assert.equal(await ask("document.querySelector('dialog').open"), true);
  assert.equal(await ask("document.activeElement.id"), "modal-1-field");
  await press(b, "Enter");
  assert.equal(await ask("document.querySelector('dialog').open"), true, "blank still rejected");
  await type(b, "Grace");
  await press(b, "Enter");
  assert.equal(await ask("document.querySelector('dialog').open"), false);
  assert.equal(await ask("document.querySelector('.modal-result').textContent"), "Confirmed: Grace");
  assert.equal(await ask("document.querySelectorAll('.modal-result')[1].textContent"), "");
  assert.equal(await ask("document.activeElement.hasAttribute('data-wlg-modal-open')"), true);
});
