import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from './select.mts';
import { SelectSchema } from './select.contract.mts';
import { fixtures as typedFixtures } from './select.fixtures.mts';
import validate from '../../../../packages/generator/validators/select.mjs';

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');
const fixtures = JSON.parse(read('./select.fixtures.json'));
const schema = JSON.parse(read('./select.schema.json'));
const source = read('./select.mts');
const contractSource = read('./select.contract.mts');
const normalize = (html) => html.replace(/>\s+</g, '><').trim();

// Compare only the select element from board 01, not its open-contract label wrapper.
test('every fixture matches the board 01 select element, normalizing only inter-tag whitespace', () => {
  const expected = { 'page-size': '<select class="wlg-select" name="limit"><option>1</option><option selected>2</option><option>3</option></select>' };
  assert.deepEqual(fixtures.map(f => f.name), Object.keys(expected));
  for (const fixture of fixtures) assert.equal(normalize(render(fixture.data)), normalize(expected[fixture.name]));
});

test('escapes name, value and label including quotes, angle brackets and ampersands', () => {
  const text = '<&"\'';
  assert.equal(render({name: text, options: [{value: text, label: text, selected: true}]}), '<select class="wlg-select" name="&lt;&amp;&quot;&#39;"><option value="&lt;&amp;&quot;&#39;" selected>&lt;&amp;&quot;&#39;</option></select>');
});

test('optional values and selection match the native board controls', () => {
  assert.equal(render({name:'border-variant', options:[{value:'none',label:'None (default, attribute absent)',selected:true},{value:'rgb',label:'RGB'},{value:'circle',label:'Circle accent'}]}), '<select class="wlg-select" name="border-variant"><option value="none" selected>None (default, attribute absent)</option><option value="rgb">RGB</option><option value="circle">Circle accent</option></select>');
  assert.equal(render({name:'x', options:[{label:'A',selected:false},{label:'B',value:''}]}), '<select class="wlg-select" name="x"><option>A</option><option value="">B</option></select>');
});

test('schema retains identity, required fields, closure and open contract points', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/select.schema.json');
  assert.deepEqual(schema.required, ['type','name','options']);
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.properties.options.items.required, ['label']);
  assert.equal(schema.properties.options.items.additionalProperties, false);
  for (const point of ['Label wrappers', 'Multiple selection', 'Option groups']) assert.ok(schema.description.includes(point));
});

test('generated validator accepts fixtures and rejects extra fields', () => {
  for (const fixture of fixtures) {
    assert.equal(validate(fixture.data), true, fixture.name);
    assert.equal(validate({...fixture.data, extra: true}), false);
    assert.equal(validate({...fixture.data, options: [{label:'x', extra:true}]}), false);
  }
});

const importsOf = (src) => [...src.replace(/^\s*\/\/.*$/gm, '').matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map(m => [Boolean(m[1]), m[2]]);

test('the module imports at runtime only the relative ../../util.mts (plus the type-only ./select.contract.mts): no typebox, no node: modules, no fs, no network, nothing from tools/ or design/', () => {
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual(importsOf(source), [[false, '../../util.mts'], [true, './select.contract.mts']]);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|typebox|\bfs\b|readFileSync|\bfetch\(|tools\/|design\//);
});

test('select.contract.mts imports only @sinclair/typebox (its Static import is type-only)', () => {
  const code = contractSource.replace(/^\s*\/\/.*$/gm, '');
  assert.deepEqual(importsOf(contractSource), [[false, '@sinclair/typebox'], [true, '@sinclair/typebox']]);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|readFileSync|\bfetch\(|tools\/|design\//);
});

test('contract: the committed select.schema.json equals the schema derived now from select.contract.mts', () => {
  assert.deepEqual(schema, JSON.parse(JSON.stringify(SelectSchema)));
  assert.equal(schema.properties.type.const, 'select');
  assert.equal(schema.properties.type.type, undefined, 'bare const');
});

test('fixtures: select.fixtures.json equals the exports of select.fixtures.mts', () => {
  assert.deepEqual(fixtures, JSON.parse(JSON.stringify(typedFixtures)));
});

test('hostile option attributes and labels are escaped regardless of placement context', () => {
  for (const [raw, escaped] of [
    ['"quoted"', '&quot;quoted&quot;'], ["it's", 'it&#39;s'], ['<b>', '&lt;b&gt;'], ['>', '&gt;'],
    ['&amp;', '&amp;amp;'], ['</script>', '&lt;/script&gt;'], [`<&"'>/script>`, '&lt;&amp;&quot;&#39;&gt;/script&gt;'],
  ]) {
    const data = { type: 'select', name: raw, options: [{ label: raw, value: raw, selected: true }, { label: raw }, { label: 'x', value: '' }] };
    const expected = `<select class="wlg-select" name="${escaped}"><option value="${escaped}" selected>${escaped}</option><option>${escaped}</option><option value="">x</option></select>`;
    for (const ctx of [undefined, { n: 1 }, { n: 2 }]) assert.equal(render(data, ctx), expected);
  }
});

