// Inline Mermaid SVG: everything that happens between the engine's output and the page, except the audit (svg-audit-inline.mjs).
//
// Theming (the SENTINEL method, docs/decisions.md "Diagram contract"): Mermaid is rendered once with `theme: base` and an explicit, complete
// set of `themeVariables` in which every painted colour is one of six SENTINEL hex values, one per palette role. Each sentinel is then replaced
// by `var(--<role>, <fallback>)` through an exact, closed map, so the drawing follows the Theme Picker live and still shows the default
// palette where the custom properties are absent. Any other colour literal left in the output (a `style`/`classDef` colour from the source,
// a Mermaid default that the variable set missed) makes generation FAIL; nothing is passed through.
// This module reads no files except, in defaultPalette(), the text of core.css that the caller hands in.
import { createHash } from "node:crypto";
import { DIAGRAM_ROLES, auditInlineSvg, parseInlineSvg, serializeInlineSvg } from "./svg-audit-inline.mjs";

/** The closed set of palette roles a diagram may read (defined next to the audit that enforces it). Nothing else is ever emitted as a custom property. */
export { DIAGRAM_ROLES };

/** One distinct sentinel per role (lowercase 6-digit hex, as Mermaid emits colours). */
export const SENTINELS = Object.freeze({
  paper: "#ab0001",
  surface: "#ab0002",
  ink: "#ab0003",
  "edge-strong": "#ab0004",
  tint: "#ab0005",
  code: "#ab0006",
});

// Which Mermaid theme variable carries which role. Roles, by what the reader sees (all measured on 16 palettes, docs/generation.md):
//   surface      node, actor, state and class-box fill
//   ink          every text
//   edge-strong  every stroke, line and arrowhead (the visible-border role, at least 3:1)
//   tint         cluster, note, activation bar and loop-label fills
//   code         the edge-label plate and the diagram background: the same colour as the figure's art surface, so a label plate is seamless
//   paper        text on an edge-strong fill (the autonumber badge)
const ROLE_VARIABLES = {
  surface: ["primaryColor", "mainBkg", "nodeBkg", "actorBkg", "labelBoxBkgColor", "personBkg", "stateBkg", "compositeTitleBackground", "altBackground", "classBodyBkg"],
  ink: ["primaryTextColor", "secondaryTextColor", "tertiaryTextColor", "textColor", "nodeTextColor", "titleColor", "actorTextColor", "signalTextColor", "labelTextColor", "loopTextColor", "noteTextColor", "classText", "stateLabelColor", "transitionLabelColor", "errorTextColor", "taskTextColor", "labelColor"],
  "edge-strong": ["lineColor", "arrowheadColor", "defaultLinkColor", "primaryBorderColor", "secondaryBorderColor", "tertiaryBorderColor", "nodeBorder", "clusterBorder", "border2", "flowContainerStroke", "actorBorder", "actorLineColor", "labelBoxBorderColor", "signalColor", "noteBorderColor", "activationBorderColor", "compositeBorder", "transitionColor", "specialStateColor", "personBorder", "innerEndBackground"],
  tint: ["secondaryColor", "noteBkgColor", "activationBkgColor", "clusterBkg", "compositeBackground", "errorBkgColor"],
  code: ["tertiaryColor", "background", "edgeLabelBackground", "labelBackgroundColor", "rectBkgColor"],
  paper: ["sequenceNumberColor"],
};

/** Frozen `themeVariables` for Mermaid's `base` theme: every colour a sentinel, `darkMode` off so nothing is derived by inversion. */
export const THEME_VARIABLES = Object.freeze(
  Object.fromEntries([
    ...Object.entries(ROLE_VARIABLES).flatMap(([role, names]) => names.map((n) => [n, SENTINELS[role]])),
    ["darkMode", false],
    ["fontFamily", "sans-serif"],
    ["fontSize", "16px"],
  ]),
);

export class InlineSvgError extends Error {}

// ---------------------------------------------------------------- source checks (before any engine is started)

/** The only Mermaid diagram types accepted: the four whose colour set was inventoried with 0 unmapped colours. */
export const DIAGRAM_KEYWORDS = Object.freeze(["graph", "flowchart", "flowchart-v2", "sequenceDiagram", "classDiagram", "classDiagram-v2", "stateDiagram", "stateDiagram-v2"]);
export const DIAGRAM_TYPES_TEXT = "flowchart (graph/flowchart), sequenceDiagram, classDiagram and stateDiagram (stateDiagram-v2)";

