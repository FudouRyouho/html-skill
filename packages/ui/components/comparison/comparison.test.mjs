// Tests of the Comparison module itself: nothing is imported from tools/ or design/ (only its own files and the Table module it is built on).
// Run: node --test packages/ui/components/comparison/comparison.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, FLAG_TEXT } from './comparison.mts';
import { ComparisonSchema } from './comparison.contract.mts';
import { fixtures as typedFixtures } from './comparison.fixtures.mts';
import { render as tableRender } from '../table/table.mts';

const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');
const css = read('./comparison.css');
const tableCss = read('../table/table.css');
const schema = JSON.parse(read('./comparison.schema.json'));
const fixtures = JSON.parse(read('./comparison.fixtures.json'));
const fx = (name) => fixtures.find((f) => f.name === name).data;
const FLAG = '<span class="wlg-compare__flag">Recommended</span>';

test('fixtures: names in order, each has the comparison type, and all but the no-recommendation one have a recommended column', () => {
  assert.deepEqual(fixtures.map((f) => f.name), ['three-options', 'two-options', 'two-options-no-recommendation']);
  for (const f of fixtures) assert.equal(f.data.type, 'comparison');
  assert.equal(fx('three-options').columns.length, 4);
  assert.equal(fx('three-options').rows.length, 4);
  assert.equal(fx('two-options').columns.length, 3);
});

test('markup of the three-options fixture: Table markup with row headers, the modifier class and the recommended column marked', () => {
  const html = render(fx('three-options'));
  assert.equal(html, '<div class="doc-table-wrap" role="region" tabindex="0" aria-labelledby="table-1-caption"><table class="doc-table wlg-compare"><caption id="table-1-caption">Ways to page through events</caption><thead><tr>'
    + `<th scope="col">Criterion</th><th scope="col">Offset</th><th scope="col" data-pick>Cursor${FLAG}</th><th scope="col">Time window</th></tr></thead><tbody>`
    + '<tr><th scope="row">Stability</th><td>Rows shift when data changes.</td><td data-pick>Stable per query.</td><td>Stable inside a window.</td></tr>'
    + '<tr><th scope="row">Cost for client</th><td>Lowest: a number.</td><td data-pick>Keep one opaque token.</td><td>Compute two timestamps.</td></tr>'
    + '<tr><th scope="row">Random access</th><td>Any page.</td><td data-pick>Forward only.</td><td>Any window.</td></tr>'
    + '<tr><th scope="row">Avoid when</th><td>Data changes while reading.</td><td data-pick>Users must jump to page N.</td><td>Events are not time-ordered.</td></tr>'
    + '</tbody></table></div>');
});

test('markup of the two-options fixture', () => {
  const html = render(fx('two-options'));
  assert.ok(html.includes(`<th scope="col">Criterion</th><th scope="col">Local file</th><th scope="col" data-pick>Shared folder${FLAG}</th>`));
  assert.ok(html.includes('<tr><th scope="row">Works offline</th><td>Yes.</td><td data-pick>Only with a synced copy.</td></tr>'));
});

test('row headers are always on: th scope=row is the first cell of every body row, with or without a recommended column', () => {
  for (const f of fixtures) {
    const html = render(f.data);
    assert.equal((html.match(/<th scope="row"/g) || []).length, f.data.rows.length, f.name);
    assert.equal((html.match(/<tr><th scope="row"/g) || []).length, f.data.rows.length, `${f.name}: th is the FIRST cell of each body row`);
  }
  const noFlag = render({ ...fx('two-options'), recommended: undefined });
  assert.equal((noFlag.match(/<tr><th scope="row"/g) || []).length, 3);
});

test('a fixture without recommended marks no column and prints no flag', () => {
  const html = render(fx('two-options-no-recommendation'));
  assert.equal((html.match(/data-pick/g) || []).length, 0);
  assert.equal((html.match(/wlg-compare__flag/g) || []).length, 0);
});

