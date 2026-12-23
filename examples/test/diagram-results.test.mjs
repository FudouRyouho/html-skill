// Comparator and integrity checks for diagram results; no product CLI coverage.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { locateTools, renderMermaid } from '../../packages/generator/mermaid.mjs';
import { paletteFallbacks, prepareInlineSvg, svgDigest } from '../../packages/generator/svg-inline.mjs';
import { themeRoles } from '../../packages/ui/themes/resolve.mjs';
import { compareGenerated, splitFigures } from './diagram-structure.mjs';

test('stale check detects edge identity changes without geometry comparison', () => {
  const html = readFileSync('examples/diagram/document.html', 'utf8');
  const { svg } = splitFigures(html).figures[0];
  const changed = svg.replace(/data-id="L_/, 'data-id="L_X');
  assert.notEqual(changed, svg);
  assert.notDeepEqual(compareGenerated(html.replace(svg, changed), html), []);
});

// ---- real Mermaid 12.4.1 output (needs WLG_MERMAID_DIR / WLG_MERMAID_BROWSER; skipped otherwise)
const hasEngine = (() => {
  try {
    const v = (p) => JSON.parse(readFileSync(join(process.env.WLG_MERMAID_DIR, 'node_modules', p, 'package.json'), 'utf8')).version;
    return v('@mermaid-js/mermaid-cli') === '12.2.0' && v('mermaid') === '12.4.1' && existsSync(process.env.WLG_MERMAID_BROWSER);
  } catch { return false; }
})();
const needEngine = hasEngine ? {} : { skip: 'WLG_MERMAID_DIR/WLG_MERMAID_BROWSER do not point to the pinned Mermaid engine and a browser' };
const FB = paletteFallbacks(themeRoles());
const HASH = 'a'.repeat(64);
const real = async (src) => {
  const tools = await locateTools();
  const raw = await renderMermaid(tools, src, process.env, { svgId: 'wlg-diagram-1' });
  return prepareInlineSvg(raw, { rootId: 'wlg-diagram-1', captionId: 'diagram-1-caption', fallbacks: FB }).svg;
};
const doc = (svg) => `<p>x</p><figure class="wlg-figure" data-wlg-diagram-hash="${HASH}" data-wlg-svg-digest="${svgDigest(svg)}"><div class="wlg-figure__art">${svg}</div><figcaption id="diagram-1-caption">t</figcaption></figure>`;

test('stale check: a sequence message whose direction is reversed is detected with the same hash (real output: data-id i0, data-from, data-to)', needEngine, async () => {
  const svg = await real('sequenceDiagram\n  A->>B: hi\n');
  assert.match(svg, /data-et="message" data-id="i0" data-from="A" data-to="B"/);
  const swapped = svg.replace('data-from="A" data-to="B"', 'data-from="B" data-to="A"');
  assert.notEqual(swapped, svg);
  assert.deepEqual(compareGenerated(doc(svg), doc(svg)), []);
  const problems = compareGenerated(doc(svg), doc(swapped));
  assert.ok(problems.some((p) => /edge identities differ/.test(p)), problems.join('; '));
  // and the genuine reversed source (B->>A) differs too
  const other = await real('sequenceDiagram\n  B->>A: hi\n');
  assert.notDeepEqual(compareGenerated(doc(svg), doc(other)), []);
});

test('stale check LIMIT: Mermaid state edges carry no endpoint attribute, so a transition reversal is not detectable from the SVG without geometry', needEngine, async () => {
  const svg = await real('stateDiagram-v2\n  state A\n  state B\n  A --> B\n');
  const edge = /<path [^>]*data-et="edge"[^>]*>/.exec(svg)[0];
  assert.match(edge, /data-id="edge0"/);
  assert.doesNotMatch(edge, /data-(from|to|source|target|start|end)=/, 'if Mermaid adds endpoint metadata, compare it in examples/test/diagram-structure.mjs and remove this limit');
  assert.doesNotMatch(svg, /data-from=|data-to=/);
});

test('stale check keeps working on geometry only changes (real flowchart output)', needEngine, async () => {
  const svg = await real('flowchart TD\n  A --> B\n');
  const moved = svg.replace(/viewBox="0 0 (\d+)/, (m, w) => `viewBox="0 0 ${Number(w) + 7}`);
  assert.notEqual(moved, svg);
  assert.deepEqual(compareGenerated(doc(svg), doc(moved)), []);
});

// ---- per-figure digest of the committed SVG bytes (tamper check) and the re-audit
const COMMITTED = readFileSync('examples/design-architecture/document.html', 'utf8');
const redigest = (html) => html.replace(/(<figure class="wlg-figure" data-wlg-diagram-hash="[0-9a-f]{64}" data-wlg-svg-digest=")[0-9a-f]{64}("[^>]*>[^]*?)(<svg\b[^]*?<\/svg>)/g, (m, a, b, svg) => a + svgDigest(svg) + b + svg);
const first = splitFigures(COMMITTED).figures[0].svg;
const NL = '\n';

test('digest: committed examples carry a correct per-figure digest and compare clean against themselves', () => {
  for (const n of ['design-architecture', 'diagram']) {
    const html = readFileSync(`examples/${n}/document.html`, 'utf8');
    const { figures } = splitFigures(html);
    assert.ok(figures.length > 0 && figures.every((x) => x.digest === svgDigest(x.svg)), n);
    assert.deepEqual(compareGenerated(html, html), [], n);
  }
});

test('digest: a geometry or path tamper under the unchanged digest is reported, from either side', () => {
  const tampered = COMMITTED.replace(first, first.replace(/ d="M[^"]*"/, ' d="M0,0L1,1"'));
  assert.notEqual(tampered, COMMITTED);
  assert.match(compareGenerated(COMMITTED, tampered).join(NL), /do not match its own data-wlg-svg-digest/);
  assert.match(compareGenerated(tampered, tampered).join(NL), /do not match its own data-wlg-svg-digest/);
});

test('digest: a state-diagram edge edit (real output) under the unchanged digest is reported', needEngine, async () => {
  const svg = await real('stateDiagram-v2\n  state A\n  state B\n  A --> B\n');
  const good = doc(svg);
  assert.deepEqual(compareGenerated(good, good), []);
  const moved = svg.replace(/(<path d=")M[\d.]+,[\d.]+(?=[^"]*"[^>]*data-et="edge")/, '$1M1,1');
  assert.notEqual(moved, svg);
  const bad = good.replace(svg, moved); // digest still the old one
  assert.match(compareGenerated(good, bad).join(NL), /do not match its own data-wlg-svg-digest/);
});

test('digest: valid figures with different geometry and their own correctly recomputed digests are NOT stale (the digests are never compared across sides)', () => {
  const moved = redigest(COMMITTED.replace(first, first.replace(/viewBox="0 0 ([\d.]+)/, (m, w) => `viewBox="0 0 ${Number(w) + 9}`).replace(/ d="M([\d.]+),/, ' d="M$1.5,')));
  assert.notEqual(moved, COMMITTED);
  assert.notEqual(splitFigures(moved).figures[0].digest, splitFigures(COMMITTED).figures[0].digest);
  assert.deepEqual(compareGenerated(moved, COMMITTED), []);
  assert.deepEqual(compareGenerated(COMMITTED, moved), []);
});

