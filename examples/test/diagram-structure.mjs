// Stale check for committed documents that contain inline Mermaid diagrams (diagram contract: "compare a hash of source+config+versions and
// the structure of the SVG, not the rendered bytes"). Layout is measured with the machine's fonts, so the geometry numbers of an SVG legitimately differ
// between machines; what must not differ is everything that DETERMINES the drawing.
//
// compareGenerated(fresh, committed) returns a list of problems (empty = not stale):
//   1. everything outside the `<svg>...</svg>` elements is byte-identical;
//   2. the same number of figures, and per figure the same `data-wlg-diagram-hash` (source + Mermaid configuration + engine versions + closed colour map + fallbacks);
//   3. per figure the same structure: the text of every `<text>` in order, and the counts of nodes, clusters and typed elements (edges, messages, notes, participants).
// Endpoints are compared where the SVG carries them: flowchart and class `data-id` (depending on Mermaid's ID naming), and sequence `data-from`/`data-to` on every message.
// Tamper check (added): each committed figure's own `data-wlg-svg-digest` (sha256 of ITS svg bytes) must match, and the SVG must pass the strict audit again. The digest is never compared fresh vs
// committed (geometry differs per machine); it does not stop someone who also rewrites the digest.
// LIMIT: Mermaid 12.4.1 state-diagram edges carry NO endpoint attribute (`data-id="edge0"`, an index, plus `data-points`, which is geometry); the only other source is
// the path coordinates against the node positions, which depends on the layout and the machine fonts. So reversing a state transition is NOT detected here when the
// hash is unchanged and the labels/counts are identical; a source change is caught through the hash. Detecting tampering needs semantic endpoint metadata from Mermaid or the source.
// Geometry (coordinates, viewBox, width, paths) is NOT compared. Same-machine regeneration is still expected to be byte-identical: that is a separate test.
import { auditInlineSvg, parseInlineSvg } from "../../packages/generator/svg-audit-inline.mjs";
import { paletteFallbacks, svgDigest } from "../../packages/generator/svg-inline.mjs";
import { themeRoles } from "../../packages/ui/themes/resolve.mjs";

const DIGEST_ATTR = /\sdata-wlg-svg-digest="[0-9a-f]{64}"/g;
let paletteCache;
const repoFallbacks = () => (paletteCache ??= paletteFallbacks(themeRoles()));

const SVG = /<svg\b[^]*?<\/svg>/g;

/** Splits a document into the text outside its inline SVGs (each replaced by a marker) and the figures. */
export function splitFigures(html) {
  const figures = [];
  const outside = html.replace(/<figure\b[^>]*>[^]*?<\/figure>/g, (fig) => {
    const hash = /\sdata-wlg-diagram-hash="([0-9a-f]{64})"/.exec(fig)?.[1] ?? null;
    // ONLY the figure's own opening tag may carry the digest, exactly once; any other occurrence (a duplicate, an inner element) stays in the outside text and is compared byte for byte
    const open = /^<figure\b[^>]*>/.exec(fig)[0];
    const digests = [...open.matchAll(/\sdata-wlg-svg-digest="([0-9a-f]{64})"/g)];
    const digest = digests.length === 1 ? digests[0][1] : null;
    const digestCount = [...open.matchAll(/\sdata-wlg-svg-digest=/g)].length;
    const captionId = /<figcaption\b[^>]*?\sid="([^"]*)"/.exec(fig)?.[1] ?? null;
    let n = 0;
    const stripped = fig.replace(SVG, (svg) => { figures.push({ hash, digest, digestCount, captionId, svg }); n++; return "<svg-placeholder/>"; });
    // the digest of each SVG's own bytes is the one outside-SVG field that may differ between machines: it is checked below against its own figure, never fresh vs committed
    return n ? (digestCount === 1 && digest ? stripped.replace(open, open.replace(DIGEST_ATTR, "")) : stripped) : fig;
  });
  return { outside, figures };
}

// Mermaid wraps a long label into rows (`<tspan class="text-outer-tspan row">`), each starting a line without a leading space: a row boundary is a word boundary.
const isRow = (el) => el.name === "tspan" && (el.attrs.find(([k]) => k === "class")?.[1] ?? "").split(/\s+/).includes("row");
const textOf = (el) => el.kids.map((k) => (typeof k === "string" ? k : isRow(k) ? ` ${textOf(k)} ` : textOf(k))).join("");