/**
 * @returns {string|null} a reason the Mermaid source is not acceptable, or null. Pure text checks, no engine:
 *  - `%%{` directives are rejected anywhere (an init directive can change the theme, the look, the layout and every colour);
 *  - a YAML front matter block (`---` first) is rejected for the same reason;
 *  - the first line that is not blank and not a `%%` comment must start with one of DIAGRAM_KEYWORDS.
 */
export function checkDiagramSource(source) {
  if (/%%\s*\{/.test(source)) return "the source contains a %%{ directive (init/config directives are not allowed: the generator pins the theme, look, layout and colours)";
  for (const line of source.split(/\r\n|\r|\n/)) {
    const t = line.trim();
    if (t === "" || t.startsWith("%%")) continue;
    if (t.startsWith("---")) return "the source starts with a front matter block (---), which can change the Mermaid configuration; it is not allowed";
    const m = /^[A-Za-z][A-Za-z0-9-]*/.exec(t);
    const word = m ? m[0] : t.slice(0, 20);
    if (!DIAGRAM_KEYWORDS.includes(word)) {
      return `unsupported Mermaid diagram type ${JSON.stringify(word)}; the supported types are ${DIAGRAM_TYPES_TEXT}`;
    }
    return null;
  }
  return "the source has no diagram (only blank or comment lines)";
}

// ---------------------------------------------------------------- palette fallbacks

/** Validate structured UI theme roles before they enter inline SVG. */
export function paletteFallbacks(values) {
  const out = {};
  for (const role of DIAGRAM_ROLES) {
    const value = values[role];
    if (typeof value !== 'string' || !/^#[0-9a-f]{6}$/i.test(value)) {
      throw new InlineSvgError(`the selected theme has no plain #rrggbb value for --${role}`);
    }
    out[role] = value.toLowerCase();
  }
  return out;
}

/**
 * The palette's role values, read from either the canonical default rule or a resolved :root rule, as plain `#rrggbb`.
 * @returns {Record<string,string>} one entry per DIAGRAM_ROLES
 */
export function defaultPalette(tokensCss) {
  const m = /:root,\s*\[data-theme\]:not\([^{]*\{([^}]*)\}/.exec(tokensCss)
    ?? /:root\s*\{([^}]*--palette-name\s*:[^}]*)\}/.exec(tokensCss);
  if (!m) throw new InlineSvgError("cannot find the default palette rule (:root, [data-theme]:not(...)) in core.css");
  const out = {};
  for (const role of DIAGRAM_ROLES) {
    const v = new RegExp(`(?:^|[;\\s])--${role}\\s*:\\s*(#[0-9a-fA-F]{6})\\s*;`).exec(m[1]);
    if (!v) throw new InlineSvgError(`the default palette in core.css has no plain #rrggbb value for --${role}`);
    out[role] = v[1].toLowerCase();
  }
  return out;
}

// ---------------------------------------------------------------- the closed map

const sentinelRole = Object.fromEntries(Object.entries(SENTINELS).map(([role, hex]) => [hex, role]));
const varOf = (role, fallbacks) => `var(--${role}, ${fallbacks[role]})`;

// Mermaid literals that survive an explicit themeVariables set, mapped by CONTEXT (element, attribute) and never by value alone, so that a user colour
// that happens to equal one of them (`style A fill:#666`) still fails. Each entry is a measured fact about Mermaid 12.4.1 `look: classic`:
//   sequence actor box:      <rect class="actor ..." fill="#eaeaea" stroke="#666">   (overridden by the stylesheet in the browser; mapped anyway)
//   sequence lifeline:       <line class="actor-line ..." stroke="#999">
//   sequence note/activation <rect class="note|activation0" fill="#EDF2AE" stroke="#666">
//   sequence arrow markers:  <marker><path stroke="black|#000000"> (the cross and the async arrow heads: PAINTED, so they follow the line colour)
function knownAttributeRole(el, name, value, inMarker) {
  const v = value.toLowerCase();
  const cls = (el.attrs.find(([k]) => k === "class")?.[1] ?? "").split(/\s+/);
  if (el.name === "rect" && cls.includes("actor")) {
    if (name === "fill" && v === "#eaeaea") return "surface";
    if (name === "stroke" && v === "#666") return "edge-strong";
  }
  if (el.name === "line" && cls.includes("actor-line") && name === "stroke" && v === "#999") return "edge-strong";
  if (el.name === "rect" && (cls.includes("note") || cls.some((c) => /^activation\d*$/.test(c)))) {
    if (name === "fill" && v === "#edf2ae") return "tint";
    if (name === "stroke" && v === "#666") return "edge-strong";
  }
  if (inMarker && el.name === "path" && name === "stroke" && (v === "black" || v === "#000000")) return "edge-strong";
  return null;
}

