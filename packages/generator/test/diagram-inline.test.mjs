// Tests for the inline diagram path: source checks, the closed colour map, the strict inline audit (hostile corpus) and the contrast table.
// Run: node --test packages/generator/test/diagram-inline.test.mjs
// Engine-free tests need nothing. Tests that render real Mermaid output need WLG_MERMAID_DIR (mermaid-cli 12.2.0 + mermaid 12.4.1) and WLG_MERMAID_BROWSER (Edge/Chrome); they are SKIPPED, with a reason, otherwise.
import { test, before } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { auditInlineSvg, parseInlineSvg, serializeInlineSvg, DIAGRAM_ROLES, LIMITS } from "../svg-audit-inline.mjs";
import { SENTINELS, THEME_VARIABLES, INLINE_MAP, InlineSvgError, checkDiagramSource, defaultPalette, paletteFallbacks, diagramHash, prepareInlineSvg } from "../svg-inline.mjs";
import { alternativeItems } from "../../ui/components/diagram/diagram.mts";
import { MERMAID_CONFIG, locateTools, renderMermaid } from "../mermaid.mjs";
import { THEMES, roleOf, ratio, rgbOf } from "./support/palette.mjs";

import { themeRoles } from "../../ui/themes/resolve.mjs";
import { MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const FB = paletteFallbacks(themeRoles());
const ENGINE = MERMAID_DIR;
const BROWSER = MERMAID_BROWSER;
const hasEngine = (() => {
  try {
    const v = (p) => JSON.parse(readFileSync(join(ENGINE, "node_modules", p, "package.json"), "utf8")).version;
    return v("@mermaid-js/mermaid-cli") === "12.2.0" && v("mermaid") === "12.4.1" && existsSync(BROWSER);
  } catch { return false; }
})();
const needEngine = hasEngine ? {} : { skip: "the pinned Mermaid CLI 12.2.0 + Mermaid 12.4.1 and a system browser are not available (own install and system browser, or WLG_MERMAID_DIR/WLG_MERMAID_BROWSER)" };

// ---------------------------------------------------------------- source checks (D2, D1 directives)
test("source: the four allowed types are accepted (graph/flowchart, sequenceDiagram, classDiagram, stateDiagram/-v2), after blank and comment lines", () => {
  for (const s of ["flowchart TD\n A-->B", "graph LR\n A-->B", "flowchart-v2 TD\n A-->B", "sequenceDiagram\n A->>B: hi", "classDiagram\n class A", "classDiagram-v2\n class A", "stateDiagram\n [*] --> A", "stateDiagram-v2\n [*] --> A",
    "\n\n  %% a comment\n%% another\n\nflowchart TD\n A-->B", "flowchart TD; A-->B", "\r\nflowchart TD\r\n A-->B"]) {
    assert.equal(checkDiagramSource(s), null, JSON.stringify(s));
  }
});
test("source: every other type is rejected with a clear message naming the type and the supported ones", () => {
  for (const [s, word] of [["pie title x\n \"a\": 1", "pie"], ["gantt\n title x", "gantt"], ["mindmap\n root", "mindmap"], ["erDiagram\n A ||--o{ B : has", "erDiagram"], ["gitGraph\n commit", "gitGraph"], ["journey\n title x", "journey"],
    ["flowchart-elk TD\n A-->B", "flowchart-elk"], ["Flowchart TD\n A-->B", "Flowchart"], ["timeline\n title x", "timeline"], ["xychart-beta\n x", "xychart-beta"], ["%% c\n\nquadrantChart\n title x", "quadrantChart"], ["flowchartTD\n A-->B", "flowchartTD"]]) {
    const r = checkDiagramSource(s);
    assert.ok(r && r.includes(JSON.stringify(word)) && r.includes("flowchart") && r.includes("sequenceDiagram") && r.includes("classDiagram") && r.includes("stateDiagram"), `${word}: ${r}`);
  }
  assert.match(checkDiagramSource("  \n%% only a comment\n"), /no diagram/);
});
test("source: %%{ directives and front matter are rejected wherever they are (they can change theme, look, layout and colours)", () => {
  const init = '%%{init: {"theme":"dark","themeVariables":{"primaryColor":"#f00"}}}%%';
  for (const s of [`${init}\nflowchart TD\n A-->B`, `flowchart TD\n A-->B\n${init}`, `flowchart TD\n  %%{ init: {"look":"neo"} }%%\n A-->B`, "sequenceDiagram\n%%{config: {\"layout\": \"elk\"}}%%\nA->>B: x", "flowchart TD\n %% {init}\n A-->B\n%%{wrap}%%"]) {
    assert.match(checkDiagramSource(s), /%%\{ directive/, JSON.stringify(s));
  }
  assert.match(checkDiagramSource("---\nconfig:\n  theme: forest\n---\nflowchart TD\n A-->B"), /front matter/);
  assert.match(checkDiagramSource("%% c\n---\nconfig:\n  look: neo\n---\nflowchart TD"), /front matter/);
  assert.equal(checkDiagramSource("flowchart TD\n A[\"50% off %% sale\"] --> B"), null, "a plain %% inside a label line is not a directive");
});

// ---------------------------------------------------------------- default palette from the UI catalog
test("fallbacks: Graphite Mono supplies one plain hex value per diagram role", () => {
  assert.deepEqual(DIAGRAM_ROLES, ["paper", "surface", "ink", "edge-strong", "tint", "code"]);
  const model = (r) => roleOf("graphite-mono", r);
  for (const r of DIAGRAM_ROLES) assert.equal(FB[r], model(r).toLowerCase(), r);
  assert.deepEqual(Object.keys(FB), DIAGRAM_ROLES);
  assert.throws(() => defaultPalette("body{}"), InlineSvgError);
  assert.throws(() => defaultPalette(":root,\n[data-theme]:not([data-theme=\"x\"]) { --paper: #111; }"), /--paper|--surface/);
  assert.throws(() => defaultPalette(":root,\n[data-theme]:not([data-theme=\"x\"]) { --paper: var(--q); --surface:#111111; --ink:#111111; --edge-strong:#111111; --tint:#111111; --code:#111111; }"), /--paper/);
});

// ---------------------------------------------------------------- the configuration
test("config: theme base, look classic and layout dagre are pinned; every theme variable colour is one of the six sentinels; htmlLabels stays off", () => {
  assert.equal(MERMAID_CONFIG.theme, "base");
  assert.equal(MERMAID_CONFIG.look, "classic");
  assert.equal(MERMAID_CONFIG.layout, "dagre");
  assert.equal(MERMAID_CONFIG.securityLevel, "strict");
  assert.equal(MERMAID_CONFIG.htmlLabels, false);
  assert.equal(MERMAID_CONFIG.themeVariables, THEME_VARIABLES);
  const sentinels = new Set(Object.values(SENTINELS));
  assert.equal(sentinels.size, 6, "six distinct sentinels");
  assert.deepEqual(Object.keys(SENTINELS), DIAGRAM_ROLES);
  const colours = Object.entries(THEME_VARIABLES).filter(([k, v]) => typeof v === "string" && v.startsWith("#"));
  assert.ok(colours.length >= 30, `about 30 explicit variables, got ${colours.length}`);
  for (const [k, v] of colours) assert.ok(sentinels.has(v), `${k} is a sentinel`);
  assert.equal(THEME_VARIABLES.darkMode, false);
  assert.ok(Object.isFrozen(MERMAID_CONFIG) && Object.isFrozen(THEME_VARIABLES));
});

// ---------------------------------------------------------------- synthetic Mermaid-like raw output (engine free)
const RAW = (css, body = "", extraRoot = "", root = "wlg-diagram-1") =>
  `<svg id="${root}" width="100%" xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" class="flowchart" style="max-width: 120.5px; background-color: white;" viewBox="0 0 120.5 60" role="graphics-document document" aria-roledescription="flowchart-v2"${extraRoot}><style>${css}</style><g>${body}</g></svg>`;
const prep = (raw, over = {}) => prepareInlineSvg(raw, { rootId: "wlg-diagram-1", captionId: "diagram-1-caption", fallbacks: FB, ...over });
const S = SENTINELS;
const BASE_CSS = `#wlg-diagram-1{font-family:sans-serif;font-size:16px;fill:${S.ink};}#wlg-diagram-1 .node rect{fill:${S.surface};stroke:${S.edge ?? S["edge-strong"]};stroke-width:1px;}`;

test("prepare: sentinels become var(--role, fallback) through the closed map and nothing else is left", () => {
  const r = prep(RAW(`#wlg-diagram-1 .a{fill:${S.surface};stroke:${S["edge-strong"]};color:${S.ink};}#wlg-diagram-1 .b{fill:${S.tint};}#wlg-diagram-1 .c{fill:${S.code};}#wlg-diagram-1 .d{stroke:${S.paper};}`, `<rect class="x" fill="${S.surface}" stroke="${S["edge-strong"]}"/>`));
  for (const [role_, hex] of Object.entries(FB)) assert.ok(r.svg.includes(`var(--${role_}, ${hex})`), role_);
  assert.ok(!/#ab000\d/.test(r.svg), "no sentinel left");
  const withoutVars = r.svg.replace(/var\(--[a-z-]+, #[0-9a-f]{6}\)/g, "");
  assert.doesNotMatch(withoutVars, /#[0-9a-fA-F]{3,8}\b|rgba?\(|hsla?\(/, "no colour literal outside var()");
  assert.equal(auditInlineSvg(r.svg, { rootId: "wlg-diagram-1", captionId: "diagram-1-caption", fallbacks: FB }), null);
});
test("prepare: root is normalised: role=img named by the caption, width from the viewBox (no upscaling), no style/xmlns/aria-roledescription", () => {
  const r = prep(RAW(BASE_CSS));
  const root = parseInlineSvg(r.svg);
  assert.deepEqual(root.attrs.map(([k]) => k), ["id", "class", "viewBox", "width", "role", "aria-labelledby"]);
  assert.equal(root.attrs.find(([k]) => k === "width")[1], "121", "ceil of the viewBox width 120.5");
  assert.equal(r.width, 121);
  assert.equal(r.height, 60);
  assert.equal(root.attrs.find(([k]) => k === "role")[1], "img");
  assert.equal(root.attrs.find(([k]) => k === "aria-labelledby")[1], "diagram-1-caption");
  assert.ok(!/background|max-width|xmlns|aria-roledescription/.test(r.svg));
});
test("prepare: colours from the source (classDef, style, linkStyle, rect directives) FAIL, in every carrier: stylesheet, style attribute, paint attribute", () => {
  const carriers = {
    "stylesheet hex": RAW(`${BASE_CSS}#wlg-diagram-1 .custom rect{fill:#c6e2ff!important;}`),
    "stylesheet rgb": RAW(`${BASE_CSS}#wlg-diagram-1 .plain rect{fill:rgb(238, 238, 238)!important;}`),
    "stylesheet named": RAW(`${BASE_CSS}#wlg-diagram-1 .x path{stroke:tomato;}`),
    "stylesheet hsl": RAW(`${BASE_CSS}#wlg-diagram-1 .x path{stroke:hsl(10 20% 30%);}`),
    "stylesheet short hex": RAW(`${BASE_CSS}#wlg-diagram-1 .x path{fill:#f00;}`),
    "stylesheet hex8": RAW(`${BASE_CSS}#wlg-diagram-1 .x path{fill:#ff000080;}`),
    "style attribute": RAW(BASE_CSS, '<rect style="fill:#f9f;stroke:#333"/>'),
    "paint attribute": RAW(BASE_CSS, '<rect fill="rgb(200,200,200)"/>'),
    "paint attribute named": RAW(BASE_CSS, '<rect fill="red"/>'),
    "a colour that is only 'known' elsewhere (#666 in a user rule, not on a sequence actor)": RAW(`${BASE_CSS}#wlg-diagram-1 .x rect{fill:#666;}`),
    "black outside a marker": RAW(BASE_CSS, '<path stroke="black"/>'),
    "var() the user wrote": RAW(`${BASE_CSS}#wlg-diagram-1 .x rect{fill:var(--evil, #000000);}`),
    "color-mix": RAW(`${BASE_CSS}#wlg-diagram-1 .x rect{fill:color-mix(in srgb, red 50%, blue);}`),
    "sentinel-like colour that is not a sentinel": RAW(`${BASE_CSS}#wlg-diagram-1 .x rect{fill:#ab0007;}`),
  };
  for (const [name, raw] of Object.entries(carriers)) {
    assert.throws(() => prep(raw), (e) => e instanceof InlineSvgError && /colour|not allowed|rejected/.test(e.message), name);
  }
  assert.throws(() => prep(RAW(`${BASE_CSS}#wlg-diagram-1 .x rect{fill:#c6e2ff;}`)), /diagrams take every colour from the palette/);
});
test("prepare: Mermaid's known literals are mapped by CONTEXT only (sequence actor, lifeline, note, activation, marker), the closed map never accepts them by value", () => {
  const ok = prep(RAW(BASE_CSS, `<rect class="actor actor-top" fill="#eaeaea" stroke="#666"/><line class="actor-line 200" stroke="#999"/><rect class="note" fill="#EDF2AE" stroke="#666"/><rect class="activation0" fill="#EDF2AE" stroke="#666"/><defs><marker id="wlg-diagram-1-crosshead"><path stroke="#000000" fill="none" d="M 1,2 L 6,7"/></marker><marker id="wlg-diagram-1-x"><path stroke="black"/></marker></defs>`));
  assert.match(ok.svg, /<rect class="actor actor-top" fill="var\(--surface, #1e1e1e\)" stroke="var\(--edge-strong, #7e7e7e\)"\/>/);
  assert.match(ok.svg, /<line class="actor-line 200" stroke="var\(--edge-strong, #7e7e7e\)"\/>/);
  assert.match(ok.svg, /<rect class="note" fill="var\(--tint, #303030\)"/);
  assert.match(ok.svg, /<marker id="wlg-diagram-1-crosshead"><path stroke="var\(--edge-strong, #7e7e7e\)"/);
  const badge = prep(RAW(`${BASE_CSS}#wlg-diagram-1 .sequenceNumber{fill:${S.paper};}#wlg-diagram-1 [id$="-sequencenumber"]{fill:${S["edge-strong"]};}#wlg-diagram-1 [id$="-arrowhead"] path{fill:${S["edge-strong"]};}`));
  assert.match(badge.svg, /\[id\$="-sequencenumber"\]\{fill:var\(--ink, #f2f2f2\);\}/, "the autonumber badge is ink (so its paper digit passes 4.5:1 in all palettes)");
  assert.match(badge.svg, /\.sequenceNumber\{fill:var\(--paper, #121212\);\}/);
  assert.match(badge.svg, /\[id\$="-arrowhead"\] path\{fill:var\(--edge-strong, #7e7e7e\);\}/, "other edge-strong fills keep their role");
  assert.throws(() => prep(RAW(BASE_CSS, '<rect class="plain" fill="#eaeaea"/>')), InlineSvgError, "same literal on another element fails");
  assert.throws(() => prep(RAW(BASE_CSS, '<circle class="actor" fill="#eaeaea"/>')), InlineSvgError, "same literal on another element name fails");
});
test("prepare: dead Mermaid rules (neo look, :root, popups, tooltips, html labels, KaTeX, icons) and decorative drop shadows are removed, not passed through", () => {
  const css = `${BASE_CSS}#wlg-diagram-1 :root{--mermaid-font-family:sans-serif;}#wlg-diagram-1 div.mermaidTooltip{position:absolute;z-index:100;background:${S.code};}#wlg-diagram-1 .actorPopupMenu{position:absolute;}#wlg-diagram-1 .labelBkg{background-color:rgba(171, 0, 6, 0.5);}#wlg-diagram-1 [data-look="neo"].node polygon{stroke:${S["edge-strong"]};filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));}#wlg-diagram-1 .node .katex path{fill:#000;stroke:#000;}#wlg-diagram-1 .cluster-label span p{background-color:transparent;}#wlg-diagram-1 p{margin:0;}#wlg-diagram-1 .icon-shape,#wlg-diagram-1 .image-shape{background-color:${S.code};}#wlg-diagram-1 g rect.rect{filter:drop-shadow( 1px 2px 2px rgba(185,185,185,1));stroke:${S["edge-strong"]};}#wlg-diagram-1 .statediagram .edgeLabel{color:red;}`;
  const r = prep(RAW(css));
  for (const gone of [":root", "mermaidTooltip", "position", "z-index", "actorPopupMenu", "labelBkg", "data-look", "katex", "span p", "margin", "icon-shape", "drop-shadow", "rgba(", "statediagram .edgeLabel"]) assert.ok(!r.svg.includes(gone), `${gone} was removed`);
  assert.match(r.svg, /#wlg-diagram-1 g rect\.rect\{stroke:var\(--edge-strong, #7e7e7e\);\}/, "the rest of a rule with a shadow stays");
  assert.throws(() => prep(RAW(css, '<g class="node" data-look="neo"/>')), /data-look="neo"/, "neo elements make the dead-rule assumption false: fail");
});
test("prepare: ids are unique per placement: unprefixed Mermaid ids are prefixed, and a raw id that does not match the requested root fails", () => {
  const r = prep(RAW(BASE_CSS, '<g id="actor1"/><g id="root-1"/><g id="wlg-diagram-1-flowchart-A-0"/>'));
  assert.match(r.svg, /id="wlg-diagram-1-actor1"/);
  assert.match(r.svg, /id="wlg-diagram-1-root-1"/);
  assert.match(r.svg, /id="wlg-diagram-1-flowchart-A-0"/);
  assert.throws(() => prep(RAW(BASE_CSS, "", "", "my-svg")), /expected wlg-diagram-1/);
  const a = prep(RAW(BASE_CSS, '<g id="n"/>'), { rootId: "wlg-diagram-1" });
  const b = prep(RAW(BASE_CSS.replace(/wlg-diagram-1/g, "wlg-diagram-2"), '<g id="n"/>', "", "wlg-diagram-2"), { rootId: "wlg-diagram-2", captionId: "diagram-2-caption" });
  const ids = (s) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(a.svg).filter((i) => ids(b.svg).includes(i)), [], "the same source twice shares no id");
});
test("prepare: @keyframes names are prefixed by the root id (and the animation that uses them), so they cannot collide on a page", () => {
  const r = prep(RAW(`${BASE_CSS}@keyframes dash{to{stroke-dashoffset:0;}}@keyframes edge-animation-frame{from{stroke-dashoffset:0;}}#wlg-diagram-1 .edge-animation-slow{stroke-dasharray:9,5!important;stroke-dashoffset:900;animation:dash 50s linear infinite;stroke-linecap:round;}`));
  assert.match(r.svg, /@keyframes wlg-diagram-1-dash\{to\{stroke-dashoffset:0;\}\}/);
  assert.match(r.svg, /@keyframes wlg-diagram-1-edge-animation-frame/);
  assert.match(r.svg, /animation:wlg-diagram-1-dash 50s linear infinite;/);
  assert.ok(!/@keyframes (dash|edge)/.test(r.svg));
});
test("prepare: title/desc/symbol/filter and empty <defs> are removed; the SVG cannot carry its own accessible name (the caption names it)", () => {
  const r = prep(RAW(BASE_CSS, '<title id="chart-title-x">My title</title><desc id="d">My desc</desc><defs><filter id="f"><feDropShadow dx="4"/></filter></defs><defs><symbol id="s"><path d="M0 0"/></symbol></defs><g class="node"><text><tspan>Hi</tspan></text></g>'));
  assert.ok(!/<title|<desc|<filter|<symbol|<defs/.test(r.svg));
  assert.match(r.svg, /<text><tspan>Hi<\/tspan><\/text>/);
});
test("prepare: the generation hash covers source, configuration, versions, the closed map and the fallbacks", () => {
  const base = { source: "flowchart TD\n A-->B", config: MERMAID_CONFIG, versions: { cli: "12.2.0", mermaid: "12.4.1" }, fallbacks: FB };
  const h = diagramHash(base);
  assert.match(h, /^[0-9a-f]{64}$/);
  assert.equal(diagramHash({ ...base }), h, "deterministic");
  assert.notEqual(diagramHash({ ...base, source: "flowchart TD\n A-->C" }), h);
  assert.notEqual(diagramHash({ ...base, config: { ...MERMAID_CONFIG, look: "neo" } }), h);
  assert.notEqual(diagramHash({ ...base, versions: { cli: "12.2.0", mermaid: "12.4.2" } }), h);
  assert.notEqual(diagramHash({ ...base, fallbacks: { ...FB, ink: "#000000" } }), h);
  assert.ok(INLINE_MAP.sentinels && INLINE_MAP.roles && INLINE_MAP.deadSelectors.length >= 8, "the map is part of the identity");
});

// ---------------------------------------------------------------- the strict audit
const CAP = "diagram-1-caption";
const ROOT = "wlg-diagram-1";
const root = (inner, attrs = ` class="flowchart" viewBox="0 0 100 50" width="100"`) => `<svg id="${ROOT}"${attrs} role="img" aria-labelledby="${CAP}">${inner}</svg>`;
const audit = (svg, extra = {}) => auditInlineSvg(svg, { rootId: ROOT, captionId: CAP, fallbacks: FB, ...extra });
const STYLE = (css) => `<style>${css}</style>`;
const GOOD_CSS = `#${ROOT}{font-family:sans-serif;font-size:16px;fill:var(--ink, ${FB.ink});}#${ROOT} .node rect{fill:var(--surface, ${FB.surface});stroke:var(--edge-strong, ${FB["edge-strong"]});stroke-width:1px;}#${ROOT} text.actor&gt;tspan{fill:var(--ink, ${FB.ink});}`;
const GOOD = root(`${STYLE(GOOD_CSS)}<g class="node default" id="${ROOT}-flowchart-A-0" transform="translate(10.5, 20)"><rect class="basic" x="-5" y="-5" width="10" height="10" rx="3" ry="3" style="stroke-width: 2;"/><text x="0" y="0" text-anchor="middle" font-family="sans-serif"><tspan x="0" dy="1.1em">Hi &amp; bye &lt;b&gt;</tspan></text></g><defs><marker id="${ROOT}-pointEnd" viewBox="0 0 10 10" refX="5" refY="5" markerUnits="userSpaceOnUse" markerWidth="8" markerHeight="8" orient="auto"><path d="M 0 0 L 10 5 L 0 10 z" fill="var(--edge-strong, ${FB["edge-strong"]})" stroke="var(--edge-strong, ${FB["edge-strong"]})"/></marker></defs><path d="M0,0 L10,10" marker-end="url(#${ROOT}-pointEnd)" fill="none" stroke="var(--edge-strong, ${FB["edge-strong"]})" data-et="edge" data-id="L_A_B_0"/>`);

test("audit: a canonical inline SVG with scoped CSS, ids, markers and escaped text passes; it is a fixed point of parse+serialize", () => {
  assert.equal(audit(GOOD), null);
  assert.equal(serializeInlineSvg(parseInlineSvg(GOOD)), GOOD);
});

// The hostile corpus: every entry must be rejected (or, where stated, neutralised).
const style = (css) => root(STYLE(`${GOOD_CSS}${css}`));
const CORPUS = {
  "nested </style> breakout": root(`<style>#${ROOT} .a{fill:none}</style><script>alert(1)</script><style>#${ROOT} .b{fill:none}</style>`),
  "<svg><style> breakout with a tag inside an attribute": root(`<style>#${ROOT} a{fill:none} <a title="</style><img src=x onerror=alert(1)>"></a></style>`),
  "CDATA in style": root(`<style><![CDATA[#${ROOT}{fill:none}]]></style>`),
  "CDATA in text": root(`<text><![CDATA[<script>alert(1)</script>]]></text>`),
  "<math> namespace trick": root(`<math><mi xlink:href="javascript:alert(1)">x</mi></math>`),
  "<foreignObject> with iframe": root(`<foreignObject><iframe src="javascript:alert(1)"/></foreignObject>`),
  "<foreignObject> empty (allow-list entry alone must not open it)": root(`<foreignObject width="1" height="1"/>`),
  "<foreignObject> with plain text": root(`<foreignObject width="1" height="1">label</foreignObject>`),
  "<foreignObject> with html namespace": root(`<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>`),
  "<a xlink:href=javascript:>": root(`<a xlink:href="javascript:alert(1)"><text>x</text></a>`),
  "<a href=javascript:>": root(`<a href="javascript:alert(1)"><text>x</text></a>`),
  "onload on the root": `<svg id="${ROOT}" onload="alert(1)" class="flowchart" viewBox="0 0 100 50" width="100" role="img" aria-labelledby="${CAP}"/>`,
  "onclick on a rect": root(`<rect onclick="alert(1)" width="1" height="1"/>`),
  "onerror on a g": root(`<g onerror="alert(1)"/>`),
  "<use href=#x>": root(`<g id="${ROOT}-x"/><use href="#${ROOT}-x"/>`),
  "<use xlink:href=data:>": root(`<use xlink:href="data:image/svg+xml;base64,PHN2Zy8+"/>`),
  "<image href=https://evil>": root(`<image href="https://evil.example/x.png"/>`),
  "<script>": root(`<script>alert(1)</script>`),
  "<ScRiPt> mixed case": root(`<ScRiPt>alert(1)</ScRiPt>`),
  "<SCRIPT src>": root(`<SCRIPT src="//evil.example/x.js"/>`),
  "<sCrIpT> without closing": root(`<sCrIpT>alert(1)`),
  "<svg:script> namespace prefix": root(`<svg:script>alert(1)</svg:script>`),
  "<animate> / <set> (can set href)": root(`<a id="${ROOT}-a"/><set attributeName="href" to="javascript:alert(1)"/>`),
  "html breakout element <p>": root(`<p>x</p>`),
  "html breakout element <img>": root(`<img src="x" onerror="alert(1)"/>`),
  "html breakout element <b> in text": root(`<text><b>x</b></text>`),
  "<title> with markup": root(`<title><img src=x onerror=alert(1)></title>`),
  "selector escapes: body": style(`body{fill:red}`),
  "selector escapes: html": style(`html{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: :root": style(`:root{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: * ": style(`*{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: root then :root": style(`#${ROOT} :root{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: list with a second unscoped selector": style(`#${ROOT} .a,body{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: sibling combinator": style(`#${ROOT} ~ p{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: adjacent sibling": style(`#${ROOT} + div{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: pseudo-class": style(`#${ROOT}:has(+ p){fill:var(--ink, ${FB.ink})}`),
  "selector escapes: another placement's root": style(`#wlg-diagram-2 .a{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: root id is only a prefix (#wlg-diagram-10)": style(`#wlg-diagram-10 .a{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: class selector": style(`.wlg-page{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: html after the root": style(`#${ROOT} html{fill:var(--ink, ${FB.ink})}`),
  "selector escapes: escaped characters": style(`#${ROOT} .a\\62ody{fill:var(--ink, ${FB.ink})}`),
  "@import": style(`@import "https://evil.example/a.css";`),
  "@import url()": style(`@import url(//evil.example/a.css);`),
  "@font-face": style(`@font-face{font-family:x;src:url(https://evil.example/f.woff)}`),
  "@media": style(`@media print{#${ROOT} .a{fill:none}}`),
  "expression()": style(`#${ROOT} .a{fill:expression(alert(1))}`),
  "behavior / -moz-binding": style(`#${ROOT} .a{behavior:url(x.htc);-moz-binding:url(x.xml#a)}`),
  "CSS url(//evil)": style(`#${ROOT} .a{fill:url(//evil.example/a.svg#x)}`),
  "CSS url(https://evil)": style(`#${ROOT} .a{fill:url(https://evil.example/a.svg#x)}`),
  "CSS cursor url": style(`#${ROOT} .a{cursor:url(//evil.example/c.cur),auto}`),
  "CSS url(data:)": style(`#${ROOT} .a{fill:url("data:image/svg+xml;base64,AAAA")}`),
  "CSS url(#missing)": style(`#${ROOT} .a{fill:url(#nowhere)}`),
  "CSS backslash escape of url": style(`#${ROOT} .a{fill:\\75rl(javascript:1)}`),
  "CSS comment to hide a token": style(`#${ROOT} .a{fill:/**/red}`),
  "CSS position (page overlay)": style(`#${ROOT} .a{position:fixed;inset:0;z-index:9999}`),
  "CSS pointer-events / content": style(`#${ROOT} .a{pointer-events:none;content:"x"}`),
  "CSS custom property declaration": style(`#${ROOT}{--x:1;}`),
  "CSS var() of a non-role custom property": style(`#${ROOT} .a{fill:var(--evil, ${FB.ink})}`),
  "CSS var() with a wrong fallback": style(`#${ROOT} .a{fill:var(--ink, #000000)}`),
  "CSS var() without fallback": style(`#${ROOT} .a{fill:var(--ink)}`),
  "CSS var() nested": style(`#${ROOT} .a{fill:var(--ink, var(--paper))}`),
  "CSS colour literal": style(`#${ROOT} .a{fill:#ff0000}`),
  "CSS markup in a value": style(`#${ROOT} .a{fill:none}</style><script>alert(1)</script><style>`),
  "CSS at-rule keyframes with a global name": style(`@keyframes dash{to{stroke-dashoffset:0}}`),
  "CSS animation without keyframes of this SVG": style(`#${ROOT} .a{animation:other 5s linear infinite}`),
  "CSS second <style>": root(`${STYLE(GOOD_CSS)}${STYLE(GOOD_CSS)}`),
  "<style> not a child of the root": root(`<g>${STYLE(GOOD_CSS)}</g>`),
  "<style> with an entity that decodes to markup": root(STYLE(`${GOOD_CSS}#${ROOT} .a{fill:none}&lt;/style&gt;&lt;script&gt;`)),
  "style attribute: position": root(`<g style="position:fixed;inset:0"/>`),
  "style attribute: url to the network": root(`<g style="fill:url(https://evil.example/x.svg#a)"/>`),
  "style attribute: colour": root(`<g style="fill:red"/>`),
  "style attribute: custom property": root(`<g style="--x:1"/>`),
  "style attribute: expression": root(`<g style="width:expression(alert(1))"/>`),
  "style attribute: behavior": root(`<g style="behavior:url(x.htc)"/>`),
  "id collision with another diagram on the page (same source twice)": { svg: GOOD, extra: { usedIds: new Set([`${ROOT}-flowchart-A-0`]) } },
  "id not prefixed by the root": root(`<g id="evil"/>`),
  "id prefixed by another root": root(`<g id="wlg-diagram-2-a"/>`),
  "id prefixed by a longer root (wlg-diagram-10)": root(`<g id="wlg-diagram-10"/>`),
  "duplicate id inside the SVG": root(`<g id="${ROOT}-a"/><g id="${ROOT}-a"/>`),
  "id with markup characters": root(`<g id="${ROOT}-a b"/>`),
  "url(#id) to an id outside the SVG": root(`<path d="M0 0" marker-end="url(#elsewhere)"/>`),
  "marker attribute with an external url": root(`<path d="M0 0" marker-end="url(https://evil.example/m.svg#a)"/>`),
  "fill attribute with javascript:": root(`<rect fill="javascript:alert(1)"/>`),
  "fill attribute with a data: url": root(`<rect fill="url(data:image/png;base64,AAAA)"/>`),
  "fill attribute with a colour literal": root(`<rect fill="#f00"/>`),
  "xlink namespace attribute": root(`<rect xlink:href="https://evil.example/"/>`),
  "xmlns attribute on a child": root(`<g xmlns="http://www.w3.org/1999/xhtml"/>`),
  "unknown attribute": root(`<rect srcdoc="<script>alert(1)</script>"/>`),
  "tabindex / contenteditable": root(`<g tabindex="0" contenteditable="true"/>`),
  "unclosed tag": root(`<g><g/>`),
  "unclosed root": `<svg id="${ROOT}" class="flowchart" viewBox="0 0 100 50" width="100" role="img" aria-labelledby="${CAP}"><g/>`,
  "unterminated tag": root(`<g class="a"`),
  "unterminated attribute value": root(`<g class="a/>`),
  "mismatched closing tag": root(`<g></text>`),
  "unquoted attribute": root(`<rect width=1/>`),
  "single-quoted attribute": root(`<rect width='1'/>`),
  "duplicate attribute (HTML keeps the first, XML rejects)": root(`<rect width="1" width="2"/>`),
  "'>' inside an attribute value": root(`<rect class="a>b"/>`),
  "'<' inside an attribute value": root(`<rect class="a<b"/>`),
  "NUL byte in text": root(`<text>a\u0000b</text>`),
  "NUL byte in an attribute": root(`<g class="a\u0000b"/>`),
  "NUL byte in a tag name": root(`<g\u0000/>`),
  "C0 control in text": root(`<text>a\u0001b</text>`),
  "U+2028 in text": root(`<text>a\u2028b</text>`),
  "lone surrogate": root(`<text>a\ud800b</text>`),
  "raw & in text": root(`<text>a & b</text>`),
  "raw > in text": root(`<text>a > b</text>`),
  "entity without semicolon": root(`<text>&lt script</text>`),
  "numeric entity for <": root(`<text>&#60;script&#62;</text>`),
  "hex entity for <": root(`<text>&#x3c;script&#x3e;</text>`),
  "named HTML entity": root(`<text>&Tab;&NewLine;&nbsp;</text>`),
  "&apos; / &#39; (not canonical)": root(`<text>it&apos;s &#39;x&#39;</text>`),
  "&quot; in text (not canonical)": root(`<text>&quot;x&quot;</text>`),
  "entity in an attribute that is not predefined": root(`<g class="a&#98;"/>`),
  "text directly in <g>": root(`<g>visible text</g>`),
  "HTML comment": root(`<g/><!-- <script>alert(1)</script> -->`),
  "conditional comment": root(`<!--[if IE]><script>alert(1)</script><![endif]-->`),
  "processing instruction": root(`<?xml-stylesheet href="evil.css"?>`),
  "DOCTYPE inside": root(`<!DOCTYPE svg [<!ENTITY x "y">]>`),
  "document prolog": `<?xml version="1.0"?>${GOOD}`,
  "document starts with a doctype": `<!DOCTYPE svg>${GOOD}`,
  "text before the root": `x${GOOD}`,
  "text after the root": `${GOOD}x`,
  "two roots": `${GOOD}${GOOD}`,
  "nested <svg>": root(`<svg viewBox="0 0 1 1"/>`),
  "root with an event handler (no allow-list entry)": `<svg id="${ROOT}" onload="alert(1)" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="${CAP}"/>`,
  "root with xmlns": `<svg id="${ROOT}" xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="${CAP}"/>`,
  "root with a style attribute": `<svg id="${ROOT}" style="position:fixed" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="${CAP}"/>`,
  "root name wrong": `<svg id="wlg-diagram-9" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="${CAP}"/>`,
  "root role wrong": `<svg id="${ROOT}" viewBox="0 0 1 1" width="1" role="presentation" aria-labelledby="${CAP}"/>`,
  "root aria-labelledby points elsewhere": `<svg id="${ROOT}" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="somewhere"/>`,
  "root width not a number": `<svg id="${ROOT}" viewBox="0 0 1 1" width="100%" role="img" aria-labelledby="${CAP}"/>`,
  "root viewBox junk": `<svg id="${ROOT}" viewBox="0 0 1;alert(1)" width="1" role="img" aria-labelledby="${CAP}"/>`,
  "a path with a script-looking d": root(`<path d="M0 0 <script>"/>`),
  "a transform with a function that is not geometry": root(`<g transform="url(javascript:1)"/>`),
  "a font-family with a url": root(`<text font-family="url(//evil)">x</text>`),
  "empty input": "",
  "not a string": null,
  "html page": `<html><body>hi</body></html>`,
  "not canonical: an empty element written open and closed": root(`<g></g>`),
  "not canonical: whitespace in the closing tag": root(`<g>x </g >`),
  "huge input (over the byte limit)": root(`<text>${"a".repeat(LIMITS.bytes + 1)}</text>`),
  "very deep nesting": root("<g>".repeat(LIMITS.depth + 5) + "</g>".repeat(LIMITS.depth + 5)),
  "too many attributes": root(`<g ${Array.from({ length: LIMITS.attributes + 5 }, (_, i) => `data-a${String.fromCharCode(97 + (i % 26))}${String.fromCharCode(97 + Math.floor(i / 26))}="1"`).join(" ")}/>`),
  "huge <style>": root(STYLE(`#${ROOT} .a{fill:none}`.repeat(Math.ceil(LIMITS.styleBytes / 20)))),
};

test(`audit hostile corpus: all ${Object.keys(CORPUS).length} adversarial documents are rejected (and the benign one still passes)`, () => {
  assert.ok(Object.keys(CORPUS).length >= 25, "at least 25 entries");
  assert.equal(audit(GOOD), null, "the control passes");
  const accepted = [];
  for (const [name, entry] of Object.entries(CORPUS)) {
    const svg = typeof entry === "object" && entry !== null ? entry.svg : entry;
    const extra = typeof entry === "object" && entry !== null ? entry.extra : {};
    let reason;
    try { reason = audit(svg, extra); } catch (e) { reason = `THROWN ${e.message}`; }
    if (reason === null) accepted.push(name);
    else assert.equal(typeof reason, "string");
  }
  assert.deepEqual(accepted, [], "every entry must be rejected");
});
test("audit: the reasons are specific (a reader can tell what was refused)", () => {
  const why = (name) => { const e = CORPUS[name]; return audit(typeof e === "object" ? e.svg : e, typeof e === "object" ? e.extra : {}); };
  assert.match(why("<script>"), /forbidden element <script>/);
  assert.match(why("<ScRiPt> mixed case"), /unknown element <ScRiPt>/);
  assert.match(why("<foreignObject> with iframe"), /forbidden element <foreignObject>/);
  assert.match(why("<use href=#x>"), /forbidden element <use>/);
  assert.match(why("onclick on a rect"), /attribute "onclick"/);
  assert.match(why("CDATA in style"), /comment, CDATA, doctype/);
  assert.match(why("selector escapes: body"), /does not start with #wlg-diagram-1/);
  assert.match(why("selector escapes: sibling combinator"), /not allowed/);
  assert.match(why("@import"), /at-rule other than @keyframes/);
  assert.match(why("CSS custom property declaration"), /custom property --x is declared/);
  assert.match(why("CSS position (page overlay)"), /property "position" is not allowed/);
  assert.match(why("id collision with another diagram on the page (same source twice)"), /duplicate id/);
  assert.match(why("id not prefixed by the root"), /not prefixed by wlg-diagram-1/);
  assert.match(why("NUL byte in text"), /forbidden character U\+0000/);
  assert.match(why("numeric entity for <"), /not one of the predefined/);
  assert.match(why("duplicate attribute (HTML keeps the first, XML rejects)"), /duplicate attribute width/);
  assert.match(why("single-quoted attribute"), /double quotes/);
  assert.match(why("huge input (over the byte limit)"), /larger than/);
  assert.match(why("very deep nesting"), /nesting deeper/);
  assert.match(why("not canonical: an empty element written open and closed"), /canonical/);
});
test("audit: entity-encoded markup in labels is NEUTRALISED, not interpreted: &lt;script&gt; stays text through parse and serialize, and ids stay unique across two diagrams", () => {
  const label = root(`<text>&lt;script&gt;alert(1)&lt;/script&gt; &amp;lt;b&amp;gt; &lt;/style&gt;</text>`);
  assert.equal(audit(label), null, "escaped text is plain character data");
  const tree = parseInlineSvg(label);
  assert.equal(tree.kids[0].kids[0], "<script>alert(1)</script> &lt;b&gt; </style>", "decoded as text only");
  assert.equal(serializeInlineSvg(tree), label, "and re-serialised as escaped text: a raw '<' never appears");
  assert.ok(!/<script|<\/style/i.test(label));
  const used = new Set();
  assert.equal(audit(GOOD, { usedIds: used }), null);
  assert.ok(used.has(`${ROOT}-flowchart-A-0`) && used.has(ROOT), "a passed SVG registers its ids");
  const second = GOOD.replaceAll("wlg-diagram-1", "wlg-diagram-2").replaceAll("diagram-1-caption", "diagram-2-caption");
  assert.equal(auditInlineSvg(second, { rootId: "wlg-diagram-2", captionId: "diagram-2-caption", fallbacks: FB, usedIds: used }), null, "a different placement has other ids");
  assert.match(audit(GOOD, { usedIds: used }), /duplicate id/, "the same placement twice collides");
});
test("audit: a document the strict parser cannot classify is never accepted: every prefix of a good SVG is rejected", () => {
  for (let n = 0; n < GOOD.length; n += 7) assert.notEqual(audit(GOOD.slice(0, n)), null, `prefix ${n}`);
  for (const junk of ["<", "<svg", "<svg ", `<svg id="a`, "</svg>"]) assert.notEqual(audit(junk), null, junk);
});
test("audit: parser limits, canonical serializer and string handling are exact", () => {
  assert.equal(serializeInlineSvg(parseInlineSvg(root(`<g class="a&amp;b &quot;q&quot;"/>`))), root(`<g class="a&amp;b &quot;q&quot;"/>`));
  assert.throws(() => parseInlineSvg(""), /empty/);
  assert.equal(audit(`<svg id="${ROOT}" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="${CAP}"/>`), null, "an empty drawing is still a valid SVG");
  assert.throws(() => auditInlineSvg(GOOD, { rootId: "evil", captionId: CAP, fallbacks: FB }), /invalid root id/);
});

// ---------------------------------------------------------------- contrast over the 16 palettes (measured from core.css)
test("contrast: text on every fill it sits on is at least 4.5:1 and every stroke at least 3:1 in all 16 palettes", () => {
  assert.equal(THEMES.length, 16);
  // [foreground role, background role, minimum, what it is]
  const PAIRS = [
    ["ink", "surface", 4.5, "node, actor and class-box text on the node fill"],
    ["ink", "tint", 4.5, "cluster title, note and loop-label text on the tint fill"],
    ["ink", "code", 4.5, "edge-label text on its plate and on the figure surface"],
    ["paper", "ink", 4.5, "autonumber digit (paper) on its badge (ink)"],
    ["edge-strong", "surface", 3, "node border / arrowhead on a node"],
    ["edge-strong", "tint", 3, "cluster border, note border, line crossing a cluster"],
    ["edge-strong", "code", 3, "lines, arrows and borders on the figure surface"],
  ];
  const table = [];
  const failures = [];
  for (const [fg, bg, min, what] of PAIRS) {
    let worst = Infinity, worstTheme = "";
    for (const t of THEMES) {
      const c = (r) => rgbOf(roleOf(t, r));
      const v = ratio(c(fg), c(bg));
      if (v < worst) { worst = v; worstTheme = t; }
      if (v < min) failures.push(`${t}: ${fg} on ${bg} = ${v.toFixed(2)} < ${min} (${what})`);
    }
    table.push(`${fg} on ${bg}: min ${worst.toFixed(2)} (${worstTheme}), need ${min}: ${what}`);
  }
  if (process.env.WLG_PRINT_CONTRAST) console.log(table.join("\n"));
  assert.deepEqual(failures, []);
});

// ---------------------------------------------------------------- the text alternative
test("render: the text alternative splits on line breaks into list items; a hand-typed leading 1. / 1) is dropped; blank lines are skipped", () => {
  assert.deepEqual(alternativeItems("1. Build.\n2) Validate.\r\n3.  Write.\n\n   \nPlain line"), ["Build.", "Validate.", "Write.", "Plain line"]);
  assert.deepEqual(alternativeItems("One paragraph only, 3 words."), ["One paragraph only, 3 words."]);
  assert.deepEqual(alternativeItems("Version 1.2 ships\n2024. was a year\n12) twelve"), ["Version 1.2 ships", "2024. was a year", "twelve"], "only one to three digits followed by . or ) and a space");
  assert.deepEqual(alternativeItems("1."), ["1."], "never an empty list");
  assert.deepEqual(alternativeItems("<b>x</b>\r&amp;"), ["<b>x</b>", "&amp;"], "no interpretation (escaping happens at render)");
});

// ---------------------------------------------------------------- real engine
const SAMPLES = {
  flowchart: "flowchart TD\n  A[Start] --> B{Valid?}\n  subgraph Checks [Checks stage]\n    direction LR\n    B -->|yes| C[Ship]\n    B -->|no| D[Reject]\n  end\n  C -.-> E((Done))\n  D ==> E\n  E --- F[(Store)]\n",
  sequence: "sequenceDiagram\n  autonumber\n  participant U as User\n  participant S as Server\n  U->>S: request\n  activate S\n  Note over U,S: handshake\n  loop retry\n    S-->>U: partial\n  end\n  alt ok\n    S->>U: done\n  else fail\n    S-xU: error\n  end\n  deactivate S\n",
  class: "classDiagram\n  class Animal {\n    +String name\n    +eat() void\n    -sleep() int\n  }\n  class Dog\n  <<interface>> Dog\n  Animal <|-- Dog\n  Animal \"1\" --> \"*\" Toy : owns\n  note for Dog \"good boy\"\n",
  state: "stateDiagram-v2\n  [*] --> Idle\n  Idle --> Busy : start\n  state Busy {\n    [*] --> Run\n    Run --> Wait\n    state Wait {\n      [*] --> Deep\n      Deep --> [*]\n    }\n    Wait --> [*]\n  }\n  Busy --> Idle : stop\n  note right of Idle : resting\n  Busy --> [*]\n",
};
let tools;
const rendered = {};
before(async () => { if (hasEngine) tools = await locateTools(); });
async function realSvg(name, id = 1) {
  const key = `${name}-${id}`;
  rendered[key] ??= renderMermaid(tools, SAMPLES[name], process.env, { svgId: `wlg-diagram-${id}` });
  return rendered[key];
}
test("real engine: flowchart, sequence, class and state output are prepared (closed colour map) and pass the strict audit; every colour is var(--role, fallback); the classic look is in force", needEngine, async () => {
  for (const name of Object.keys(SAMPLES)) {
    const raw = await realSvg(name);
    assert.doesNotMatch(raw, /\sdata-look="neo"/, `${name}: classic look, no neo elements`);
    const r = prep(raw);
    assert.equal(audit(r.svg), null, name);
    assert.ok(!/#ab000\d/.test(r.svg), `${name}: no sentinel left`);
    const bare = r.svg.replace(/var\(--[a-z-]+, #[0-9a-f]{6}\)/g, "");
    assert.doesNotMatch(bare, /#[0-9a-fA-F]{3,8}(?![\w-])|rgba?\(|hsla?\(|(?<![\w-])(?:white|black|red|grey|gray)(?![\w-])/, `${name}: no colour literal outside var()`);
    assert.doesNotMatch(r.svg, /<foreignObject|<script|<use|<image|<title|<desc|<filter|data-look="neo"|drop-shadow|:root|@import|url\((?!#)/, name);
    const roles = new Set([...r.svg.matchAll(/var\(--([a-z-]+),/g)].map((m) => m[1]));
    for (const x of roles) assert.ok(DIAGRAM_ROLES.includes(x), `${name}: only closed-set roles: ${x}`);
    assert.ok(roles.has("ink") && roles.has("edge-strong") && roles.has("surface"), `${name}: text, strokes and fills are themable`);
    assert.ok(r.width >= 200 && r.height >= 100, `${name}: size ${r.width}x${r.height}`);
  }
});
test("real engine: the two placements of the same source share no id and no keyframe name, and the audit with a shared id set accepts both", needEngine, async () => {
  const a = prep(await realSvg("flowchart", 1), { rootId: "wlg-diagram-1", captionId: "diagram-1-caption" });
  const b = prep(await realSvg("flowchart", 2), { rootId: "wlg-diagram-2", captionId: "diagram-2-caption" });
  const ids = (s) => [...s.matchAll(/ id="([^"]+)"/g)].map((m) => m[1]);
  assert.deepEqual(ids(a.svg).filter((i) => ids(b.svg).includes(i)), []);
  assert.ok(!/@keyframes (?!wlg-diagram-)/.test(a.svg + b.svg));
  const used = new Set();
  assert.equal(auditInlineSvg(a.svg, { rootId: "wlg-diagram-1", captionId: "diagram-1-caption", fallbacks: FB, usedIds: used }), null);
  assert.equal(auditInlineSvg(b.svg, { rootId: "wlg-diagram-2", captionId: "diagram-2-caption", fallbacks: FB, usedIds: used }), null);
  assert.match(auditInlineSvg(a.svg, { rootId: "wlg-diagram-1", captionId: "diagram-1-caption", fallbacks: FB, usedIds: used }), /duplicate id/);
});
test("real engine: Mermaid labels that look like markup cannot become markup: <script>, </style>, <img onerror> stay escaped text", needEngine, async () => {
  const raw = await renderMermaid(tools, 'flowchart TD\n  A["<script>alert(1)</script>"] --> B["</style><img src=x onerror=alert(2)>"]\n  B --> C["&lt;b&gt;bold&lt;/b&gt; & more"]\n', process.env, { svgId: "wlg-diagram-1" });
  const r = prep(raw);
  assert.equal(audit(r.svg), null);
  assert.doesNotMatch(r.svg, /<script|<img|onerror=/i, "no raw markup from a label");
  assert.equal((r.svg.match(/<style>/g) || []).length, 1, "one <style> element");
  assert.equal((r.svg.match(/<\/style>/g) || []).length, 1, "and its only closing tag is the real one");
  assert.equal(serializeInlineSvg(parseInlineSvg(r.svg)), r.svg);
});
test("real engine: colours in the source (style, classDef, linkStyle) fail the preparation; a plain diagram with all four edge kinds passes", needEngine, async () => {
  for (const src of ["flowchart TD\n A-->B\n style A fill:#f9f,stroke:#333", "flowchart TD\n A-->B\n classDef hot fill:#ff0000,color:#fff\n class A hot", "flowchart TD\n A-->B\n linkStyle 0 stroke:#ff3,stroke-width:4px", "stateDiagram-v2\n [*] --> A\n classDef big fill:#abcdef\n class A big"]) {
    const raw = await renderMermaid(tools, src, process.env, { svgId: "wlg-diagram-1" });
    assert.throws(() => prep(raw), (e) => e instanceof InlineSvgError && /colour "/.test(e.message), src);
  }
});
