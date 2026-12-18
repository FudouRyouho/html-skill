// Browser tests (Edge/Chrome, real DevTools) for the INLINE diagram: it follows the palette live, the real Theme Picker drives it, nothing in it can restyle or script the page,
// the accessible structure is the measured one, and it is never upscaled. Run: node --test packages/generator/test/diagram-inline.browser.test.mjs
// Needs the pinned engines (WLG_MERMAID_DIR, WLG_MERMAID_BROWSER) to GENERATE the pages and a browser (CHROME_PATH or a standard install) to load them; skipped with a reason otherwise.
import { test, before, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { launchBrowser } from "./support/browser-harness.mjs";
import { THEMES, roleOf, rgbOf } from "./support/palette.mjs";
import { MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
const ENGINE = MERMAID_DIR;
const BROWSER = MERMAID_BROWSER;
const hasEngine = (() => {
  try {
    const v = (p) => JSON.parse(readFileSync(join(ENGINE, "node_modules", p, "package.json"), "utf8")).version;
    return v("@mermaid-js/mermaid-cli") === "12.2.0" && v("mermaid") === "12.4.1" && existsSync(BROWSER);
  } catch { return false; }
})();
const browserPath = [process.env.CHROME_PATH, "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"].find((p) => p && existsSync(p));
const skip = hasEngine && browserPath ? {} : { skip: "needs the pinned Mermaid engine (WLG_MERMAID_DIR, WLG_MERMAID_BROWSER) and Edge/Chrome" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const SAMPLES = {
  flowchart: "flowchart TD\n  A[Start] --> B{Valid?}\n  subgraph Checks [Checks stage]\n    direction LR\n    B -->|yes| C[Ship]\n    B -->|no| D[Reject]\n  end\n  C -.-> E((Done))\n  D ==> E\n  E --- F[(Store)]\n",
  sequence: "sequenceDiagram\n  autonumber\n  participant U as User\n  participant S as Server\n  U->>S: request\n  activate S\n  Note over U,S: handshake\n  loop retry\n    S-->>U: partial\n  end\n  alt ok\n    S->>U: done\n  else fail\n    S-xU: error\n  end\n  deactivate S\n",
  class: "classDiagram\n  class Animal {\n    +String name\n    +eat() void\n    -sleep() int\n  }\n  class Dog\n  <<interface>> Dog\n  Animal <|-- Dog\n  Animal \"1\" --> \"*\" Toy : owns\n  note for Dog \"good boy\"\n",
  state: "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : start\n  state Busy {\n    [*] --> Run\n    Run --> Wait\n    state Wait {\n      [*] --> Deep\n      Deep --> [*]\n    }\n    Wait --> [*]\n  }\n  Busy --> Idle : stop\n  note right of Idle : resting\n  Busy --> [*]\n",
};
const HOSTILE = "flowchart TD\n  A[\"<script>window.__pwn=1</script>\"] --> B[\"</style><img src=x onerror=window.__pwn=2>\"]\n  B --> C[\"&lt;b&gt;bold&lt;/b&gt; and <svg onload=window.__pwn=3>\"]\n";

let base, page, hostile, responsive;
function makeDoc(name, diagrams, extra = {}) {
  const root = join(base, name);
  const json = join(root, "artifacts", "json");
  mkdirSync(join(json, "blocks"), { recursive: true });
  const refs = diagrams.map((d, i) => {
    const ref = `blocks/d${i}.json`;
    writeFileSync(join(json, ref), JSON.stringify({ type: "diagram", title: d.title, textAlternative: d.alt ?? "First step.\nSecond step.", source: d.source }));
    return ref;
  });
  writeFileSync(join(json, "page.json"), JSON.stringify({ title: "Inline diagrams", components: refs, ...extra }));
  const out = join(root, "document.html");
  const r = spawnSync(process.execPath, [script, join(json, "page.json"), out], { encoding: "utf8", env: { ...process.env } });
  assert.equal(r.status, 0, r.stderr);
  return out;
}
before(() => {
  if (!hasEngine) return;
  base = mkdtempSync(join(tmpdir(), "diagram-inline-browser-"));
  page = makeDoc("page", [...Object.entries(SAMPLES).map(([k, source]) => ({ title: `The ${k} sample`, source })), { title: "The flowchart sample again", source: SAMPLES.flowchart }], { themePicker: true });
  hostile = makeDoc("hostile", [{ title: "Hostile labels", source: HOSTILE }, { title: "Hostile labels again", source: HOSTILE }]);
});
after(() => { if (base) rmSync(base, { recursive: true, force: true }); });

function session(t) {
  let b;
  t.after(async () => { if (b) { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); } });
  return async (file, w = 1000, h = 900) => {
    b = await launchBrowser({ browserPath });
    await b.send("Emulation.setFocusEmulationEnabled", { enabled: true }).catch(() => {});
    await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await b.send("Page.enable");
    await b.send("Page.addScriptToEvaluateOnNewDocument", { source: "window.__errs=[];addEventListener('error',e=>__errs.push(String(e.message)));" });
    await b.send("Page.navigate", { url: pathToFileURL(file).href });
    for (let i = 0; i < 80 && (await b.evaluate("document.readyState")) !== "complete"; i++) await sleep(100);
    await sleep(300);
    return b;
  };
}
const j = async (b, expr) => JSON.parse(await b.evaluate(`JSON.stringify(${expr})`));
async function realClick(b, selector) {
  const r = await j(b, `(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return [r.left+r.width/2,r.top+r.height/2]})()`);
  const ev = { x: r[0], y: r[1], button: "left", clickCount: 1 };
  await b.send("Input.dispatchMouseEvent", { type: "mouseMoved", x: r[0], y: r[1] });
  await b.send("Input.dispatchMouseEvent", { type: "mousePressed", ...ev });
  await b.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...ev });
  await sleep(250);
}
async function pressEscape(b) {
  await b.send("Input.dispatchKeyEvent", { type: "rawKeyDown", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await b.send("Input.dispatchKeyEvent", { type: "keyUp", key: "Escape", code: "Escape", windowsVirtualKeyCode: 27, nativeVirtualKeyCode: 27 });
  await sleep(200);
}
const rgb = (hex) => { const [r, g, bl] = rgbOf(hex); return `rgb(${r}, ${g}, ${bl})`; };
const rolesOf = (theme) => Object.fromEntries(["paper", "surface", "ink", "edge-strong", "tint", "code"].map((r) => [r, rgb(roleOf(theme, r))]));
// Every colour the diagram actually paints, read from computed style: fill and stroke of every rendered element of the SVG (markers included).
const PAINTED = `(svg) => { const out = new Set(); for (const e of svg.querySelectorAll('*')) { if (e.closest('defs') && !e.closest('marker')) continue; const cs = getComputedStyle(e);
  for (const p of ['fill', 'stroke']) { const v = cs[p]; if (v && v !== 'none' && !/^rgba\\(\\d+, \\d+, \\d+, 0\\)$/.test(v)) { if (p === 'stroke' && parseFloat(cs.strokeWidth) === 0) continue; out.add(v); } } } return [...out]; }`;
const painted = (b, index = 0) => j(b, `(${PAINTED})(document.querySelectorAll('figure.wlg-figure svg')[${index}])`);

test("(a) the inline diagram follows the palette: in all 16 palettes every painted colour of all four types is one of the six role colours of that palette, and it changes with data-theme", skip, async (t) => {
  const b = await session(t)(page);
  const svgs = await b.evaluate("document.querySelectorAll('figure.wlg-figure svg').length");
  assert.equal(svgs, 5);
  const seen = {};
  for (const theme of THEMES) {
    await b.evaluate(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)})`);
    await sleep(60);
    const want = rolesOf(theme);
    const allowed = new Set(Object.values(want));
    seen[theme] = [];
    for (let i = 0; i < svgs; i++) {
      const got = await painted(b, i);
      const off = got.filter((c) => !allowed.has(c));
      assert.deepEqual(off, [], `${theme} diagram ${i + 1}: colours outside the palette roles`);
      assert.ok(got.length >= 3, `${theme} diagram ${i + 1}: paints at least text, fills and strokes (${got.length})`);
      seen[theme].push(got.sort().join("|"));
    }
    const fillOfNode = await b.evaluate("getComputedStyle(document.querySelector('figure.wlg-figure svg .node rect, figure.wlg-figure svg .node polygon')).fill");
    assert.equal(fillOfNode, want.surface, `${theme}: node fill is --surface`);
    const art = await b.evaluate("getComputedStyle(document.querySelector('.wlg-figure__art')).backgroundColor");
    assert.equal(art, want.code, `${theme}: the figure surface is --code`);
    const text = await b.evaluate("getComputedStyle(document.querySelector('figure.wlg-figure svg text')).fill");
    assert.equal(text, want.ink, `${theme}: text is --ink`);
  }
  assert.notDeepEqual(seen["graphite-mono"], seen["violet-haven"], "the painted colours change when data-theme changes");
  assert.notDeepEqual(seen["graphite-mono"], seen["rose-cream"]);
  assert.equal((await j(b, "window.__errs")).length, 0);
});

test("(b) the REAL Theme Picker drives the diagram live: preview changes it, Cancel and Escape roll it back, Confirm keeps it", skip, async (t) => {
  const b = await session(t)(page);
  const colours = async () => (await painted(b, 0)).sort().join("|");
  const expected = (theme) => Object.values(rolesOf(theme)).sort();
  const subset = async (theme) => { const got = (await painted(b, 0)); return got.every((c) => expected(theme).includes(c)); };
  const graphite = await colours();
  assert.ok(await subset("graphite-mono"), "starts in the default palette");
  await realClick(b, "#theme-open");
  await b.evaluate("document.querySelector('.tp-card[data-theme=\"violet-haven\"]').click()");
  await sleep(150);
  const preview = await colours();
  assert.notEqual(preview, graphite, "preview recolours the diagram");
  assert.ok(await subset("violet-haven"), "…with violet-haven's roles");
  await realClick(b, ".tp-actions button[value=cancel]");
  assert.equal(await colours(), graphite, "Cancel restores the diagram colours");
  await realClick(b, "#theme-open");
  await b.evaluate("document.querySelector('.tp-card[data-theme=\"rose-cream\"]').click()");
  await sleep(150);
  assert.ok(await subset("rose-cream"), "a light palette previews too");
  await pressEscape(b);
  assert.equal(await colours(), graphite, "Escape restores the diagram colours");
  await realClick(b, "#theme-open");
  await b.evaluate("document.querySelector('.tp-card[data-theme=\"polar-navy\"]').click()");
  await realClick(b, ".tp-actions button[value=confirm]");
  const confirmed = await colours();
  assert.ok(await subset("polar-navy"), "Confirm keeps the palette");
  await realClick(b, "#theme-open");
  await b.evaluate("document.querySelector('.tp-card[data-theme=\"violet-haven\"]').click()");
  await sleep(100);
  await pressEscape(b);
  assert.equal(await colours(), confirmed, "a later Escape returns to the CONFIRMED palette");
  for (let i = 1; i < 5; i++) assert.ok((await painted(b, i)).every((c) => expected("polar-navy").includes(c)), `diagram ${i + 1} follows too`);
  assert.equal((await j(b, "window.__errs")).length, 0);
});

test("(d) two diagrams from one source on one page: ids are unique, no stylesheet rule of a diagram matches anything outside its own SVG, and the page itself is not restyled", skip, async (t) => {
  const b = await session(t)(page);
  const r = await j(b, `(() => {
    const ids = [...document.querySelectorAll('[id]')].map((e) => e.id);
    const roots = [...document.querySelectorAll('figure.wlg-figure > .wlg-figure__art > svg')];
    const leaks = [];
    for (const root of roots) {
      const sheet = root.querySelector('style').sheet;
      for (const rule of sheet.cssRules) {
        if (rule.type !== CSSRule.STYLE_RULE) continue;
        for (const el of document.querySelectorAll(rule.selectorText)) if (!root.contains(el)) leaks.push(root.id + ': ' + rule.selectorText);
      }
    }
    const kf = [...document.querySelectorAll('figure svg style')].flatMap((s) => [...s.sheet.cssRules].filter((x) => x.type === CSSRule.KEYFRAMES_RULE).map((x) => x.name));
    return { dup: ids.length - new Set(ids).size, roots: roots.map((x) => x.id), leaks, kf, kfDup: kf.length - new Set(kf).size,
      body: getComputedStyle(document.body).backgroundColor, h1: getComputedStyle(document.querySelector('h1')).color, ignoredSheets: document.styleSheets.length };
  })()`);
  assert.equal(r.dup, 0, "no duplicate id on the page");
  assert.deepEqual(r.roots, ["wlg-diagram-1", "wlg-diagram-2", "wlg-diagram-3", "wlg-diagram-4", "wlg-diagram-5"]);
  assert.deepEqual(r.leaks, [], "every selector of every diagram stylesheet matches only inside that diagram");
  assert.ok(r.kf.length >= 10 && r.kfDup === 0 && r.kf.every((k) => /^wlg-diagram-\d+-/.test(k)), "keyframes are prefixed per placement");
  assert.equal(r.body, "rgb(18, 18, 18)", "the page background is untouched");
  // The two flowcharts (placements 1 and 5) have the same drawing but separate ids: the second one still renders its own geometry.
  const w = await j(b, "[...document.querySelectorAll('figure.wlg-figure svg')].map((s) => Math.round(s.getBoundingClientRect().width))");
  assert.equal(w[0], w[4], "the same source renders the same size twice");
});

test("(a2) hostile labels (<script>, </style>, <img onerror>, <svg onload>) in the Mermaid source are text: nothing runs, nothing is created, the page keeps working", skip, async (t) => {
  const b = await session(t)(hostile);
  const r = await j(b, `({
    pwn: window.__pwn ?? null, errs: window.__errs,
    scriptsInSvg: document.querySelectorAll('figure svg script, figure svg foreignObject, figure svg image, figure svg a, figure svg use, figure svg img').length,
    imgs: document.images.length, scripts: document.scripts.length,
    styleEls: [...document.querySelectorAll('figure svg style')].length,
    svgOnload: [...document.querySelectorAll('figure svg *')].filter((e) => [...e.attributes].some((a) => /^on/i.test(a.name))).length,
    body: getComputedStyle(document.body).backgroundColor, figures: document.querySelectorAll('figure.wlg-figure').length,
    text: document.querySelector('figure svg').textContent })`);
  assert.equal(r.pwn, null, "no label script ran");
  assert.deepEqual(r.errs, []);
  assert.equal(r.scriptsInSvg, 0);
  assert.equal(r.imgs, 0);
  assert.equal(r.scripts, 0, "the page has no script at all");
  assert.equal(r.styleEls, 2, "one <style> per diagram, none created by a label");
  assert.equal(r.svgOnload, 0);
  assert.equal(r.body, "rgb(18, 18, 18)");
  assert.equal(r.figures, 2, "the structure after the diagrams is intact");
});

test("(e) accessibility, measured in Edge's accessibility tree: each SVG is one image named by its caption; the text alternative is a real list; the diagram text is selectable and findable", skip, async (t) => {
  const b = await session(t)(page);
  await b.send("Accessibility.enable");
  const { nodes } = await b.send("Accessibility.getFullAXTree");
  const byRole = (r) => nodes.filter((n) => n.role?.value === r && !n.ignored);
  const imgs = byRole("image").filter((n) => /sample/.test(n.name?.value ?? ""));
  assert.equal(imgs.length, 5, "one image per diagram");
  assert.deepEqual(imgs.map((n) => n.name.value), ["The flowchart sample", "The sequence sample", "The class sample", "The state sample", "The flowchart sample again"], "named by the caption (aria-labelledby)");
  const lists = byRole("list").filter((n) => /Text alternative/i.test(n.name?.value ?? ""));
  assert.equal(lists.length, 5, "the text alternative is a list named 'Text alternative'");
  const items = byRole("listitem");
  assert.ok(items.length >= 10, "with list items");
  const inner = nodes.filter((n) => !n.ignored && /^(StaticText|InlineTextBox)$/.test(n.role?.value) && /^(Valid\?|Ship|Reject|Checks stage)$/.test(n.name?.value ?? ""));
  if (process.env.WLG_PRINT_AX) console.log("inner diagram text nodes in Edge's tree:", inner.length, "figure roles:", byRole("figure").length);
  // MEASURED: Chromium keeps the labels as children of the image node (the ARIA 'presentational children' pruning is left to the platform layer, not verified with a screen reader).
  // What the structure guarantees, and what is asserted: every label is INSIDE an image node (never a sibling in the page's reading order), so the list is the one reading order.
  const byId = new Map(nodes.map((n) => [n.nodeId, n]));
  const insideImage = (n) => { for (let p = byId.get(n.parentId); p; p = byId.get(p.parentId)) if (p.role?.value === "image") return true; return false; };
  assert.ok(inner.length >= 8, "the labels exist in the tree (measured)");
  assert.ok(inner.every(insideImage), "and each one is a descendant of an image node");
  assert.equal(byRole("figure").length, 5, "figure + figcaption");
  // Selectable and findable: the text is real DOM text.
  const sel = await j(b, `(() => { const s = document.querySelector('figure.wlg-figure svg'); const g = getSelection(); g.removeAllRanges(); const r = document.createRange(); r.selectNodeContents(s); g.addRange(r); return g.toString(); })()`);
  for (const w of ["Start", "Valid?", "Ship", "Reject", "Done", "Store", "yes", "no", "Checks stage"]) assert.ok(sel.includes(w), `selectable: ${w}`);
  const found = await b.evaluate("window.find('Reject', false, false, true, false, false, false)");
  assert.equal(found, true, "window.find locates the diagram text");
});

test("(g) forced-colors (emulated): the diagram frame keeps its palette so a light palette's dark ink is not drawn on a forced black canvas; reduced motion stops edge animation", skip, async (t) => {
  const b = await session(t)(page);
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "forced-colors", value: "active" }, { name: "prefers-color-scheme", value: "dark" }] });
  assert.equal(await b.evaluate("matchMedia('(forced-colors: active)').matches"), true, "emulation is on");
  for (const theme of ["graphite-mono", "rose-cream", "neon-district"]) {
    await b.evaluate(`document.documentElement.setAttribute('data-theme', ${JSON.stringify(theme)})`);
    await sleep(80);
    const want = rolesOf(theme);
    assert.equal(await b.evaluate("getComputedStyle(document.querySelector('.wlg-figure__art')).backgroundColor"), want.code, `${theme}: the frame keeps --code (not forced to Canvas)`);
    assert.equal(await b.evaluate("getComputedStyle(document.querySelector('figure.wlg-figure svg text')).fill"), want.ink, `${theme}: text keeps --ink`);
    assert.equal(await b.evaluate("getComputedStyle(document.querySelector('.wlg-figure figcaption')).color !== getComputedStyle(document.querySelector('.wlg-figure__art')).backgroundColor"), true);
  }
  await b.send("Emulation.setEmulatedMedia", { features: [{ name: "prefers-reduced-motion", value: "reduce" }] });
  const anim = await b.evaluate("[...document.querySelectorAll('figure svg *')].filter((e) => getComputedStyle(e).animationName !== 'none').length");
  assert.equal(anim, 0, "no element animates under reduced motion");
});

for (const [w, h] of [[390, 844], [768, 900], [1024, 900], [1440, 900]]) {
  test(`(f) widths ${w}px: no page overflow, no diagram upscaled beyond its viewBox, inside its frame; the tall pipeline stays readable`, skip, async (t) => {
    responsive ??= makeDoc("responsive", ["pipeline", "build-boundary", "allowlists"].map((name) => {
      const { title, source, textAlternative } = JSON.parse(readFileSync(join(repo, "packages", "generator", "test", "fixtures", "diagram-runtime", `${name}.json`), "utf8"));
      return { title, source, alt: textAlternative };
    }));
    const b = await session(t)(responsive, w, h);
    const r = await j(b, `(() => {
      const figs = [...document.querySelectorAll('figure.wlg-figure')].map((f) => { const s = f.querySelector('svg'), art = f.querySelector('.wlg-figure__art'), vb = s.viewBox.baseVal, rect = s.getBoundingClientRect(), a = art.getBoundingClientRect();
        return { id: s.id, vbw: vb.width, vbh: vb.height, w: rect.width, h: rect.height, inside: rect.left >= a.left - 0.5 && rect.right <= a.right + 0.5, scale: rect.width / vb.width, textPx: 16 * rect.width / vb.width, art: a.width }; });
      return { figs, page: document.documentElement.scrollWidth <= document.documentElement.clientWidth, body: document.body.scrollWidth <= document.documentElement.clientWidth }; })()`);
    assert.ok(r.page && r.body, "no horizontal page overflow");
    assert.equal(r.figs.length, 3);
    for (const f of r.figs) {
      assert.ok(f.w <= Math.ceil(f.vbw) + 0.5, `${f.id}: never wider than its viewBox (${f.w} vs ${f.vbw}): no upscaling`);
      assert.ok(f.scale <= 1.0001 + 1 / f.vbw, `${f.id}: scale ${f.scale.toFixed(2)} <= 1`);
      assert.ok(f.inside, `${f.id}: inside its frame`);
    }
    const pipeline = r.figs.find((f) => f.vbh > 1000);
    assert.ok(pipeline, "the tall pipeline is there");
    assert.ok(pipeline.textPx >= 9, `the tall pipeline text is ${pipeline.textPx.toFixed(1)}px at ${w}px (>= 9px)`);
    if (process.env.WLG_PRINT_WIDTHS) console.log(w, r.figs.map((f) => `${f.id}:${Math.round(f.vbw)}x${Math.round(f.vbh)}->${Math.round(f.w)} text ${f.textPx.toFixed(1)}px`).join(" | "));
  });
}
