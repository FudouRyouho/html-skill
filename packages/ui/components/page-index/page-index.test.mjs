// Tests of the Page index module itself: nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/page-index/page-index.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { render } from './page-index.mts';
import { PageIndexSchema, emitSchema } from './page-index.contract.mts';
import { fixtures as typedFixtures } from './page-index.fixtures.mts';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('./page-index.css');
const js = read('./page-index.js');
const source = read('./page-index.mts');
const contractSource = read('./page-index.contract.mts');
const fixtures = JSON.parse(read('./page-index.fixtures.json'));

const OPEN = '<nav class="wlg-pn" aria-label="On this page" data-wlg-pagenav><details class="wlg-pn__index" open><summary>Page index</summary><p class="wlg-pn__title" id="wlg-pn-title">On this page</p><ol class="wlg-pn__list" aria-labelledby="wlg-pn-title">';
const CLOSE = '</ol></details></nav>';
const e = (level, title, anchor) => ({ level, title, anchor });

test('fixtures: a list of {name, data}; data.entries have level, title and anchor; names are unique', () => {
  assert.ok(fixtures.length >= 1);
  const names = new Set();
  for (const f of fixtures) {
    assert.deepEqual(Object.keys(f).sort(), ['data', 'name']);
    assert.match(f.name, /^[a-z][a-z0-9-]*$/);
    assert.ok(!names.has(f.name));
    names.add(f.name);
    assert.deepEqual(Object.keys(f.data), ['entries']);
    for (const x of f.data.entries) assert.deepEqual(Object.keys(x).sort(), ['anchor', 'level', 'title']);
  }
  assert.ok(fixtures.some((f) => f.data.entries.some((x) => x.level === 3)), 'one fixture has a nested level');
});

test('every fixture renders one nav with one link per level 2-3 entry', () => {
  for (const f of fixtures) {
    const html = render(f.data, { n: 1 });
    assert.ok(html.startsWith(OPEN) && html.endsWith(CLOSE));
    assert.equal((html.match(/<a /g) || []).length, f.data.entries.filter((x) => x.level === 2 || x.level === 3).length);
  }
});

test('exact markup: level 3 entries nest under the latest level 2 item, a level 2 without children has no sub list', () => {
  const html = render({ entries: [e(2, 'A', 'a'), e(3, 'B', 'b'), e(3, 'C', 'c'), e(2, 'D', 'd')] });
  assert.equal(html, OPEN + '<li><a href="#a">A</a><ol class="wlg-pn__sub"><li><a href="#b">B</a></li><li><a href="#c">C</a></li></ol></li><li><a href="#d">D</a></li>' + CLOSE);
});

test('levels other than 2 and 3 are ignored, and a level 3 before any level 2 is dropped', () => {
  const html = render({ entries: [e(3, 'Orphan', 'orphan'), e(1, 'Top', 'top'), e(2, 'A', 'a'), e(4, 'Deep', 'deep'), e(3, 'B', 'b')] });
  assert.equal(html, OPEN + '<li><a href="#a">A</a><ol class="wlg-pn__sub"><li><a href="#b">B</a></li></ol></li>' + CLOSE);
  assert.ok(!html.includes('Orphan') && !html.includes('Top') && !html.includes('Deep'));
});

test('no entries: the nav and an empty list', () => {
  assert.equal(render({ entries: [] }), OPEN + CLOSE);
});

test('titles and anchors are escaped', () => {
  const html = render({ entries: [e(2, 'A <b> & "c" \'d\'', 'x"><script>')] });
  assert.ok(html.includes('<a href="#x&quot;&gt;&lt;script&gt;">A &lt;b&gt; &amp; &quot;c&quot; &#39;d&#39;</a>'));
  assert.ok(!html.includes('<script>') && !html.includes('<b>'));
});

