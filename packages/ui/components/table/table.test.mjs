// Tests of the Table module itself: nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/table/table.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from './table.mts';
import { TableSchema } from './table.contract.mts';
import { fixtures as typedFixtures } from './table.fixtures.mts';

const read = (file) => readFileSync(new URL(file, import.meta.url), 'utf8');
const css = read('./table.css');
const fixtures = JSON.parse(read('./table.fixtures.json'));
const fx = (name) => fixtures.find((f) => f.name === name).data;
const wrap = (id, caption, head, body) => `<div class="doc-table-wrap" role="region" tabindex="0" aria-labelledby="${id}"><table class="doc-table"><caption id="${id}">${caption}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;

test('fixtures: names in order, each has the table type', () => {
  assert.deepEqual(fixtures.map((f) => f.name), ['plain', 'row-headers', 'extensions', 'spanned', 'code-runs']);
  for (const f of fixtures) assert.equal(f.data.type, 'table');
});

test('markup of the plain fixture: region wrapper, caption, column headers, td cells', () => {
  assert.equal(render(fx('plain')), wrap('table-1-caption', 'Delivery formats',
    '<th scope="col">Format</th><th scope="col">Offline</th><th scope="col">Typical use</th>',
    '<tr><td>Standalone page</td><td>Yes</td><td>Sharing a document by file</td></tr><tr><td>Printed copy</td><td>Yes</td><td>Reviews on paper</td></tr><tr><td>Hosted page</td><td>No</td><td>Documents that change often</td></tr>'));
});

test('markup of the code-runs fixture: code runs, text runs and plain strings in cells', () => {
  assert.equal(render(fx('code-runs')), wrap('table-1-caption', 'Attributes of the page root',
    '<th scope="col">Attribute</th><th scope="col">Effect</th>',
    '<tr><td><code class="doc-code">data-<wbr>theme</code></td><td>Selects the palette</td></tr><tr><td><code class="doc-code">data-<wbr>glass</code> (optional)</td><td>Selects the finish, for example <code class="doc-code">tinted</code></td></tr>'));
});

test('rowHeaders true renders th scope=row for the first cell of every body row, and only there', () => {
  const html = render(fx('row-headers'));
  assert.equal(html, wrap('table-1-caption', 'Support by browser family',
    '<th scope="col">Family</th><th scope="col">Keyboard scrolling</th><th scope="col">Print</th>',
    '<tr><th scope="row">Chromium</th><td>Yes</td><td>Yes</td></tr><tr><th scope="row">Gecko</th><td>Yes</td><td>Yes</td></tr><tr><th scope="row">WebKit</th><td>Yes</td><td>Partial</td></tr>'));
  assert.equal((html.match(/<th scope="row">/g) || []).length, 3);
});

test('rowHeaders false or absent renders td for every body cell', () => {
  for (const flag of [false, undefined]) {
    const html = render({ ...fx('row-headers'), rowHeaders: flag });
    assert.doesNotMatch(html, /scope="row"/);
    assert.equal((html.match(/<td>/g) || []).length, 9);
  }
  assert.equal(render({ ...fx('row-headers'), rowHeaders: false }), render({ ...fx('row-headers'), rowHeaders: undefined }));
});

test('markup of the extensions fixture: dividers, zebra and stickyFirstColumn each add their own data-* attribute on <table>', () => {
  const html = render(fx('extensions'));
  assert.ok(html.includes('<table class="doc-table" data-dividers data-zebra data-sticky-col>'));
});

test('markup of the spanned fixture: a { span, cell } body cell renders one td with colspan, not two cells', () => {
  const html = render(fx('spanned'));
  assert.equal(html, wrap('table-1-caption', 'Backup schedule by tier',
    '<th scope="col">Tier</th><th scope="col">Weekdays</th><th scope="col">Weekend</th>',
    '<tr><th scope="row">Free</th><td>No backup</td><td>No backup</td></tr><tr><th scope="row">Pro</th><td colspan="2">Nightly, every day</td></tr>'));
});

test('a span of 1 column never adds a colspan attribute, matching a plain cell byte for byte', () => {
  const plain = { type: 'table', caption: 'c', columns: ['A', 'B'], rows: [['x', 'y']] };
  const spanned = { type: 'table', caption: 'c', columns: ['A', 'B'], rows: [['x', { span: 1, cell: 'y' }]] };
  assert.equal(render(spanned), render(plain));
});

test('a spanned cell that covers the recommended column still gets ctx.column\'s attrs (Comparison inherits this for free)', () => {
  const data = { type: 'table', caption: 'c', rowHeaders: true, columns: ['Criterion', 'A', 'B'], rows: [['Both', { span: 2, cell: 'Yes' }]] };
  const html = render(data, { column: (k) => (k === 2 ? { attrs: ' data-pick' } : undefined) });
  assert.ok(html.includes('<td colspan="2" data-pick>Yes</td>'));
});

test('dividers, zebra and stickyFirstColumn are independent, opt-in and default false (absent and false render the same, no attributes)', () => {
  const base = fx('row-headers');
  assert.doesNotMatch(render(base), /data-dividers|data-zebra|data-sticky-col/);
  assert.equal(render({ ...base, dividers: false, zebra: false, stickyFirstColumn: false }), render(base));
  assert.ok(render({ ...base, dividers: true }).includes('<table class="doc-table" data-dividers>'));
  assert.ok(render({ ...base, zebra: true }).includes('<table class="doc-table" data-zebra>'));
  assert.ok(render({ ...base, stickyFirstColumn: true }).includes('<table class="doc-table" data-sticky-col>'));
  assert.ok(render({ ...base, dividers: true, zebra: true }).includes('<table class="doc-table" data-dividers data-zebra>'));
});

test('the opt-in flags are data attributes, not classes, so they compose with ctx.tableClass unchanged (Comparison keeps its own modifier class)', () => {
  const html = render(fx('extensions'), { tableClass: 'wlg-compare' });
  assert.ok(html.includes('<table class="doc-table wlg-compare" data-dividers data-zebra data-sticky-col>'));
});

test('a row header holds runs like any cell', () => {
  const html = render({ type: 'table', caption: 'C', rowHeaders: true, columns: ['A', 'B'], rows: [[[{ code: 'k' }], 'v']] });
  assert.ok(html.includes('<tr><th scope="row"><code class="doc-code">k</code></th><td>v</td></tr>'));
});

test('caption, headers and cells are escaped, never interpreted as HTML', () => {
  const html = render({ type: 'table', caption: 'Cap <x> & "q"', columns: ['Col <1>'], rows: [['<script>x</script> \'s\''], [[{ text: '<i>t</i>' }, { code: 'a<b>' }]]] });
  assert.ok(html.includes('<caption id="table-1-caption">Cap &lt;x&gt; &amp; &quot;q&quot;</caption>'));
  assert.ok(html.includes('<th scope="col">Col &lt;1&gt;</th>'));
  assert.ok(html.includes('<td>&lt;script&gt;x&lt;/script&gt; &#39;s&#39;</td>'));
  assert.ok(html.includes('<td>&lt;i&gt;t&lt;/i&gt;<code class="doc-code">a&lt;b&gt;</code></td>'));
  assert.doesNotMatch(html, /<script>|<i>|<b>/);
});

test('the caption id uses ctx.n and defaults to 1; the wrapper is labelled by it', () => {
  for (const [ctx, n] of [[undefined, 1], [{}, 1], [{ n: 1 }, 1], [{ n: 7 }, 7]]) {
    const html = render(fx('plain'), ctx);
    assert.ok(html.includes(`aria-labelledby="table-${n}-caption"`) && html.includes(`<caption id="table-${n}-caption">`), `n=${n}`);
  }
});

test('ctx.runs, when supplied, renders every cell (and only cells); headers and caption stay plain', () => {
  const seen = [];
  const html = render({ type: 'table', caption: 'C', columns: ['A', 'B'], rows: [['x', [{ link: 'intro', text: 'go' }]]] }, { runs: (c) => { seen.push(c); return `[${JSON.stringify(c)}]`; } });
  assert.deepEqual(seen, ['x', [{ link: 'intro', text: 'go' }]]);
  assert.ok(html.includes('<td>["x"]</td><td>[[{"link":"intro","text":"go"}]]</td>'));
});

test('without ctx.runs a link run throws a clear error, and no markup is returned', () => {
  const data = { type: 'table', caption: 'C', columns: ['A'], rows: [[[{ text: 'see ' }, { link: 'intro', text: 'it' }]]] };
  assert.throws(() => render(data), /link run needs ctx\.runs/);
  assert.throws(() => render(data, { n: 2 }), /link run needs ctx\.runs/);
});

test('extension hook: ctx.tableClass and ctx.column(k) add a class, attributes on a column and markup in its header; absent they change nothing', () => {
  const data = fx('row-headers');
  const html = render(data, { tableClass: 'x', column: (k) => (k === 1 ? { attrs: ' data-a', after: '<i>f</i>' } : undefined) });
  assert.ok(html.includes('<table class="doc-table x">'));
  assert.ok(html.includes('<th scope="col">Family</th><th scope="col" data-a>Keyboard scrolling<i>f</i></th><th scope="col">Print</th>'));
  assert.ok(html.includes('<tr><th scope="row">Chromium</th><td data-a>Yes</td><td>Yes</td></tr>'));
  assert.equal(render(data, { tableClass: '', column: () => undefined }), render(data));
  assert.ok(render(data, { column: (k) => (k === 0 ? { attrs: ' data-r' } : undefined) }).includes('<tr><th scope="row" data-r>Chromium</th>'));
});

test('renderer and contract keep runtime and type-only dependencies separate', () => {
  for (const [file, expected] of [
    ['./table.mts', [[false, '../../util.mts'], [true, './table.contract.mts']]],
    ['./table.contract.mts', [[false, '@sinclair/typebox'], [true, '@sinclair/typebox']]],
  ]) {
    const code = read(file).replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map((m) => [Boolean(m[1]), m[2]]);
    assert.deepEqual(imports, expected, file);
    assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|readFileSync|\bfetch\(|tools\/|design\//);
  }
});

test('the committed schema equals the derived TypeBox contract', () => {
  assert.deepEqual(JSON.parse(read('./table.schema.json')), JSON.parse(JSON.stringify(TableSchema)));
});

test('the committed fixtures equal the typed fixtures', () => {
  assert.deepEqual(fixtures, typedFixtures);
});

test('typed renderer preserves every fixture, numbering and row header mode', () => {
  for (const { name, data } of typedFixtures) {
    for (const n of [undefined, 1, 2]) {
      for (const rowHeaders of [undefined, false, true]) {
        const input = { ...data, rowHeaders };
        const html = render(input, { n });
        assert.ok(html.includes(`<caption id="table-${n ?? 1}-caption">`), name);
        assert.equal(html.split('<th scope="row">').length - 1, rowHeaders ? data.rows.length : 0, name);
      }
    }
  }
});

test('typed renderer preserves escaping, code break points, hooks and link-run errors', () => {
  const hostile = `"' < > & </script>`;
  const code = `${hostile} a/b.c-d_e_`;
  const data = { type: 'table', caption: hostile, columns: [hostile, 'B'], rows: [[hostile, [{ text: hostile }, { code }]]] };
  const withLink = { ...data, rows: [[hostile, [...data.rows[0][1], { link: 'intro', text: hostile }]]] };
  const extension = { tableClass: 'extra', column: (k) => k === 1 ? { attrs: ' data-col="1"', after: '<i>flag</i>' } : undefined };
  const runs = (cell) => `[${JSON.stringify(cell)}]`;
  for (const n of [undefined, 1, 2]) {
    for (const rowHeaders of [false, true]) {
      const ctx = { ...extension, n };
      const html = render({ ...data, rowHeaders }, ctx);
      const escaped = '&quot;&#39; &lt; &gt; &amp; &lt;/script&gt;';
      assert.ok(html.includes('<table class="doc-table extra">'));
      assert.ok(html.includes(`>${escaped}</caption>`));
      assert.ok(html.includes(`<th scope="col">${escaped}</th><th scope="col" data-col="1">B<i>flag</i></th>`));
      assert.ok(html.includes(rowHeaders ? `<th scope="row">${escaped}</th>` : `<td>${escaped}</td>`));
      assert.ok(html.includes(`<td data-col="1">${escaped}<code class="doc-code">&quot;&#39; &lt; &gt; &amp; &lt;/<wbr>script&gt; a/<wbr>b.<wbr>c-<wbr>d_<wbr>e_</code></td>`));
      assert.ok(render({ ...withLink, rowHeaders }, { ...ctx, runs }).includes(`<td data-col="1">[${JSON.stringify(withLink.rows[0][1])}]</td>`));
    }
    const error = { name: 'Error', message: 'table: a link run needs ctx.runs (link targets are resolved by the generator)' };
    assert.throws(() => render(withLink, { n }), error);
  }
});