test('exactly one recommended column is marked, and it is flagged with text in its header', () => {
  for (const f of fixtures.filter((x) => x.data.recommended !== undefined)) {
    const html = render(f.data);
    const k = f.data.recommended;
    assert.equal((html.match(/data-pick/g) || []).length, 1 + f.data.rows.length, `${f.name}: header + one cell per row`);
    assert.equal((html.match(/wlg-compare__flag/g) || []).length, 1, f.name);
    const ths = html.match(/<thead>[\s\S]*?<\/thead>/)[0].match(/<th [^>]*>.*?<\/th>/g);
    assert.equal(ths.filter((h) => h.includes('data-pick')).length, 1);
    assert.ok(ths[k].includes('data-pick') && ths[k].includes(FLAG), `${f.name}: column ${k}`);
    for (const tr of html.match(/<tbody>[\s\S]*<\/tbody>/)[0].match(/<tr>.*?<\/tr>/g)) {
      tr.match(/<t[dh][^>]*>.*?<\/t[dh]>/g).forEach((c, i) => assert.equal(c.includes('data-pick'), i === k, `${f.name} cell ${i}`));
    }
  }
});

test('the flag is TEXT, not colour only: the word is in the markup, inside the header cell, and the CSS gives it a border too', () => {
  assert.equal(FLAG_TEXT, 'Recommended');
  const html = render(fx('three-options'));
  assert.match(html, /<th scope="col" data-pick>Cursor<span class="wlg-compare__flag">Recommended<\/span><\/th>/);
  assert.match(css, /\.wlg-compare__flag \{[^}]*border: 1px solid var\(--accent\)/);
});

test('without recommended no column is marked and no flag is written', () => {
  const { recommended, ...rest } = fx('three-options');
  const html = render(rest);
  assert.doesNotMatch(html, /data-pick|wlg-compare__flag|Recommended/);
  assert.equal(render({ ...rest, recommended: undefined }), html);
});

test('recommended outside 1..columns.length-1 (or not an integer) throws and returns no markup', () => {
  for (const bad of [0, -1, 4, 9, 1.5, '2', null, NaN]) assert.throws(() => render({ ...fx('three-options'), recommended: bad }), /recommended must be an integer from 1 to 3/, String(bad));
  for (const ok of [1, 2, 3]) assert.doesNotThrow(() => render({ ...fx('three-options'), recommended: ok }));
});

test('it reuses the Table renderer and Table classes: the markup is Table\'s with only the modifier class, data-pick and the flag added', () => {
  const data = fx('three-options');
  const html = render(data);
  const stripped = html.replace(' wlg-compare">', '">').replace(/ data-pick/g, '').replace(FLAG, '');
  assert.equal(stripped, tableRender({ ...data, rowHeaders: true }));
  assert.ok(html.startsWith('<div class="doc-table-wrap" role="region" tabindex="0"'));
  assert.ok(html.includes('<table class="doc-table wlg-compare">'));
});

test('a { span, cell } body cell is Table\'s own field: colspan merges options that behave the same for a criterion, and still carries data-pick when it covers the recommended column', () => {
  const base = fx('three-options');
  const data = { ...base, rows: [...base.rows.slice(1), [base.rows[0][0], { span: 3, cell: 'Same for every option' }]] };
  const html = render(data);
  assert.ok(html.includes('<td colspan="3" data-pick>Same for every option</td>'));
});

test('dividers, zebra and stickyFirstColumn are Table\'s own fields, forwarded as-is by the ...data spread (no comparison.mts change): data-* attributes compose with the wlg-compare class and data-pick', () => {
  const data = { ...fx('three-options'), dividers: true, zebra: true, stickyFirstColumn: true };
  const html = render(data);
  assert.ok(html.includes('<table class="doc-table wlg-compare" data-dividers data-zebra data-sticky-col>'));
  assert.match(html, /data-pick/);
  assert.doesNotMatch(render(fx('three-options')), /data-dividers|data-zebra|data-sticky-col/);
});