// Rules that Mermaid always emits and that can never paint in an inline `look: classic` SVG with `htmlLabels: false`: they belong to the neo look (no element carries
// data-look="neo"; checked), to HTML labels (no <foreignObject>, so no p/span/div), to tooltips and popups (position:absolute), to KaTeX, to icon/image shapes and to `:root`.
// They are removed (not mapped) because they would also be page-level hazards (`position`, `:root`). Anything not matched here and not allowed by the audit fails the generation.
const DEAD_SELECTOR = [/:root/, /\[data-look="neo"\]/, /\.actorPopupMenu/, /\.mermaidTooltip/, /\.labelBkg/, /\.katex/, /\.icon-shape|\.image-shape|\.label-icon/, /(?:^|[\s>])(?:p|span|div|a|img|i|b)(?![\w-])/, /\.statediagram \.edgeLabel/];
const DROP_FILTER = /^drop-shadow\(\s*1px 2px 2px rgba\(185,\s*185,\s*185,\s*1\)\)$/;
const KEYFRAMES = Object.freeze(["edge-animation-frame", "dash"]);

const NAMED_COLOURS = new Set("aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato turquoise violet wheat white whitesmoke yellow yellowgreen".split(" "));
const PAINT_PROPERTY = /^(?:fill|stroke|color|background|background-color|border(?:-[a-z]+)*|outline(?:-[a-z]+)*|flood-color|stop-color|lighting-color|box-shadow|text-shadow|filter)$/;