/** @returns {{labels:string[], nodes:number, clusters:number, typed:Record<string,number>}} what the drawing says, not where it is */
export function structureOf(svg) {
  const root = parseInlineSvg(svg);
  const labels = [];
  let nodes = 0, clusters = 0;
  const typed = Object.create(null);
  const edges = [];
  const walk = (el) => {
    const attr = (n) => el.attrs.find(([k]) => k === n)?.[1];
    const classes = (attr("class") ?? "").split(/\s+/);
    if (el.name === "text") { const t = textOf(el).replace(/\s+/g, " ").trim(); if (t) labels.push(t); }
    if (el.name === "g" && classes.includes("node")) nodes++;
    if (el.name === "g" && classes.includes("cluster")) clusters++;
    const et = attr("data-et");
    if (et) typed[et] = (typed[et] ?? 0) + 1;
    if (et === "edge" || et === "message") edges.push([et, attr("data-id") ?? null, attr("data-from") ?? null, attr("data-to") ?? null].join("|"));
    for (const k of el.kids) if (typeof k !== "string") walk(k);
  };
  walk(root);
  return { labels, nodes, clusters, edges, typed: Object.fromEntries(Object.entries(typed).sort()) };
}

export function compareGenerated(fresh, committed, { fallbacks } = {}) {
  const problems = [];
  const a = splitFigures(fresh), b = splitFigures(committed);
  if (a.outside !== b.outside) {
    const i = [...a.outside].findIndex((c, k) => c !== b.outside[k]);
    problems.push(`the document outside its SVGs differs (first difference at offset ${i < 0 ? Math.min(a.outside.length, b.outside.length) : i})`);
  }
  if (a.figures.length !== b.figures.length) {
    problems.push(`${a.figures.length} diagrams generated, ${b.figures.length} committed`);
    return problems;
  }
  // Each COMMITTED figure is checked against its own stored digest (the exact bytes it carries) and re-audited with the generator's strict audit, using the repository fallbacks and the ids of its placement.
  a.figures.forEach((f, i) => { if (f.digestCount > 1) problems.push(`diagram ${i + 1}: the generated figure must carry exactly one data-wlg-svg-digest, found ${f.digestCount}`); });
  const usedIds = new Set();
  b.figures.forEach((c, i) => {
    if (c.digestCount > 1) problems.push(`diagram ${i + 1}: the figure must carry exactly one data-wlg-svg-digest, found ${c.digestCount}`);
    else if (c.digest === null) problems.push(`diagram ${i + 1}: committed figure has no data-wlg-svg-digest`);
    else if (c.digest !== svgDigest(c.svg)) problems.push(`diagram ${i + 1}: the committed SVG bytes do not match its own data-wlg-svg-digest (edited after generation)`);
    const n = /^diagram-(\d+)-caption$/.exec(c.captionId ?? "")?.[1];
    if (!n) { problems.push(`diagram ${i + 1}: figcaption id is not diagram-N-caption, the SVG cannot be re-audited`); return; }
    let bad;
    try { bad = auditInlineSvg(c.svg, { rootId: `wlg-diagram-${n}`, captionId: c.captionId, fallbacks: fallbacks ?? repoFallbacks(), usedIds }); } catch (e) { bad = e.message; }
    if (bad) problems.push(`diagram ${i + 1}: the committed SVG fails the inline audit: ${bad}`);
  });
  a.figures.forEach((f, i) => {
    const c = b.figures[i];
    if (f.hash !== c.hash) problems.push(`diagram ${i + 1}: data-wlg-diagram-hash differs (source, configuration, engine versions or colour map changed)`);
    let sf, sc;
    try { sf = structureOf(f.svg); sc = structureOf(c.svg); } catch (e) { problems.push(`diagram ${i + 1}: cannot read the SVG structure (${e.message})`); return; }
    if (JSON.stringify(sf.labels) !== JSON.stringify(sc.labels)) problems.push(`diagram ${i + 1}: the text labels differ (fresh ${JSON.stringify(sf.labels)} vs committed ${JSON.stringify(sc.labels)})`);
    if (JSON.stringify(sf.edges) !== JSON.stringify(sc.edges)) problems.push(`diagram ${i + 1}: edge identities differ`);
    if (sf.nodes !== sc.nodes || sf.clusters !== sc.clusters || JSON.stringify(sf.typed) !== JSON.stringify(sc.typed)) {
      problems.push(`diagram ${i + 1}: node/edge counts differ (fresh ${JSON.stringify({ nodes: sf.nodes, clusters: sf.clusters, typed: sf.typed })} vs committed ${JSON.stringify({ nodes: sc.nodes, clusters: sc.clusters, typed: sc.typed })})`);
    }
  });
  return problems;
}