test('caption, headers and cells are escaped, never interpreted as HTML', () => {
  const html = render({ type: 'comparison', caption: 'Cap <x> & "q"', recommended: 1, columns: ['C <0>', 'Opt <1>'], rows: [['<b>crit</b>', '<script>x</script> \'s\''], [[{ code: 'a<b>' }], [{ text: '<i>t</i>' }]]] });
  assert.ok(html.includes('<caption id="table-1-caption">Cap &lt;x&gt; &amp; &quot;q&quot;</caption>'));
  assert.ok(html.includes('<th scope="col">C &lt;0&gt;</th>'));
  assert.ok(html.includes(`<th scope="col" data-pick>Opt &lt;1&gt;${FLAG}</th>`));
  assert.ok(html.includes('<th scope="row">&lt;b&gt;crit&lt;/b&gt;</th>'));
  assert.ok(html.includes('<td data-pick>&lt;script&gt;x&lt;/script&gt; &#39;s&#39;</td>'));
  assert.ok(html.includes('<th scope="row"><code class="doc-code">a&lt;b&gt;</code></th>'));
  assert.doesNotMatch(html, /<script>|<i>|<b>/);
});

test('the caption id uses ctx.n and defaults to 1; ctx.runs renders cells and row headers only', () => {
  for (const [ctx, n] of [[undefined, 1], [{}, 1], [{ n: 7 }, 7]]) {
    const html = render(fx('two-options'), ctx);
    assert.ok(html.includes(`aria-labelledby="table-${n}-caption"`) && html.includes(`<caption id="table-${n}-caption">`), `n=${n}`);
  }
  const seen = [];
  const html = render({ type: 'comparison', caption: 'C', recommended: 1, columns: ['A', 'B'], rows: [['x', [{ link: 'intro', text: 'go' }]]] }, { n: 3, runs: (c) => { seen.push(c); return `[${JSON.stringify(c)}]`; } });
  assert.deepEqual(seen, ['x', [{ link: 'intro', text: 'go' }]]);
  assert.ok(html.includes('<th scope="row">["x"]</th><td data-pick>[[{"link":"intro","text":"go"}]]</td>'));
});

test('without ctx.runs a link run throws (Table behaviour is kept)', () => {
  assert.throws(() => render({ type: 'comparison', caption: 'C', columns: ['A', 'B'], rows: [[[{ link: 'i', text: 'x' }], 'y']] }), /link run needs ctx\.runs/);
});