/** @returns {string|null} the first colour literal in a value (after the closed map has been applied), or null */
function colourLiteral(value) {
  const s = value.replace(/var\(--[a-z-]+,\s?#[0-9a-f]{6}\)/g, "");
  const hex = /(?:^|[^\w&-])(#[0-9a-f]{3,8})(?![\w-])/i.exec(s);
  if (hex) return hex[1];
  const fn = /\b((?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color|color-mix|light-dark|drop-shadow)\([^)]*\)?)/i.exec(s);
  if (fn) return fn[1];
  for (const w of s.toLowerCase().match(/[a-z]+/g) ?? []) if (NAMED_COLOURS.has(w)) return w;
  return null;
}

/** The exact content of the closed map, for the generation hash and the docs. */
export const INLINE_MAP = Object.freeze({
  sentinels: SENTINELS,
  roles: ROLE_VARIABLES,
  deadSelectors: DEAD_SELECTOR.map(String),
  keyframes: KEYFRAMES,
  knownContexts: knownAttributeRole.toString() + String(DROP_FILTER),
});

// ---------------------------------------------------------------- the transform

function splitCss(css) {
  const items = [];
  let i = 0;
  while (i < css.length) {
    while (i < css.length && /\s/.test(css[i])) i++;
    if (i >= css.length) break;
    const o = css.indexOf("{", i);
    if (o < 0) throw new InlineSvgError("cannot read the generated stylesheet (text outside a rule)");
    let d = 1, j = o + 1;
    while (j < css.length && d > 0) { if (css[j] === "{") d++; else if (css[j] === "}") d--; j++; }
    if (d !== 0) throw new InlineSvgError("cannot read the generated stylesheet (unbalanced braces)");
    items.push({ head: css.slice(i, o).trim(), body: css.slice(o + 1, j - 1) });
    i = j;
  }
  return items;
}
function splitTop(s, sep) {
  const out = [];
  let depth = 0, quote = "", cur = "";
  for (const ch of s) {
    if (quote) { if (ch === quote) quote = ""; cur += ch; continue; }
    if (ch === '"' || ch === "'") { quote = ch; cur += ch; continue; }
    if (ch === "(" || ch === "[") depth++;
    if (ch === ")" || ch === "]") depth--;
    if (ch === sep && depth === 0) { out.push(cur); cur = ""; continue; }
    cur += ch;
  }
  out.push(cur);
  return out;
}

const offender = (problems, where, lit) => problems.push(`colour ${JSON.stringify(lit)} in ${where}`);

/** Applies the closed map to one value of a colour-carrying property; records every literal that is left. */
function mapPaint(prop, value, fallbacks, problems, where) {
  let v = value.replace(/#[0-9a-fA-F]{6}(?![\w-])/g, (hex) => {
    const role = sentinelRole[hex.toLowerCase()];
    return role ? varOf(role, fallbacks) : hex;
  });
  if (PAINT_PROPERTY.test(prop)) {
    const left = colourLiteral(v);
    if (left) offender(problems, `${where} (${prop})`, left);
  }
  return v;
}

function processDeclarations(body, ctx, where, selector = "") {
  const out = [];
  for (const raw of splitTop(body, ";")) {
    const d = raw.trim();
    if (!d) continue;
    const i = d.indexOf(":");
    if (i <= 0) throw new InlineSvgError(`cannot read a declaration in ${where}: ${JSON.stringify(d.slice(0, 40))}`);
    const prop = d.slice(0, i).trim();
    let value = d.slice(i + 1).trim();
    const lower = prop.toLowerCase();
    if (lower === "filter" && DROP_FILTER.test(value.replace(/\s*!important$/i, ""))) continue; // Mermaid's decorative drop shadow
    if (lower === "fill" && value === SENTINELS["edge-strong"] && /\[id\$="-sequencenumber"\]$/.test(selector)) value = varOf("ink", ctx.fallbacks); // autonumber badge: ink, so the paper digit on it passes 4.5:1 in every palette
    else if (lower === "fill" && value === "#e0e0e0" && /\.stateGroup \.alt-composit$/.test(selector)) value = varOf("surface", ctx.fallbacks); // nested composite state (Mermaid ignores altBackground here)
    else if (lower === "animation") {
      value = value.replace(/^(\S+)/, (n) => (KEYFRAMES.includes(n) ? `${ctx.rootId}-${n}` : n));
    } else {
      value = mapPaint(lower, value, ctx.fallbacks, ctx.problems, where);
    }
    out.push(`${prop}:${value};`);
  }
  return out.join("");
}

function processStyleText(css, ctx) {
  const out = [];
  for (const { head, body } of splitCss(css)) {
    if (head.startsWith("@")) {
      const m = /^@keyframes\s+([A-Za-z0-9_-]+)$/.exec(head);
      if (!m) throw new InlineSvgError(`the generated stylesheet has an at-rule that is not accepted: ${JSON.stringify(head.slice(0, 40))}`);
      const name = KEYFRAMES.includes(m[1]) ? `${ctx.rootId}-${m[1]}` : m[1];
      out.push(`@keyframes ${name}{${body}}`);
      continue;
    }
    const sels = splitTop(head, ",").map((s) => s.trim()).filter((s) => !DEAD_SELECTOR.some((re) => re.test(s.replace(/^#[\w-]+/, ""))));
    if (sels.length === 0) continue;
    if (!/[A-Za-z]/.test(body)) continue;
    let rule = processDeclarations(body, ctx, `the stylesheet rule ${sels[0].replace(/^#[\w-]+\s*/, "").slice(0, 40)}`, sels[0]);
    if (rule) out.push(`${sels.join(",")}{${rule}}`);
  }
  return out.join("");
}

const DROP_ELEMENTS = new Set(["title", "desc", "symbol", "filter"]);

/**
 * Turns the raw Mermaid output into the canonical inline SVG: closed colour map, dead rules removed, root normalised (role=img, named by the caption, width
 * from the viewBox so a small diagram is never upscaled), keyframes prefixed. Throws InlineSvgError with every unmapped colour; the result still has to pass auditInlineSvg.
 * @param {string} raw output of the pinned CLI (rendered with `-I rootId`)
 * @param {{rootId:string, captionId:string, fallbacks:Record<string,string>}} opts
 * @returns {{svg:string, width:number, height:number}}
 */
export function prepareInlineSvg(raw, { rootId, captionId, fallbacks }) {
  let root;
  try {
    root = parseInlineSvg(raw.trim());
  } catch (e) {
    throw new InlineSvgError(`the generated SVG cannot be classified by the strict parser: ${e.message}`);
  }
  const ctx = { rootId, fallbacks, problems: [] };
  const attr = (el, n) => el.attrs.find(([k]) => k === n)?.[1];
  if (attr(root, "id") !== rootId) throw new InlineSvgError(`the generated SVG has id ${JSON.stringify(attr(root, "id"))}, expected ${rootId}`);
  const vb = (attr(root, "viewBox") ?? "").trim().split(/\s+/).map(Number);
  if (vb.length !== 4 || vb.some((n) => !Number.isFinite(n)) || vb[2] <= 0 || vb[3] <= 0) throw new InlineSvgError("the generated SVG has no usable viewBox");

  const neo = (el) => el.attrs.some(([k, v]) => k === "data-look" && v === "neo") || el.kids.some((k) => typeof k !== "string" && neo(k));
  if (neo(root)) throw new InlineSvgError('the generated SVG has elements with data-look="neo" (the pinned look is classic)');

  const rewrite = (el, inMarker) => {
    if (DROP_ELEMENTS.has(el.name)) return null;
    const marker = inMarker || el.name === "marker";
    const attrs = [];
    for (const [n, v] of (el === root ? [] : el.attrs)) {
      if (n === "fill" || n === "stroke" || n === "stop-color" || n === "flood-color") {
        const role = knownAttributeRole(el, n, v, marker);
        const mapped = role ? varOf(role, fallbacks) : mapPaint(n, v, fallbacks, ctx.problems, `<${el.name}> attribute`);
        attrs.push([n, mapped]);
      } else if (n === "id" && !(v === rootId || v.startsWith(`${rootId}-`) || v.startsWith(`${rootId}_`))) {
        attrs.push([n, `${rootId}-${v}`]); // Mermaid leaves a few ids unprefixed (sequence: actor0, root-0); nothing references them, and every id must be unique per placement
      } else if (n === "style") {
        attrs.push([n, processDeclarations(v, ctx, `a style attribute on <${el.name}>`)]);
      } else attrs.push([n, v]);
    }
    let kids;
    if (el.name === "style") kids = [processStyleText(el.kids.join(""), ctx)];
    else kids = el.kids.map((k) => (typeof k === "string" ? k : rewrite(k, marker))).filter((k) => k !== null);
    if (el.name === "defs" && kids.length === 0) return null;
    return { ...el, attrs, kids };
  };
  const body = rewrite(root, false);
  if (ctx.problems.length) {
    throw new InlineSvgError(`${ctx.problems.slice(0, 4).join("; ")}${ctx.problems.length > 4 ? ` (and ${ctx.problems.length - 4} more)` : ""}: diagrams take every colour from the palette, so colours in style, classDef, linkStyle or rect directives are not allowed; remove them`);
  }
  const width = Math.ceil(vb[2]);
  const klass = attr(root, "class");
  const top = {
    ...body,
    attrs: [["id", rootId], ...(klass ? [["class", klass]] : []), ["viewBox", attr(root, "viewBox")], ["width", String(width)], ["role", "img"], ["aria-labelledby", captionId]],
  };
  const svg = serializeInlineSvg(top);
  const bad = auditInlineSvg(svg, { rootId, captionId, fallbacks });
  if (bad) throw new InlineSvgError(`generated SVG rejected, not embedded: ${bad}`);
  return { svg, width, height: Math.ceil(vb[3]) };
}

// ---------------------------------------------------------------- identity

/** sha256 (hex) of everything that determines the drawing: source, Mermaid configuration, engine versions, the closed map and the fallbacks. */
export function diagramHash({ source, config, versions, fallbacks }) {
  return createHash("sha256").update(JSON.stringify({ source, config, versions, map: INLINE_MAP, fallbacks })).digest("hex");
}

/** sha256 (hex) of the exact bytes (UTF-8) of one placed SVG, stored on its figure as `data-wlg-svg-digest`. It is checked against the SAME committed figure only, never fresh against committed
 *  (geometry legitimately differs between machines). It detects accidental or careless edits; whoever also rewrites the digest is not stopped by it. */
export function svgDigest(svg) {
  return createHash("sha256").update(svg, "utf8").digest("hex");
}
