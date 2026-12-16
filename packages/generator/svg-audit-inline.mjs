// Strict audit and canonical serializer for an SVG that is embedded INLINE in the page DOM.
//
// WHY THIS AUDIT IS STRICT: an earlier `<img>` audit (removed; it protected a document that a browser isolates as an image: no script, no loads, own DOM) was a different problem.
// An inline SVG is parsed by the page's HTML parser as foreign content, it shares the document's CSS and ids, and a mistake in this file is a script injection or a page
// restyle. So this module is deliberately NOT a "reject the bad things" scanner: it accepts only what its own strict grammar can fully classify, and rejects everything else.
//
//   1. parse(): a hand-written tokenizer for a tiny XML subset (one root <svg>, double-quoted attributes, the five predefined entities, no comments, no
//      CDATA, no doctype, no processing instructions, no namespace prefixes on elements). Anything it cannot classify is rejected, with its offset.
//   2. validate(): element and attribute ALLOW-lists (names are matched case-sensitively, so `<ScRiPt>` is just an unknown element), per-attribute value
//      grammars, a CSS parser of its own (selectors scoped to the unique root id, a property allow-list with per-property value grammars, `@keyframes` only with
//      names prefixed by the root id), ids unique and prefixed per placement, `url(#id)` only to ids inside this SVG, colours only as `var(--<role>, <fallback>)` from the
//      closed role set (or `none`/`transparent`/`currentColor`), no custom property is ever declared.
//   3. serialize(): the canonical text of the parsed tree. A document is accepted only if serialize(parse(text)) === text (a FIXED POINT), so the string that is embedded
//      is exactly the string that was classified: there is no second reading of it (the mXSS class of bugs lives in that gap).
//
// The HTML parser differs from XML in ways this grammar closes: HTML "breakout" elements (p, div, b, img, table ...) are not in the element list, `<style>` content in
// foreign content is parsed as markup (so `<` inside it is rejected), self-closing is honoured only through `/>` which the serializer emits for empty elements.
// Nothing here reads a file or the network.

export const DIAGRAM_ROLES = Object.freeze(["paper", "surface", "ink", "edge-strong", "tint", "code"]);

export const LIMITS = Object.freeze({ bytes: 2 * 1024 * 1024, depth: 64, nodes: 100000, attributes: 40, ids: 20000, styleBytes: 200 * 1024 });

class Reject extends Error {}
const bad = (msg, at) => { throw new Reject(at === undefined ? msg : `${msg} (near offset ${at})`); };

// ---------------------------------------------------------------- allow-lists
const ELEMENTS = new Set(["svg", "g", "defs", "marker", "path", "polygon", "polyline", "circle", "ellipse", "rect", "line", "text", "tspan", "style"]);
const TEXT_ELEMENTS = new Set(["text", "tspan", "style"]);
const NOT_ALLOWED_HINT = new Set(["script", "foreignObject", "use", "a", "image", "iframe", "object", "embed", "link", "meta", "base", "math", "animate", "set", "animateMotion", "animateTransform", "title", "desc", "symbol", "filter", "feDropShadow", "linearGradient", "radialGradient", "pattern", "mask", "clipPath", "switch", "html", "body", "head", "div", "span", "p", "img"]);