test('renderer and contract keep runtime and type-only dependencies separate', () => {
  for (const [file, expected] of [
    ['./comparison.mts', [[false, '../table/table.mts'], [true, './comparison.contract.mts'], [true, '../table/table.contract.mts']]],
    ['./comparison.contract.mts', [[false, '@sinclair/typebox'], [true, '@sinclair/typebox']]],
  ]) {
    const code = read(file).replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map((m) => [Boolean(m[1]), m[2]]);
    assert.deepEqual(imports, expected, file);
    assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|readFileSync|\bfetch\(|tools\/|design\//);
  }
});

test('the committed schema equals the current TypeBox contract and permits nonblank backtick text', () => {
  assert.deepStrictEqual(schema, JSON.parse(JSON.stringify(ComparisonSchema)));
  for (const field of [schema.properties.caption, schema.properties.columns.items]) {
    assert.equal(field.type, 'string');
    assert.equal(field.pattern, '\\S');
    const pattern = new RegExp(field.pattern);
    assert.ok(pattern.test('`'));
    assert.ok(!pattern.test('  '));
  }
  const html = render({ type: 'comparison', caption: '`caption`', columns: ['`criterion`', '`option`'], rows: [['A', 'B']] });
  assert.ok(html.includes('>`caption`</caption>'));
  assert.ok(html.includes('<th scope="col">`criterion`</th><th scope="col">`option`</th>'));
});

test('the committed fixtures equal the typed fixtures', () => {
  assert.deepStrictEqual(fixtures, typedFixtures);
});

test('typed renderer preserves every fixture, numbering and recommendation', () => {
  assert.equal(FLAG_TEXT, 'Recommended');
  for (const { name, data } of typedFixtures) {
    for (const n of [undefined, 1, 2]) {
      const { recommended, ...rest } = data;
      const check = (input) => {
        const html = render(input, { n });
        assert.ok(html.includes(`<caption id="table-${n ?? 1}-caption">`), name);
        const headers = [...html.matchAll(/<th scope="col"( data-pick)?>/g)];
        assert.deepEqual(headers.flatMap(([, pick], i) => pick ? [i] : []), input.recommended === undefined ? [] : [input.recommended], name);
        assert.equal(html.split('<span class="wlg-compare__flag">Recommended</span>').length - 1, input.recommended === undefined ? 0 : 1, name);
      };
      check(rest);
      for (let recommended = 1; recommended < data.columns.length; recommended++) check({ ...rest, recommended });
      const input = { ...rest, recommended: data.columns.length };
      const error = { name: 'Error', message: `comparison: recommended must be an integer from 1 to ${data.columns.length - 1} (column 0 holds the criteria), got ${input.recommended}` };
      assert.throws(() => render(input, { n }), error);
    }
  }
});

test('typed renderer preserves escaping, code breaks and link-run dispatch', () => {
  const hostile = `"' < > & </script>`;
  const data = { type: 'comparison', caption: hostile, columns: [hostile, hostile], recommended: 1,
    rows: [[hostile, [{ text: hostile }, { code: `${hostile} a/b.c-d_e_` }]]] };
  const linked = { ...data, rows: [[hostile, [{ link: 'intro', text: hostile }]]] };
  for (const n of [undefined, 1, 2]) {
    const html = render(data, { n });
    const escaped = '&quot;&#39; &lt; &gt; &amp; &lt;/script&gt;';
    assert.ok(html.includes(`>${escaped}</caption>`));
    assert.ok(html.includes(`<th scope="row">${escaped}</th><td data-pick>${escaped}<code class="doc-code">&quot;&#39; &lt; &gt; &amp; &lt;/<wbr>script&gt; a/<wbr>b.<wbr>c-<wbr>d_<wbr>e_</code></td>`));
    const ctx = { n, runs: (cell) => `[${JSON.stringify(cell)}]` };
    assert.ok(render(linked, ctx).includes(`<td data-pick>[${JSON.stringify(linked.rows[0][1])}]</td>`));
    const error = { name: 'Error', message: 'table: a link run needs ctx.runs (link targets are resolved by the generator)' };
    assert.throws(() => render(linked, { n }), error);
  }
});

test('comparison.css is only the delta: tint, link/flag colour on the tint and the flag; none of Table\'s rules, no colour literals, offline', () => {
  const code = css.replace(/\/\*[\s\S]*?\*\//g, '');
  const selectors = [...code.matchAll(/(?:^|})\s*([^{}]+)\{/g)].flatMap((m) => m[1].split(',').map((s) => s.trim()));
  assert.deepEqual(selectors, ['.wlg-compare [data-pick]', '.wlg-compare [data-pick] a', '.wlg-compare [data-pick] .wlg-compare__flag', '.wlg-compare__flag', '.wlg-compare tbody th', '.wlg-compare__flag']);
  assert.match(code, /\.wlg-compare tbody th, \.wlg-compare__flag \{\s*font: 700 \.75rem\/1\.5 var\(--mono\); letter-spacing: \.08em; text-transform: uppercase;\s*\}/, 'label typography of the row headers and the flag (D7, moved from core.css)');
  assert.doesNotMatch(code, /\.doc-table/);
  const tableSelectors = [...tableCss.matchAll(/(?:^|})\s*([^{}]+)\{/g)].map((m) => m[1].trim());
  for (const s of selectors) assert.ok(!tableSelectors.includes(s), s);
  assert.match(code, /\.wlg-compare \[data-pick\] \{ background: var\(--tint\); \}/);
  assert.match(code, /color: var\(--accent-on-tint, var\(--accent\)\)/);
  assert.doesNotMatch(code, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(|@import|url\s*\(|https?:\/\//i);
  assert.doesNotMatch(css, /<\/style|<!--/i);
});

test('schema: comparison type, Table fields, recommended is an integer from 1, no rowHeaders, closed, $id', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/comparison.schema.json');
  assert.deepEqual(schema.properties.type, { const: 'comparison' });
  assert.deepEqual(Object.keys(schema.properties), ['type', 'caption', 'columns', 'rows', 'recommended', 'dividers', 'zebra', 'stickyFirstColumn']);
  assert.deepEqual(schema.required, ['type', 'caption', 'columns', 'rows']);
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.recommended.type, 'integer');
  assert.equal(schema.properties.recommended.minimum, 1);
  assert.equal(schema.properties.rowHeaders, undefined);
});
