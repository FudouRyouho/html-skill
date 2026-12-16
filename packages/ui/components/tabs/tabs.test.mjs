import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from './tabs.mts';
import { TabsSchema } from './tabs.contract.mts';
import { fixtures as typedFixtures } from './tabs.fixtures.mts';
import validate from '../../../generator/validators/tabs.mjs';
import validateCode from '../../../generator/validators/code.mjs';
import { trustedHtml } from '../../util.mts';

const read = name => JSON.parse(readFileSync(new URL(name, import.meta.url), 'utf8'));
const fixtures = read('./tabs.fixtures.json');
const schema = read('./tabs.schema.json');
const source = readFileSync(new URL('./tabs.mts', import.meta.url), 'utf8');
const contractSource = readFileSync(new URL('./tabs.contract.mts', import.meta.url), 'utf8');
const block = source => ({ type: 'code', language: 'plaintext', source });
const panel = (label, ...content) => ({ type: 'tab-panel', label, children: { content } });
const data = { type: 'tabs', label: '<&', children: { panel: [panel('<A>', block('one'), block('two')), panel('B', block('three'))] } };

test('structural panels render blocks in order, with escaped labels and paired ARIA', () => {
  const seen = [];
  const html = render(data, { n: 7, renderChild(node) { seen.push(node.source); return `<p>${node.source}</p>`; } });
  assert.deepEqual(seen, ['one', 'two', 'three']);
  assert.match(html, /aria-label="&lt;&amp;"/);
  assert.match(html, />&lt;A&gt;<\/button>/);
  assert.match(html, /<p>one<\/p><p>two<\/p>/);
  for (const i of [1, 2]) {
    assert.ok(html.includes(`id="wlg-tabs-7-tab-${i}"`));
    assert.ok(html.includes(`aria-controls="wlg-tabs-7-panel-${i}"`));
    assert.ok(html.includes(`aria-labelledby="wlg-tabs-7-tab-${i}"`));
  }
  assert.match(html, /aria-selected="true"/);
  assert.match(html, /aria-selected="false"[^>]*tabindex="-1"/);
});

test('schema and fixtures are generated and validators reject legacy and malformed panels', () => {
  assert.deepEqual(schema, JSON.parse(JSON.stringify(TabsSchema)));
  assert.deepEqual(fixtures, JSON.parse(JSON.stringify(typedFixtures)));
  for (const fixture of fixtures) assert.equal(validate(fixture.data), true, JSON.stringify(validate.errors));
  assert.equal(validate(data), true);
  for (const bad of [
    { type: 'tabs', label: 'x', tabs: [{ label: 'a', content: '<p>x</p>' }, { label: 'b', content: '<p>y</p>' }] },
    { ...data, children: { panel: [panel('A', block('a'))] } },
    { ...data, children: { panel: Array(5).fill(panel('A', block('a'))) } },
    { ...data, children: { panel: [panel('A'), panel('B', block('b'))] } },
    { ...data, children: { panel: [{ ...panel('A', block('a')), type: 'section' }, panel('B', block('b'))] } },
    { ...data, children: { panel: [{ ...panel('A', block('a')), content: '<p>x</p>' }, panel('B', block('b'))] } },
  ]) assert.equal(validate(bad), false);
});

test('fixture panels contain valid Code data and preserve original source text', () => {
  assert.deepEqual(fixtures.map(f => f.name), ['request-response']);
  const panels = fixtures[0].data.children.panel;
  assert.deepEqual(panels.map(p => p.label), ['Request', 'Response']);
  const children = panels.flatMap(p => p.children.content);
  assert.deepEqual(children.map(c => c.source), ['GET /events?limit=2', '{ "events": ["evt_01", "evt_02"], "next_cursor": "sample_2" }']);
  for (const child of children) {
    assert.equal(child.type, 'code');
    assert.equal(child.language, 'plaintext');
    assert.equal(validateCode(child), true, JSON.stringify(validateCode.errors));
  }
});

test('fixture shell, initial selection and unique paired IDs persist across placements', () => {
  for (const f of fixtures) {
    const outputs = [1, 2].map(n => render(f.data, { n, renderChild: () => trustedHtml('<em>prepared</em>') }));
    const ids = outputs.flatMap(html => [...html.matchAll(/\bid="([^"]+)"/g)].map(m => m[1]));
    assert.equal(ids.length, 8);
    assert.equal(new Set(ids).size, 8);
    for (const [index, html] of outputs.entries()) {
      const n = index + 1;
      assert.ok(html.startsWith('<div class="wlg-tabs" data-wlg-tabs><div class="wlg-tabs__list wlg-glass" data-glass-fx role="tablist" aria-label="Example output">'));
      assert.match(html, /role="tab" aria-selected="true"[^>]*>Request<\/button>/);
      assert.match(html, /role="tab" aria-selected="false"[^>]*tabindex="-1">Response<\/button>/);
      for (const i of [1, 2]) {
        assert.ok(html.includes(`id="wlg-tabs-${n}-tab-${i}"`));
        assert.ok(html.includes(`aria-controls="wlg-tabs-${n}-panel-${i}"`));
        assert.ok(html.includes(`id="wlg-tabs-${n}-panel-${i}" role="tabpanel" aria-labelledby="wlg-tabs-${n}-tab-${i}"`));
      }
      assert.equal(html.split('<em>prepared</em>').length - 1, 2);
    }
  }
});

test('hostile labels escape while branded prepared child HTML crosses the rendering boundary verbatim', () => {
  const hostile = '<script>alert("x")</script>&\'"';
  const markup = trustedHtml('<p onclick="x()">& <b>raw</b></p>');
  const input = { type: 'tabs', label: hostile, children: { panel: [panel(hostile, block('a')), panel(hostile + '2', block('b'))] } };
  const html = render(input, { n: 3, renderChild: () => markup });
  assert.doesNotMatch(html.split(markup).join(''), /<script>/);
  assert.ok(html.includes('aria-label="&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;&amp;&#39;&quot;"'));
  assert.equal(html.split(markup).length - 1, 2);
});

test('closed schema rejects extra fields and preserves cardinality', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/tabs.schema.json');
  assert.deepEqual(schema.required, ['type', 'label', 'children']);
  assert.equal(schema.additionalProperties, false);
  const children = schema.properties.children;
  assert.equal(children.additionalProperties, false);
  assert.deepEqual([children.properties.panel.minItems, children.properties.panel.maxItems], [2, 4]);
  assert.equal(children.properties.panel.items.additionalProperties, false);
  assert.equal(validate({ ...data, extra: true }), false);
  assert.equal(validate({ ...data, children: { ...data.children, extra: true } }), false);
});

test('runtime dependencies and branded render boundary remain explicit', () => {
  const scan = src => [...src.replace(/^\s*\/\/.*$/gm, '').matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map(m => [Boolean(m[1]), m[2]]);
  assert.deepEqual(scan(source), [[false, '../../util.mts'], [true, '../../util.mts'], [true, '../../tree.mts'], [true, './tabs.contract.mts']]);
  assert.deepEqual(scan(contractSource), [[false, '@sinclair/typebox'], [true, '@sinclair/typebox'], [true, '../../tree.mts']]);
  assert.match(source, /renderChild:\s*\(node:\s*Node\)\s*=>\s*TrustedHtml/);
  for (const code of [source, contractSource]) assert.doesNotMatch(code, /\bimport\s*\(|\brequire\s*\(|['"]node:|\breadFileSync\b|\bfetch\s*\(|tools\/|design\//);
  assert.doesNotMatch(source, /\btypebox\b|\bfs\b/);
});