test('aria and hooks: label, title id referenced by the list, open details, summary text, data-wlg-pagenav', () => {
  const html = render(fixtures[0].data);
  assert.ok(html.includes('aria-label="On this page"') && html.includes('data-wlg-pagenav'));
  assert.ok(html.includes('<details class="wlg-pn__index" open><summary>Page index</summary>'));
  assert.equal((html.match(/id="wlg-pn-title"/g) || []).length, 1);
  assert.ok(html.includes('aria-labelledby="wlg-pn-title"'));
  assert.equal((html.match(/id="/g) || []).length, 1, 'no other ids');
});

test('pure: same output twice, ctx is ignored, the input is not mutated', () => {
  const data = { entries: [e(2, 'A', 'a'), e(3, 'B', 'b')] };
  const copy = JSON.parse(JSON.stringify(data));
  const html = render(data);
  assert.equal(render(data, { n: 9 }), html);
  assert.deepEqual(data, copy);
});

test('the stylesheet carries the index rules and no loadable reference', () => {
  for (const sel of ['.wlg-pn-root', '.wlg-pn{', '.wlg-pn__index>summary', '.wlg-pn__sub', '.wlg-pn a[aria-current]']) assert.ok(css.includes(sel), sel);
  assert.doesNotMatch(css.replace(/\/\*[^]*?\*\//g, ''), /@import|url\s*\(|https?:\/\//i);
  assert.doesNotMatch(css, /<\/style|<!--/i);
});

test('the script tracks [data-wlg-pagenav] and uses no network API', () => {
  assert.ok(js.includes('data-wlg-pagenav') && js.includes('WLGPageNav') && js.includes('aria-current'));
  assert.doesNotMatch(js, /\bfetch\b|XMLHttpRequest|WebSocket|sendBeacon|EventSource|importScripts|\bimport\s*\(|<\/script/);
});

const importBindings = (code) => [...code.matchAll(/^\s*import\s+([^'";]+?)\s+from\s+['"]([^'"]+)['"]/gm)].map((m) => [m[1], m[2]]);
const stripLineComments = (code) => code.replace(/^\s*\/\/.*$/gm, '');
const otherImports = /\bimport\s*[("'`]|\brequire\s*\(/;

test('renderer imports only escape and the labels at runtime and PageIndex as a type', () => {
  const code = stripLineComments(source);
  assert.deepEqual(importBindings(code), [['{ labelsFor }', '../../labels.mts'], ['{ escape as esc }', '../../util.mts'], ['type { PageIndex }', './page-index.contract.mts']]);
  assert.doesNotMatch(code, otherImports);
  assert.doesNotMatch(code, /node:|typebox|readFileSync|\bfetch\s*\(|tools\/|design\//);
});

test('contract imports only TypeBox, and Static is type-only', () => {
  const code = stripLineComments(contractSource);
  assert.deepEqual(importBindings(code), [['{ Type }', '@sinclair/typebox'], ['type { Static }', '@sinclair/typebox']]);
  assert.doesNotMatch(code, otherImports);
});

test('contract requires entries and closes both the object and its entry items', () => {
  assert.deepEqual(JSON.parse(JSON.stringify(PageIndexSchema)), {
    $id: 'https://html-skill.local/schemas/page-index.schema.json',
    type: 'object',
    additionalProperties: false,
    required: ['entries'],
    properties: {
      entries: {
        type: 'array',
        items: {
          type: 'object',
          additionalProperties: false,
          required: ['level', 'title', 'anchor'],
          properties: { level: { type: 'number' }, title: { type: 'string' }, anchor: { type: 'string' } },
        },
      },
    },
  });
});

test('derivation emits only fixtures and never a Page index schema file', () => {
  const schemaFile = new URL('./page-index.schema.json', import.meta.url);
  assert.equal(emitSchema, false);
  assert.equal(existsSync(schemaFile), false);
  const cwd = fileURLToPath(new URL('../../../../', import.meta.url));
  const result = spawnSync(process.execPath, ['packages/ui/build-contracts.mjs', 'page-index'], { cwd, encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  assert.doesNotMatch(result.stdout, /schema/i);
  assert.match(result.stdout, /^(?:wrote {5}page-index\/page-index\.fixtures\.json\r?\n1|unchanged page-index\/page-index\.fixtures\.json\r?\n0) file\(s\) written\r?\n$/);
  assert.equal(existsSync(schemaFile), false);
  assert.deepEqual(JSON.parse(read('./page-index.fixtures.json')), fixtures);
});

test('fixture JSON matches the typed fixtures in order', () => {
  assert.deepEqual(fixtures.map(({ name }) => name), ['two-levels', 'single-section']);
  assert.deepEqual(fixtures, typedFixtures);
});

test('hostile parent and child links are escaped; invalid levels do not interrupt nesting', () => {
  const hostile = `"' <script></script> & >`;
  const escaped = '&quot;&#39; &lt;script&gt;&lt;/script&gt; &amp; &gt;';
  const link = `<a href="#${escaped}">${escaped}</a>`;
  const entries = [e(3, 'Orphan', 'orphan'), e(2, hostile, hostile),
    ...[0, 1, 4, 2.5, -1].map((level) => e(level, 'Ignored', 'ignored')), e(3, hostile, hostile)];
  assert.equal(render({ entries }), OPEN + `<li>${link}<ol class="wlg-pn__sub"><li>${link}</li></ol></li>` + CLOSE);
});

