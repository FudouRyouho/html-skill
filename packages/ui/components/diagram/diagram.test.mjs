// Tests of the Diagram module itself: nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/diagram/diagram.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, alternativeItems } from './diagram.mts';
import { DiagramSchema } from './diagram.contract.mts';
import { fixtures as typedFixtures } from './diagram.fixtures.mts';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const css = read('./diagram.css');
const fixtures = JSON.parse(read('./diagram.fixtures.json'));
const schema = JSON.parse(read('./diagram.schema.json'));

const SVG = '<svg viewBox="0 0 10 10" width="10"><path d="M0 0"/></svg>';
const HASH = 'a'.repeat(64);
const DIGEST = 'b'.repeat(64);
const ctx = (n = 1) => ({ n, svg: SVG, hash: HASH, digest: DIGEST });
const figure = (n, title, items) => `<figure class="wlg-figure" data-wlg-diagram-hash="${HASH}" data-wlg-svg-digest="${DIGEST}"><div class="wlg-figure__art">${SVG}</div><figcaption id="diagram-${n}-caption">${title}</figcaption><p class="wlg-label" id="diagram-${n}-text-label">Text alternative</p><ol class="wlg-figure__alt" id="diagram-${n}-text" aria-labelledby="diagram-${n}-text-label">${items}</ol></figure>`;

test('fixtures: a list of {name, data} with the diagram data of the schema', () => {
  assert.ok(fixtures.length >= 1);
  for (const f of fixtures) {
    assert.deepEqual(Object.keys(f).sort(), ['data', 'name']);
    assert.deepEqual(Object.keys(f.data).sort(), ['source', 'textAlternative', 'title', 'type']);
    assert.equal(f.data.type, 'diagram');
  }
});

test('the schema keeps its id and its required fields', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/diagram.schema.json');
  assert.deepEqual(schema.required, ['type', 'title', 'textAlternative', 'source']);
});

test('exact markup: figure with the hash and digest attributes, the svg as given, caption, label and ordered list', () => {
  assert.equal(render({ type: 'diagram', title: 'T', textAlternative: 'One\nTwo', source: 'flowchart LR\nA-->B' }, ctx(1)),
    figure(1, 'T', '<li>One</li><li>Two</li>'));
});

test('ids follow ctx.n and the list is named by its label', () => {
  for (const n of [1, 2, 17]) {
    const html = render(fixtures[0].data, ctx(n));
    assert.ok(html.includes(`<figcaption id="diagram-${n}-caption">`));
    assert.ok(html.includes(`<p class="wlg-label" id="diagram-${n}-text-label">Text alternative</p>`));
    assert.ok(html.includes(`<ol class="wlg-figure__alt" id="diagram-${n}-text" aria-labelledby="diagram-${n}-text-label">`));
  }
});

test('the title and every text-alternative line are escaped, never interpreted as HTML', () => {
  const html = render({ type: 'diagram', title: '<b>"x"</b> & \'y\'', textAlternative: '<i>a</i>\n&amp;', source: 's' }, ctx());
  assert.ok(html.includes('<figcaption id="diagram-1-caption">&lt;b&gt;&quot;x&quot;&lt;/b&gt; &amp; &#39;y&#39;</figcaption>'));
  assert.ok(html.includes('<li>&lt;i&gt;a&lt;/i&gt;</li><li>&amp;amp;</li>'));
  assert.doesNotMatch(html, /<b>|<i>/);
});

test('text alternative: one item per line (LF, CR LF, CR), blank lines dropped, a hand-typed leading number dropped', () => {
  assert.deepEqual(alternativeItems('1. Build.\n2) Validate.\r\n3.  Write.\n\n   \nPlain line'), ['Build.', 'Validate.', 'Write.', 'Plain line']);
  assert.deepEqual(alternativeItems('a\rb'), ['a', 'b']);
  assert.deepEqual(alternativeItems('One paragraph only, 3 words.'), ['One paragraph only, 3 words.']);
  assert.deepEqual(alternativeItems('Version 1.2 ships\n2024. was a year\n12) twelve'), ['Version 1.2 ships', '2024. was a year', 'twelve'], 'only one to three digits followed by . or ) and a space');
  assert.deepEqual(alternativeItems('1.'), ['1.'], 'never an empty list');
  assert.deepEqual(alternativeItems('<b>x</b>\r&amp;'), ['<b>x</b>', '&amp;'], 'no interpretation (escaping happens at render)');
  assert.ok(render({ type: 'diagram', title: 'T', textAlternative: '1. A\n2) B', source: 's' }, ctx()).includes('<li>A</li><li>B</li>'));
});

test('the module produces no SVG: it only wraps ctx.svg, and the Mermaid source is never printed', () => {
  const data = { ...fixtures[0].data, source: 'flowchart LR\n  SECRETNODE --> B' };
  const html = render(data, ctx());
  assert.equal(html.match(/<svg/g).length, 1);
  assert.ok(html.includes(`<div class="wlg-figure__art">${SVG}</div>`));
  assert.doesNotMatch(html, /SECRETNODE|flowchart/);
  assert.equal(render(data, { ...ctx(), svg: '' }).includes('<svg'), false, 'without a supplied svg there is no svg');
});