test('digest: a forbidden SVG with a correctly recomputed digest is rejected by the re-audit; a missing digest is reported', () => {
  const forbidden = redigest(COMMITTED.replace(first, first.replace('</svg>', '<script>alert(1)</script></svg>')));
  const p = compareGenerated(forbidden, forbidden).join(NL);
  assert.match(p, /fails the inline audit/);
  assert.doesNotMatch(p, /do not match its own/);
  const colour = redigest(COMMITTED.replace(first, first.replace(/var\(--ink, #[0-9a-f]{6}\)/, '#ff0000')));
  assert.notEqual(colour, COMMITTED);
  assert.match(compareGenerated(colour, colour).join(NL), /fails the inline audit/);
  const none = COMMITTED.replace(/ data-wlg-svg-digest="[0-9a-f]{64}"/, '');
  assert.match(compareGenerated(none, none).join(NL), /has no data-wlg-svg-digest/);
});

test('digest: the digest attribute is the only outside-SVG field excluded; other outside bytes stay exact', () => {
  assert.match(compareGenerated(COMMITTED.replace('<h1', '<h1 data-x="1"'), COMMITTED).join(NL), /outside its SVGs/);
  assert.match(compareGenerated(COMMITTED.replace('class="wlg-figure"', 'class="wlg-figure x"'), COMMITTED).join(NL), /outside its SVGs/);
});

test('digest: an extra data-wlg-svg-digest on an inner element, or a duplicate on the figure opening tag, is an outside-byte change and is reported', () => {
  const one = /<figure class="wlg-figure" data-wlg-diagram-hash="[0-9a-f]{64}" data-wlg-svg-digest="([0-9a-f]{64})">/.exec(COMMITTED);
  assert.ok(one);
  // (1) the attribute smuggled onto an inner <p> of the figure
  const label = /<p class="wlg-label" id="diagram-\d+-text-label"/.exec(COMMITTED);
  assert.ok(label);
  const inner = COMMITTED.replace(label[0], `<p data-wlg-svg-digest="${'0'.repeat(64)}" ${label[0].slice(3)}`);
  assert.notEqual(inner, COMMITTED);
  assert.match(compareGenerated(inner, COMMITTED).join(NL), /outside its SVGs/);
  assert.match(compareGenerated(COMMITTED, inner).join(NL), /outside its SVGs/);
  // (2) a duplicate on the figure itself (the same digest repeated, so the digest check alone would still pass)
  const dup = COMMITTED.replace(one[0], one[0].replace('>', ` data-wlg-svg-digest="${one[1]}">`));
  assert.notEqual(dup, COMMITTED);
  assert.match(compareGenerated(dup, COMMITTED).join(NL), /exactly one data-wlg-svg-digest|outside its SVGs/);
  assert.match(compareGenerated(dup, dup).join(NL), /exactly one data-wlg-svg-digest/);
  assert.match(compareGenerated(COMMITTED, dup).join(NL), /exactly one data-wlg-svg-digest/);
  // the legitimate single attribute still differs freely between sides, and different-geometry figures with their own digests stay clean
  const other = COMMITTED.replace(one[0], one[0].replace(one[1], '1'.repeat(64)));
  assert.deepEqual(compareGenerated(other, COMMITTED).filter((p) => /outside/.test(p)), []);
});
