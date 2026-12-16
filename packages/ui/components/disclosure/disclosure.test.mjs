import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from './disclosure.mts';
import { escape } from '../../util.mts';
import { DisclosureSchema } from './disclosure.contract.mts';
import { fixtures as typedFixtures } from './disclosure.fixtures.mts';
import { validate } from '../../../../packages/generator/validators/disclosure.mjs';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const fixtures = JSON.parse(read('./disclosure.fixtures.json'));
const schema = JSON.parse(read('./disclosure.schema.json'));
const source = read('./disclosure.mts');
const contractSource = read('./disclosure.contract.mts');

// Expected HTML for the local cursor-expiry fixture.
const expectedDetails = '<details class="wlg-disclosure"><summary>Why does the cursor expire?</summary><div class="wlg-disclosure__body"><p>A cursor encodes the query that produced it, so it is only valid for that query.</p></div></details>';
const normalize = (html) => html.replace(/\s+/g, ' ').trim();

test('structural body is passed to the host rendering boundary and legacy HTML is rejected', () => {
  const child = { type: 'paragraph', text: '<b>text</b>' };
  const data = { type: 'disclosure', summary: 's', children: { body: [child] } };
  assert.equal(validate(data), true);
  assert.equal(validate({ type: 'disclosure', summary: 's', body: '<p>x</p>' }), false);
  for (const body of [[], [child, child], [{}], [{ type: 1 }]]) assert.equal(validate({ ...data, children: { body } }), false);
  assert.equal(validate({ ...data, children: { body: [child], extra: true } }), false);
  let seen;
  assert.match(render(data, { renderChild(value) { seen = value; return '<p>prepared</p>'; } }), /<p>prepared<\/p>/);
  assert.equal(seen, child);
});

test('every fixture renders the complete disclosure details element, normalizing only whitespace', () => {
  assert.deepEqual(fixtures.map((f) => f.name), ['cursor-expiry']);
  for (const f of fixtures) assert.equal(normalize(render(f.data, { renderChild: node => `<p>${escape(node.text)}</p>` })), normalize(expectedDetails), f.name);
});

test('summary is escaped and trusted body HTML is inserted verbatim', () => {
  const body = '<p class="x">A & B</p><script>example()</script>';
  assert.equal(render({type: 'disclosure', summary: '<b>&"\'', children: { body: [{ type: 'paragraph' }] }}, { renderChild: () => body }), `<details class="wlg-disclosure"><summary>&lt;b&gt;&amp;&quot;&#39;</summary><div class="wlg-disclosure__body">${body}</div></details>`);
});

test('schema preserves its closed contract and documents trust and open points', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/disclosure.schema.json');
  assert.deepEqual(schema.required, ['type', 'summary', 'children']);
  assert.equal(schema.additionalProperties, false);
  assert.equal(schema.properties.children.additionalProperties, false);
  assert.match(schema.description, /one block node/);
});

test('generated validator accepts every fixture and rejects an extra field', () => {
  assert.ok(fixtures.length);
  for (const f of fixtures) {
    assert.equal(validate(f.data), true, f.name);
    assert.equal(validate({ ...f.data, extra: true }), false, f.name);
    assert.equal(validate.errors[0].keyword, 'additionalProperties');
  }
});

test('renderer imports only the shared utility and has no forbidden dependencies', () => {
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  const specs = [...code.matchAll(/^\s*import\s+(?!type\b)[^'"]*['"]([^'"]+)['"]/gm)].map((m) => m[1]);
  assert.deepEqual(specs, ['../../util.mts']);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|\bfs\b|readFileSync|\bfetch\(|tools\/|design\//);
});

test('hostile summaries are escaped and hostile bodies are inserted verbatim', () => {
  const hostile = ['<b>&"\'</b>', '<script>x()</script> & "q" \'s\'', '</summary><details>', '\u2028\n\r\0'];
  for (const summary of hostile) for (const body of hostile) {
    const data = { type: 'disclosure', summary, children: { body: [{ type: 'paragraph', text: body }] } };
    const html = render(data, { renderChild: () => body });
    assert.ok(html.includes(`<div class="wlg-disclosure__body">${body}</div>`), 'body verbatim');
    assert.doesNotMatch(html.slice(0, html.indexOf('</summary>')), /<b>|<script>/, 'summary escaped');
  }
});

test('contract: the committed disclosure.schema.json equals the schema derived now from disclosure.contract.mts', () => {
  assert.deepEqual(schema, JSON.parse(JSON.stringify(DisclosureSchema)));
  assert.deepEqual(schema.properties.type, { const: 'disclosure' });
  assert.equal(schema.properties.children.properties.body.minItems, 1);
  assert.equal(schema.properties.children.properties.body.maxItems, 1);
});

test('fixtures: disclosure.fixtures.json equals the exports of disclosure.fixtures.mts', () => {
  assert.deepEqual(fixtures, JSON.parse(JSON.stringify(typedFixtures)));
});

test('dependency rule: disclosure.mts imports at runtime only ../../util.mts (plus type-only ./disclosure.contract.mts); the contract only @sinclair/typebox and type-only ../../util.mts', () => {
  const scan = (src) => [...src.replace(/^\s*\/\/.*$/gm, '').matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map((m) => [Boolean(m[1]), m[2]]);
  assert.deepEqual(scan(source), [[false, '../../util.mts'], [true, '../../util.mts'], [true, '../../tree.mts'], [true, './disclosure.contract.mts']]);
  assert.deepEqual(scan(contractSource), [[false, '@sinclair/typebox'], [true, '@sinclair/typebox'], [true, '../../tree.mts']]);
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  assert.doesNotMatch(code, /import\s*\(|require\(|node:|typebox|readFileSync|fetch\(|tools\/|design\//);
});
