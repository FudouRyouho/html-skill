import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { FormSchema } from './form.contract.mts';

const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');
const schema = JSON.parse(read('./form.schema.json'));

test('committed schema equals the derived Form contract', () => {
  assert.deepEqual(schema, JSON.parse(JSON.stringify(FormSchema)));
});

test('Form and its field are closed objects with required properties', () => {
  assert.equal(schema.type, 'object');
  assert.equal(schema.additionalProperties, false);
  assert.deepEqual(schema.required, ['type', 'field']);
  assert.deepEqual(schema.properties.type, { const: 'form' });
  const { field } = schema.properties;
  assert.equal(field.type, 'object');
  assert.equal(field.additionalProperties, false);
  assert.deepEqual(field.required, ['label']);
});

test('contract imports only @sinclair/typebox', () => {
  const code = read('./form.contract.mts').replace(/^\s*\/\/.*$/gm, '');
  const imports = [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map(m => [Boolean(m[1]), m[2]]);
  assert.deepEqual(imports, [[false, '@sinclair/typebox'], [true, '@sinclair/typebox']]);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\s*\(|node:|readFileSync|\bfetch\s*\(|tools\/|design\//);
});
