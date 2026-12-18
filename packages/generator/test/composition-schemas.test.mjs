import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { loadRegistry, catalogOf } from '../../ui/registry.mts';
import { compositionSchemas } from '../composition-schemas.mjs';

const registry = loadRegistry();
const strip = (value) => {
  if (Array.isArray(value)) return value.map(strip);
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).filter(([k]) => k !== 'description').map(([k, v]) => [k, strip(v)]));
  return value;
};

test('wire schemas preserve snapshot structure and derive reference guidance', () => {
  const schemas = compositionSchemas(registry);
  for (const name of ['page', 'section']) {
    const snapshot = JSON.parse(readFileSync(new URL(`../schemas/${name}.schema.json`, import.meta.url)));
    assert.deepEqual(strip(schemas[name]), strip(snapshot));
    assert.equal(JSON.stringify(strip(schemas[name])), JSON.stringify(strip(snapshot)), 'keyword and branch ordering');
  }
  assert.equal(schemas.page.properties.components.description, "Ordered references, relative to the manifest's directory, using '/' separators, to a code, comparison, diagram, modal, note, section, table or tabs.");
  assert.equal(schemas.section.description, "PROVISIONAL. A flat, titled section of a document: a heading (level 2-4) and an ordered, non-empty content array of small typed blocks (paragraph, list) or a local reference to a code, comparison, diagram, modal, note, table or tabs. Plain text only, never HTML. Sections do not nest and have no size cap on purpose (open questions, see docs/generation.md). Shape only: heading order, reference targets and link targets are checked as composition.");
  assert.equal(schemas.section.properties.content.items.$ref, '#/definitions/block');
  assert.equal(schemas.section.definitions.block.oneOf[2].properties.ref.description, "Local path, relative to the manifest's directory, to a code, comparison, diagram, modal, note, table or tabs.");
});

test('catalog changes affect slot limits, inline branches and file guidance deterministically', () => {
  const catalog = new Map(catalogOf(registry));
  const document = catalog.get('document');
  catalog.set('document', { ...document, slots: { ...document.slots, content: { ...document.slots.content, min: 0, max: 4, accepts: ['overlay'] } } });
  const section = catalog.get('section');
  catalog.set('section', { ...section, slots: { ...section.slots, content: { ...section.slots.content, min: 2, max: 3, accepts: ['overlay'] } } });
  const schemas = compositionSchemas(registry, catalog);
  assert.equal(schemas.page.properties.components.minItems, 0);
  assert.equal(schemas.page.properties.components.maxItems, 4);
  assert.equal(schemas.page.properties.components.description, "Ordered references, relative to the manifest's directory, using '/' separators, to a modal.");
  assert.equal(schemas.section.properties.content.minItems, 2);
  assert.equal(schemas.section.properties.content.maxItems, 3);
  assert.equal(schemas.section.definitions.block.oneOf.length, 1);
  assert.equal(schemas.section.definitions.block.oneOf[0].properties.ref.description, "Local path, relative to the manifest's directory, to a modal.");
  assert.deepEqual(schemas, compositionSchemas(registry, catalog));
});