test('table.css holds the layout contract once: scroll wrapper with focus ring, 9rem cells, start alignment, no colour literals', () => {
  const lines = css.split(/\r?\n/).filter(Boolean);
  for (const sel of ['.doc-table-wrap', '.doc-table-wrap:focus-visible', '.doc-table', '.doc-table caption', '.doc-table :is(th,td)', '.doc-table th']) assert.equal(lines.filter((l) => l.startsWith(`${sel}{`)).length, 1, sel);
  assert.match(css, /\.doc-table-wrap\{[^}]*overflow-x:auto/);
  assert.match(css, /\.doc-table-wrap:focus-visible\{outline:var\(--ring-width\) solid [^;]*;outline-offset:var\(--ring-offset\)\}/);
  assert.match(css, /\.doc-table :is\(th,td\)\{min-width:9rem;[^}]*text-align:start/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  assert.doesNotMatch(css, /<\/style|<!--/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /@import|url\s*\(|https?:\/\//i);
});

test('table.css: dividers/zebra/sticky-first-column are opt-in via data-* attribute selectors, token-only, additive to the layout contract', () => {
  assert.match(css, /\.doc-table\[data-dividers\][^{]*\{border-left:1px solid var\(--line\)\}/);
  assert.match(css, /\.doc-table\[data-dividers\][^{]*:first-child[^{]*\{border-left:0\}/);
  assert.match(css, /\.doc-table\[data-zebra\] tbody tr:nth-child\(even\)\{background:var\(--tint\)\}/);
  assert.match(css, /\.doc-table\[data-sticky-col\][^{]*\{position:sticky;left:0;background:var\(--surface\);z-index:1\}/);
  assert.match(css, /\.doc-table\[data-sticky-col\][^{]*tbody[^{]*\{position:sticky;left:0;background:var\(--paper\);z-index:1\}/);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
});