test('a missing ctx.svg, ctx.hash or ctx.digest throws an Error naming the key and never prints "undefined"; the other keys are enough only when all are present', () => {
  const data = fixtures[0].data;
  for (const key of ['svg', 'hash', 'digest']) {
    for (const bad of [undefined, null, 5]) {
      const c = { ...ctx(1), [key]: bad };
      assert.throws(() => render(data, c), (e) => e instanceof Error && e.message.includes(`ctx.${key}`) && !/undefined/.test(e.message), `${key}=${bad}`);
    }
    const { [key]: _omitted, ...without } = ctx(1);
    assert.throws(() => render(data, without), new RegExp(`ctx\\.${key} is required`), `${key} omitted`);
  }
  assert.throws(() => render(data, undefined), /ctx\.svg is required/);
  assert.throws(() => render(data, { n: 1 }), /ctx\.svg is required/);
  assert.doesNotMatch(render(data, ctx(1)), /undefined/);
});

test('renderer and contract keep their runtime and type-only dependencies separate', () => {
  const imports = (name) => {
    const code = read(name).replace(/^\s*\/\/.*$/gm, '');
    assert.doesNotMatch(code, /\bimport\s*\(|\brequire\s*\(|node:|readFileSync|\bfetch\s*\(|tools\/|design\//);
    return [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map(m => [Boolean(m[1]), m[2]]);
  };
  assert.deepEqual(imports('./diagram.mts'), [[false, '../../labels.mts'], [false, '../../util.mts'], [true, '../../util.mts'], [true, './diagram.contract.mts']]);
  assert.deepEqual(imports('./diagram.contract.mts'), [[false, '@sinclair/typebox'], [true, '@sinclair/typebox']]);
});

test('the committed JSON schema and fixtures equal their TypeScript sources', () => {
  assert.deepStrictEqual(schema, JSON.parse(JSON.stringify(DiagramSchema)));
  assert.deepStrictEqual(fixtures, typedFixtures);
  assert.deepStrictEqual(typedFixtures.map(f => f.name), ['release-flow']);
});

test('fixture ids and escaped mixed-line-ending lists at placements 1 and 2', () => {
  const hostile = '<script>alert("x")</script>&\'"';
  const mixed = ` 1. ${hostile}\r\n2) <b>x</b>\r123. &amp;\n\n Unnumbered `;
  const data = [...typedFixtures.map(f => f.data), { ...typedFixtures[0].data, title: hostile, textAlternative: mixed }];
  for (const c of data) for (const n of [1, 2]) {
    const context = { n, svg: '<svg role="img"><title>x</title></svg>', hash: 'h', digest: 'd' };
    const html = render(c, context);
    assert.ok(html.includes(`id="diagram-${n}-caption"`));
    assert.ok(html.includes(`id="diagram-${n}-text" aria-labelledby="diagram-${n}-text-label"`));
    if (c.title === hostile) {
      const escaped = '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;&quot;';
      assert.ok(html.includes(`>${escaped}</figcaption>`));
      assert.ok(html.includes(`<li>${escaped}</li><li>&lt;b&gt;x&lt;/b&gt;</li><li>&amp;amp;</li><li>Unnumbered</li>`));
    }
  }
});

test('alternativeItems handles numbering and empty or whitespace-only fallback', () => {
  for (const [text, expected] of [
    ['', ['']], [' \r\n \t', ['']], [' 1. ', ['1.']], ['1.A\r2)B', ['1.A', '2)B']],
    ['1. A\r\n2) B\r123. C\n1234. D\n\n E', ['A', 'B', 'C', '1234. D', 'E']], ['<&>', ['<&>']],
  ]) assert.deepStrictEqual(alternativeItems(text), expected, JSON.stringify(text));
});

test('missing context keys have exact errors in svg, hash, digest order', () => {
  const data = typedFixtures[0].data;
  for (const [context, firstMissing] of [
    [undefined, 'svg'], [{ n: 1 }, 'svg'], [{ n: 1, digest: DIGEST }, 'svg'],
    [{ n: 1, svg: SVG }, 'hash'], [{ n: 1, svg: SVG, digest: DIGEST }, 'hash'],
    [{ n: 1, svg: SVG, hash: HASH }, 'digest'],
  ]) {
    const expected = { name: 'Error', message: `diagram: ctx.${firstMissing} is required (a string); the generator supplies the audited svg, hash and digest` };
    assert.throws(() => render(data, context), expected);
  }
});

test('diagram.css holds the Diagram rules once, with the reduced-motion and forced-colors blocks and nothing that loads or breaks out', () => {
  for (const rule of [
    '.wlg-figure{margin:0;display:grid;gap:var(--group-gap)}',
    '.wlg-figure__art{background:var(--code);border:1px solid var(--line);border-radius:var(--radius-inner);padding:var(--surface-pad)}',
    '.wlg-figure__art svg{display:block;max-width:100%;height:auto;margin-inline:auto}',
    '.wlg-figure figcaption{margin:0;color:var(--muted);font-size:.875rem}',
    '.wlg-figure__alt{margin:0;padding-left:1.25rem;display:grid;gap:var(--space-1)}',
    '.wlg-figure .wlg-label{margin:0}',
    '@media (prefers-reduced-motion:reduce){.wlg-figure__art svg *{animation:none!important}}',
    '@media (forced-colors:active){.wlg-figure__art{forced-color-adjust:none}}',
  ]) assert.equal(css.split(`\n${rule}`).length, 2, rule);
  assert.doesNotMatch(css, /<\/style|<!--/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /@import|url\s*\(|https?:\/\/|#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
});