const LEN = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?(?:px|em|rem|pt|%)?$/i;
const NUM = /^-?(?:\d+(?:\.\d*)?|\.\d+)(?:e[-+]?\d+)?$/i;
const LIST = (re) => (v) => v.trim().split(/\s*,\s*|\s+/).every((p) => re.test(p));
const KW = (...w) => (v) => w.includes(v.toLowerCase());
const ID_CHARS = /^[A-Za-z0-9_\-:.]+$/;
const SAFE_TEXT = /^[^<>&"'\\`\u0000-\u001f\u007f-\u009f]*$/; // data-*, name: printable, no markup characters
const FONT_NAME = String.raw`(?:"[A-Za-z0-9 _-]+"|'[A-Za-z0-9 _-]+'|[A-Za-z][A-Za-z0-9_-]*)`;
const FONT_FAMILY = new RegExp(`^${FONT_NAME}(?:\\s*,\\s*${FONT_NAME})*$`);
const KEYWORDS_WIDE = new RegExp("^[a-z-]{1,30}$");

/** Paint values: only the closed role variables with the default palette's fallback, or a keyword that carries no colour. */
function paint(ctx) {
  return (v) => {
    const low = v.toLowerCase();
    if (["none", "transparent", "currentcolor", "inherit"].includes(low)) return true;
    const m = /^var\(--([a-z-]+),\s?(#[0-9a-f]{6})\)$/.exec(v);
    if (m) return DIAGRAM_ROLES.includes(m[1]) && ctx.fallbacks[m[1]] === m[2];
    const u = /^url\(#([A-Za-z0-9_\-:.]+)\)$/.exec(v);
    if (u) { ctx.refs.push(u[1]); return true; }
    return false;
  };
}
function urlOrNone(ctx) {
  return (v) => {
    if (v.toLowerCase() === "none") return true;
    const u = /^url\(#([A-Za-z0-9_\-:.]+)\)$/.exec(v);
    if (!u) return false;
    ctx.refs.push(u[1]);
    return true;
  };
}

function attributeRules(ctx) {
  const P = paint(ctx);
  const len = (v) => LEN.test(v.trim());
  const lens = LIST(LEN);
  return {
    // geometry
    x: lens, y: lens, x1: len, y1: len, x2: len, y2: len, cx: len, cy: len, r: len, rx: len, ry: len, dx: lens, dy: lens, width: len, height: len,
    refX: len, refY: len, markerWidth: len, markerHeight: len, "stroke-width": len, "stroke-dashoffset": len, "font-size": len,
    d: (v) => v.length <= 200000 && /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s+-]*$/.test(v),
    points: (v) => v.length <= 200000 && LIST(NUM)(v),
    transform: (v) => /^(?:\s*(?:translate|scale|rotate|matrix)\(\s*-?[0-9.eE+-]+(?:\s*,?\s*-?[0-9.eE+-]+)*\s*\))*\s*$/.test(v),
    viewBox: (v) => /^-?[\d.eE+-]+(?:\s+-?[\d.eE+-]+){3}$/.test(v),
    markerUnits: KW("userspaceonuse", "strokewidth"), orient: (v) => /^(?:auto|auto-start-reverse|-?[\d.]+(?:deg)?)$/.test(v),
    // paint
    fill: P, stroke: P, "marker-start": urlOrNone(ctx), "marker-end": urlOrNone(ctx), "marker-mid": urlOrNone(ctx),
    "fill-rule": KW("evenodd", "nonzero"), "clip-rule": KW("evenodd", "nonzero"),
    opacity: (v) => NUM.test(v), "fill-opacity": (v) => NUM.test(v), "stroke-opacity": (v) => NUM.test(v),
    "stroke-dasharray": (v) => v === "none" || LIST(LEN)(v), "stroke-linecap": KW("butt", "round", "square"), "stroke-linejoin": KW("miter", "round", "bevel"),
    // text
    "text-anchor": KW("start", "middle", "end"), "dominant-baseline": (v) => KEYWORDS_WIDE.test(v), "alignment-baseline": (v) => KEYWORDS_WIDE.test(v),
    "font-family": (v) => FONT_FAMILY.test(v), "font-weight": (v) => /^(?:normal|bold|bolder|lighter|[1-9]00)?$/.test(v), "font-style": KW("normal", "italic", "oblique"),
    // identity
    class: (v) => /^[A-Za-z0-9_\- :.]*$/.test(v), name: (v) => SAFE_TEXT.test(v),
    style: null, // handled as a declaration list
  };
}

// CSS properties allowed in the `<style>` and in `style=""` attributes, with their value grammar.
function propertyRules(ctx) {
  const P = paint(ctx);
  const len = (v) => LEN.test(v.trim());
  return {
    fill: P, stroke: P, color: P, "background-color": P, background: P,
    "stroke-width": len, "stroke-dasharray": (v) => v === "none" || LIST(LEN)(v), "stroke-dashoffset": len, "stroke-linecap": KW("butt", "round", "square"), "stroke-linejoin": KW("miter", "round", "bevel"),
    "fill-opacity": (v) => NUM.test(v), "stroke-opacity": (v) => NUM.test(v), opacity: (v) => NUM.test(v),
    "font-family": (v) => FONT_FAMILY.test(v), "font-size": len, "font-weight": (v) => /^(?:normal|bold|bolder|lighter|[1-9]00)$/.test(v), "font-style": KW("normal", "italic", "oblique"),
    "text-anchor": KW("start", "middle", "end"), "text-align": KW("left", "right", "center", "start", "end"), "white-space": KW("nowrap", "normal", "pre", "pre-wrap"),
    "line-height": (v) => v === "initial" || LEN.test(v),
    "dominant-baseline": (v) => KEYWORDS_WIDE.test(v), "alignment-baseline": (v) => KEYWORDS_WIDE.test(v),
    rx: len, ry: len, display: KW("none", "block", "inline", "inline-block"), cursor: KW("pointer", "default"),
    "border-bottom": (v) => /^\d+(?:\.\d+)?px$/.test(v), filter: urlOrNone(ctx),
    animation: (v) => {
      const m = /^(\S+) (\d+(?:\.\d+)?)s linear infinite$/.exec(v);
      if (!m) return false;
      ctx.animations.push(m[1]);
      return true;
    },
  };
}

// ---------------------------------------------------------------- parsing
const NAME = /[A-Za-z][A-Za-z0-9]*/y;
const ATTR = /[A-Za-z_:][A-Za-z0-9_:.-]*/y;
const BAD_CHARS = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\ufffe\uffff\u2028\u2029\ufeff]|[\ud800-\udbff](?![\udc00-\udfff])|(?<![\ud800-\udbff])[\udc00-\udfff]/;
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"' };

function decode(s, allowQuot, at) {
  return s.replace(/&([^;\s&<]{0,10});?/g, (all, name) => {
    if (!all.endsWith(";")) bad(`entity without a terminating ';' (${all})`, at);
    if (name === "quot" && !allowQuot) bad("&quot; is only allowed in attribute values", at);
    if (!(name in ENT)) bad(`entity &${name}; is not one of the predefined &amp; &lt; &gt;${allowQuot ? " &quot;" : ""}`, at);
    return ENT[name];
  });
}
const escapeText = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const escapeAttr = (s) => escapeText(s).replace(/"/g, "&quot;");

/** Strict parse. @returns {{name, attrs:[string,string][], kids:(object|string)[], at:number}} the root element */
export function parseInlineSvg(input) {
  if (typeof input !== "string" || input.length === 0) bad("empty output");
  if (input.length > LIMITS.bytes) bad(`output larger than ${LIMITS.bytes} characters`);
  const badChar = BAD_CHARS.exec(input);
  if (badChar) bad(`forbidden character U+${badChar[0].codePointAt(0).toString(16).toUpperCase().padStart(4, "0")}`, badChar.index);
  let pos = 0;
  let nodes = 0;
  const ws = () => { while (pos < input.length && /[ \t\r\n]/.test(input[pos])) pos++; };
  const element = (depth) => {
    if (depth > LIMITS.depth) bad(`nesting deeper than ${LIMITS.depth}`, pos);
    if (++nodes > LIMITS.nodes) bad(`more than ${LIMITS.nodes} nodes`, pos);
    const at = pos;
    if (input[pos] !== "<") bad("expected an element", pos);
    pos++;
    NAME.lastIndex = pos;
    const m = NAME.exec(input);
    if (!m) bad(input[pos] === "!" || input[pos] === "?" ? "comment, CDATA, doctype and processing instructions are not allowed" : "malformed tag", at);
    const name = m[0];
    pos = NAME.lastIndex;
    if (/[:.-]/.test(input[pos] ?? "")) bad("namespace prefix or unusual tag name", at);
    const attrs = [];
    const seen = new Set();
    for (;;) {
      const before = pos;
      ws();
      if (input.startsWith("/>", pos)) { pos += 2; return { name, attrs, kids: [], at, selfClosed: true }; }
      if (input[pos] === ">") { pos++; break; }
      if (pos === before) bad("malformed tag: expected a space, '>' or '/>'", pos);
      ATTR.lastIndex = pos;
      const a = ATTR.exec(input);
      if (!a) bad("malformed attribute name", pos);
      pos = ATTR.lastIndex;
      if (input[pos] !== "=" || input[pos + 1] !== '"') bad(`attribute ${a[0]} must be written name="value" with double quotes`, pos);
      const end = input.indexOf('"', pos + 2);
      if (end < 0) bad("unterminated attribute value", pos);
      const raw = input.slice(pos + 2, end);
      if (/[<>]/.test(raw)) bad(`'<' or '>' inside the value of ${a[0]}`, pos);
      if (seen.has(a[0])) bad(`duplicate attribute ${a[0]}`, pos);
      seen.add(a[0]);
      if (attrs.length >= LIMITS.attributes) bad(`more than ${LIMITS.attributes} attributes on <${name}>`, pos);
      attrs.push([a[0], decode(raw, true, pos)]);
      pos = end + 1;
    }
    const kids = [];
    for (;;) {
      if (pos >= input.length) bad(`unclosed element <${name}>`, at);
      if (input.startsWith("</", pos)) {
        NAME.lastIndex = pos + 2;
        const c = NAME.exec(input);
        if (!c || c[0] !== name) bad(`mismatched closing tag for <${name}>`, pos);
        pos = NAME.lastIndex;
        ws();
        if (input[pos] !== ">") bad("malformed closing tag", pos);
        pos++;
        return { name, attrs, kids, at };
      }
      if (input[pos] === "<") { kids.push(element(depth + 1)); continue; }
      const lt = input.indexOf("<", pos);
      if (lt < 0) bad(`unclosed element <${name}>`, at);
      const raw = input.slice(pos, lt);
      if (raw.includes(">")) bad("raw '>' in text", pos);
      kids.push(decode(raw, false, pos));
      if (++nodes > LIMITS.nodes) bad(`more than ${LIMITS.nodes} nodes`, pos);
      pos = lt;
    }
  };
  ws();
  if (!input.startsWith("<svg", pos)) bad("output is not a single <svg> element (a prolog, doctype, comment or other root is not accepted)", pos);
  const root = element(0);
  ws();
  if (pos !== input.length) bad("content after the root element", pos);
  return root;
}

/** Canonical text of a parsed tree: what the audit classified is exactly what gets embedded. */
export function serializeInlineSvg(node) {
  if (typeof node === "string") return escapeText(node);
  const attrs = node.attrs.map(([n, v]) => ` ${n}="${escapeAttr(v)}"`).join("");
  if (node.kids.length === 0) return `<${node.name}${attrs}/>`;
  return `<${node.name}${attrs}>${node.kids.map(serializeInlineSvg).join("")}</${node.name}>`;
}

// ---------------------------------------------------------------- CSS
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

function checkDeclarations(text, ctx, where) {
  for (const raw of splitTop(text, ";")) {
    const d = raw.trim();
    if (d === "") continue;
    const i = d.indexOf(":");
    if (i <= 0) bad(`${where}: malformed declaration ${JSON.stringify(d.slice(0, 40))}`);
    const prop = d.slice(0, i).trim().toLowerCase();
    let value = d.slice(i + 1).trim();
    if (prop.startsWith("--")) bad(`${where}: custom property ${prop} is declared; a diagram may only READ the closed role set`);
    const rule = Object.hasOwn(ctx.props, prop) ? ctx.props[prop] : null;
    if (!rule) bad(`${where}: property ${JSON.stringify(prop)} is not allowed`);
    value = value.replace(/\s*!important$/i, "").trim();
    if (!value || !rule(value)) bad(`${where}: value of ${prop} is not allowed: ${JSON.stringify(value.slice(0, 60))}`);
  }
}

function checkSelector(sel, rootId, where) {
  const s = sel.trim();
  if (!s.startsWith(`#${rootId}`) || /^[A-Za-z0-9_-]/.test(s.slice(rootId.length + 1))) bad(`${where}: selector ${JSON.stringify(s.slice(0, 60))} does not start with #${rootId}`);
  if (!/^[A-Za-z0-9_\-\s.#>[\]="$^|]*$/.test(s)) bad(`${where}: selector ${JSON.stringify(s.slice(0, 60))} uses a character that is not allowed (no pseudo-classes, sibling combinators, '*' or escapes)`);
  if (/(^|[\s>])(?:html|body|head)(?![A-Za-z0-9_-])/i.test(s)) bad(`${where}: selector reaches html/body/head`);
}

function checkCss(css, ctx) {
  if (css.length > LIMITS.styleBytes) bad(`<style> larger than ${LIMITS.styleBytes} characters`);
  if (/[\\<&]|\/\*|@import|@font-face|@media|@supports|@namespace|@charset|expression\s*\(|javascript:|behavior\s*:|-moz-binding|image-set|src\s*:/i.test(css)) {
    bad("<style> contains a backslash escape, markup, a comment, an at-rule other than @keyframes, or active content");
  }
  let i = 0;
  const n = css.length;
  const skip = () => { while (i < n && /\s/.test(css[i])) i++; };
  while (true) {
    skip();
    if (i >= n) break;
    if (css[i] === "@") {
      const m = /^@keyframes\s+([A-Za-z0-9_-]+)\s*\{/.exec(css.slice(i, i + 200));
      if (!m) bad("<style>: only @keyframes is allowed as an at-rule");
      if (!(m[1] === ctx.rootId || m[1].startsWith(`${ctx.rootId}-`))) bad(`<style>: @keyframes name ${JSON.stringify(m[1])} is not prefixed by ${ctx.rootId}`);
      ctx.keyframes.add(m[1]);
      i += m[0].length;
      for (;;) {
        skip();
        if (css[i] === "}") { i++; break; }
        const o = css.indexOf("{", i);
        const c = css.indexOf("}", o);
        if (o < 0 || c < 0) bad("<style>: unterminated @keyframes");
        const frame = css.slice(i, o).trim();
        if (!/^(?:from|to|\d+(?:\.\d+)?%)(?:\s*,\s*(?:from|to|\d+(?:\.\d+)?%))*$/.test(frame)) bad("<style>: unexpected @keyframes selector");
        checkDeclarations(css.slice(o + 1, c), ctx, `@keyframes ${m[1]}`);
        i = c + 1;
      }
      continue;
    }
    const o = css.indexOf("{", i);
    if (o < 0) bad("<style>: text outside a rule");
    const c = css.indexOf("}", o);
    if (c < 0) bad("<style>: unterminated rule");
    if (css.slice(o + 1, c).includes("{")) bad("<style>: nested rule");
    const sels = splitTop(css.slice(i, o), ",");
    for (const sel of sels) checkSelector(sel, ctx.rootId, "<style>");
    checkDeclarations(css.slice(o + 1, c), ctx, `<style> ${css.slice(i, o).trim().slice(0, 40)}`);
    i = c + 1;
  }
}

// ---------------------------------------------------------------- validation
/**
 * Audits the text of one inline SVG. @param {string} svg
 * @param {{rootId:string, captionId:string, fallbacks:Record<string,string>, usedIds?:Set<string>}} opts
 *   rootId: the unique id of this placement (`wlg-diagram-N`); captionId: the id of the caption that names the SVG (aria-labelledby);
 *   fallbacks: role -> `#rrggbb` the var() fallbacks must equal; usedIds: ids of other diagrams already on the page (updated on success).
 * @returns {string|null} a reason, or null when the SVG is acceptable (and canonical)
 */
export function auditInlineSvg(svg, opts) {
  try {
    check(svg, opts);
    return null;
  } catch (e) {
    if (e instanceof Reject) return e.message;
    throw e;
  }
}

function check(svg, { rootId, captionId, fallbacks, usedIds }) {
  if (!/^wlg-diagram-\d{1,6}$/.test(rootId)) throw new Error(`invalid root id ${rootId}`);
  const root = parseInlineSvg(svg);
  if (serializeInlineSvg(root) !== svg) bad("the SVG is not in canonical form (the audit only accepts text that equals its own re-serialization)");
  const ctx = { rootId, fallbacks, refs: [], animations: [], keyframes: new Set() };
  ctx.props = propertyRules(ctx);
  const attrRules = attributeRules(ctx);
  const ids = new Set([rootId]); // the root's own id counts: no other element may reuse it, and another diagram on the page may not
  if (usedIds?.has(rootId)) bad(`duplicate id ${rootId}`);
  let styles = 0;
  const walk = (el, parent, depth) => {
    if (!ELEMENTS.has(el.name)) {
      bad(NOT_ALLOWED_HINT.has(el.name) ? `forbidden element <${el.name}>` : `unknown element <${el.name}> (names are matched case-sensitively against an allow-list)`, el.at);
    }
    if (el.name === "svg" && depth !== 0) bad("nested <svg>", el.at);
    if (el.name === "style") {
      if (++styles > 1 || depth !== 1) bad("only one <style>, as a direct child of the root, is allowed", el.at);
    }
    if (el.name === "svg" && depth === 0) {
      const want = ["id", "class", "viewBox", "width", "role", "aria-labelledby"];
      for (const [n] of el.attrs) if (!want.includes(n)) bad(`root attribute ${n} is not allowed`, el.at);
      const get = (n) => el.attrs.find(([k]) => k === n)?.[1];
      if (get("id") !== rootId) bad(`root id must be ${rootId}`, el.at);
      if (get("role") !== "img") bad('root must have role="img"', el.at);
      if (get("aria-labelledby") !== captionId) bad(`root aria-labelledby must be ${captionId}`, el.at);
      if (!get("viewBox") || !get("width")) bad("root needs viewBox and width", el.at);
    }
    for (const [n, v] of el.attrs) {
      if (el.name === "svg" && depth === 0) {
        if (n === "id" || n === "role" || n === "aria-labelledby") continue;
        if (n === "class") { if (!/^[A-Za-z0-9_\- ]*$/.test(v)) bad("root class has unexpected characters", el.at); continue; }
        if (n === "viewBox") { if (!attrRules.viewBox(v)) bad("root viewBox is not four numbers", el.at); continue; }
        if (n === "width") { if (!NUM.test(v)) bad("root width is not a plain number", el.at); continue; }
      }
      if (n === "id") {
        if (!(v === rootId || v.startsWith(`${rootId}-`) || v.startsWith(`${rootId}_`))) bad(`id ${JSON.stringify(v.slice(0, 60))} is not prefixed by ${rootId} (ids must be unique per placement)`, el.at);
        if (!ID_CHARS.test(v)) bad(`id ${JSON.stringify(v.slice(0, 60))} has characters outside [A-Za-z0-9_.:-]`, el.at);
        if (ids.has(v) || usedIds?.has(v)) bad(`duplicate id ${v}`, el.at);
        ids.add(v);
        if (ids.size > LIMITS.ids) bad("too many ids");
        continue;
      }
      if (n === "style") { checkDeclarations(v, ctx, `style attribute on <${el.name}>`); continue; }
      if (n.startsWith("data-")) {
        if (!/^data-[a-z][a-z-]*$/.test(n)) bad(`attribute ${n} is not allowed`, el.at);
        if (!SAFE_TEXT.test(v) || v.length > 100000) bad(`${n} has characters that are not allowed`, el.at);
        continue;
      }
      const rule = Object.hasOwn(attrRules, n) ? attrRules[n] : null;
      if (!rule) bad(`attribute ${JSON.stringify(n)} on <${el.name}> is not allowed`, el.at);
      if (!rule(v)) bad(`value of ${n} on <${el.name}> is not allowed: ${JSON.stringify(v.slice(0, 60))}`, el.at);
    }
    for (const k of el.kids) {
      if (typeof k === "string") {
        if (!TEXT_ELEMENTS.has(el.name) && k.trim() !== "") bad(`text inside <${el.name}>`, el.at);
        continue;
      }
      walk(k, el, depth + 1);
    }
    if (el.name === "style") {
      if (el.kids.length !== 1 || typeof el.kids[0] !== "string") bad("<style> must hold exactly one text", el.at);
      checkCss(el.kids[0], ctx);
    }
  };
  walk(root, null, 0);
  for (const r of ctx.refs) if (!ids.has(r)) bad(`url(#${r}) points outside this SVG`);
  for (const a of ctx.animations) if (!ctx.keyframes.has(a)) bad(`animation ${JSON.stringify(a)} has no @keyframes of this SVG`);
  if (usedIds) for (const id of ids) usedIds.add(id);
}
