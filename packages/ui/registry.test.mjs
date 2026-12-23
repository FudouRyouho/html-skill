import test from 'node:test';
import assert from 'node:assert/strict';
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { isBuiltin } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadRegistry } from './registry.mts';
import { checkManifest } from './manifest.mts';

const ui = import.meta.dirname;
const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');

test('the synchronous registry loads exactly one valid .mts manifest per component folder', () => {
  const root = join(ui, 'components');
  const names = readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).map((e) => e.name).sort();
  const registry = loadRegistry();
  assert.deepEqual(registry.names, names);
  assert.deepEqual([...registry.components.keys()], names);
  for (const name of names) {
    assert.equal(registry.dir(name), join(root, name));
    assert.deepEqual(readdirSync(registry.dir(name)).filter((file) => file.endsWith('.manifest.mts')), [`${name}.manifest.mts`]);
    assert.equal(registry.path(name, `./${name}.manifest.mts`), join(root, name, `${name}.manifest.mts`));
    assert.equal(registry.components.get(name).name, name);
  }
});

test('the registry reports all invalid component folders and references in one error', (t) => {
  const root = mkdtempSync(join(tmpdir(), 'wlg-ui-registry-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const components = join(root, 'components');
  for (const name of ['code', 'dock', 'empty']) mkdirSync(join(components, name), { recursive: true });
  copyFileSync(join(ui, 'manifest.mts'), join(root, 'manifest.mts'));
  for (const file of readdirSync(join(ui, 'components', 'code'))) {
    if (file !== 'code.css') copyFileSync(join(ui, 'components', 'code', file), join(components, 'code', file));
  }
  copyFileSync(join(ui, 'components', 'dock', 'dock.css'), join(components, 'dock', 'dock.css'));
  copyFileSync(join(ui, 'components', 'dock', 'dock.js'), join(components, 'dock', 'dock.js'));
  const dock = read('./components/dock/dock.manifest.mts');
  writeFileSync(join(components, 'dock', 'dock.manifest.mts'), dock
    .replace(/name: ['"]dock['"]/, "name: 'code'")
    .replace('pageBlock: false', "pageBlock: { type: 'dock' }, category: 'block', uses: ['unknown']"));
  copyFileSync(join(components, 'code', 'code.manifest.mts'), join(components, 'dock', 'code.manifest.mts'));
  assert.throws(() => loadRegistry(components), {
    message: [
      'Invalid UI registry:',
      '- code: css references missing file ./code.css',
      '- dock: unexpected manifest code.manifest.mts (expected dock.manifest.mts)',
      '- dock: manifest name "code" does not match the folder name',
      '- dock: pageBlock requires kind block, a renderer and a contract schema file',
      '- dock: duplicate manifest name "code" (also in code)',
      '- empty: missing manifest empty.manifest.mts',
      '- dock: unknown uses entry "unknown"',
    ].join('\n'),
  });
});

test('page blocks are the types accepted for composition references', () => {
  const page = JSON.parse(read('../generator/schemas/page.schema.json'));
  const section = JSON.parse(read('../generator/schemas/section.schema.json'));
  assert.deepEqual(page.properties.components.items, { type: 'string', minLength: 1 });
  const blockRef = section.properties.content.items.$ref;
  const block = blockRef.slice(2).split('/').reduce((schema, key) => schema[key], section);
  const reference = block.oneOf.find((item) => item.required.includes('ref'));
  const described = reference.properties.ref.description.match(/to a (.+)\.$/)[1].split(/, | or /);
  // Composition schemas only validate reference shape; the section description omits the newer
  // Comparison type. Since the pipeline derives its validator dispatch from the registry (generator step 1), the registry's
  // page blocks ARE the accepted set: packages/generator/test/pipeline-registry.test.mjs proves acceptance through the CLI, and this test pins that
  // the pipeline no longer keeps a second list and that every documented reference type is a registered block.
  const blocks = loadRegistry().pageBlocks();
  const pipeline = read('../generator/pipeline.mjs');
  assert.match(pipeline, /loadRegistry|pageBlocks\(/, 'the pipeline derives its dispatch from the registry');
  assert.match(pipeline, /validators\.byType\.get\(/, 'the validator is selected from the registry-built map');
  assert.doesNotMatch(pipeline, /component\?\.type === "(?:code|table|comparison|diagram|note)"/, 'no hand-written per-block dispatch remains (form, section and modal keep their composition rules)');
  for (const type of described) assert.ok(blocks.includes(type), `documented section reference: ${type}`);
  assert.ok(!blocks.includes(section.properties.type.const), 'a section is not a page block');
  assert.deepEqual(blocks, [...blocks].sort());
});

test('composition metadata describes the current components and contracts', () => {
  const registry = loadRegistry();
  const categories = {
    block: ['code', 'comparison', 'diagram', 'disclosure', 'note', 'table', 'tabs'],
    overlay: ['modal'],
    'form-content': ['form'],
    root: ['document'], container: [], inline: [],
  };
  for (const [category, names] of Object.entries(categories)) {
    assert.deepEqual(registry.byCategory(category), names);
    for (const name of names) assert.equal(registry.categoryOf(name), category);
  }
  const tabs = JSON.parse(read('./components/tabs/tabs.schema.json')).properties.children.properties.panel;
  const slots = {
    document: { content: { accepts: ['container', 'block', 'overlay'], content: 'blocks', min: 1 } },
    comparison: { cells: { accepts: [], content: 'inline' } },
    disclosure: { body: { accepts: ['block'], content: 'blocks', min: 1, max: 1 } },
    modal: { body: { accepts: ['form-content'], content: 'blocks', min: 1, max: 1 } },
    table: { cells: { accepts: [], content: 'inline' } },
    tabs: { panel: { accepts: ['container'], content: 'blocks', min: tabs.minItems, max: tabs.maxItems } },
  };
  for (const name of registry.names) {
    const { pageBlock } = registry.components.get(name);
    const category = registry.categoryOf(name);
    if (pageBlock) assert.ok(category === 'block' || category === 'overlay', name);
    if (!Object.values(categories).some((names) => names.includes(name))) assert.equal(category, undefined, name);
    const declared = registry.slotsOf(name);
    assert.deepEqual(declared && Object.fromEntries(Object.entries(declared).map(([key, { note, ...slot }]) => [key, slot])), slots[name], name);
  }
  const document = registry.components.get('document');
  assert.equal(document.kind, 'ui-only');
  assert.equal(document.pageBlock, false);
  assert.equal(document.renderer, 'document.mts');
  assert.equal(document.contract, undefined);
  assert.ok(!registry.pageBlocks().includes('document'));
  assert.equal(registry.categoryOf('unknown'), undefined);
  assert.equal(registry.slotsOf('unknown'), undefined);
});

test('host service needs are metadata only and preserve renderer and pageBlock declarations', () => {
  const registry = loadRegistry();
  const expected = { code: 'highlight', diagram: 'diagram-svg', table: 'inline-runs', comparison: 'inline-runs' };
  for (const name of registry.names) {
    const manifest = registry.components.get(name);
    assert.deepEqual(manifest.needs, expected[name] ? [expected[name]] : undefined, name);
    if (expected[name]) {
      assert.equal(manifest.renderer, `./${name}.mts`);
      assert.deepEqual(manifest.pageBlock, { type: name });
    }
  }
});

for (const [label, needs, message] of [
  ['unknown', ['number'], 'needs must contain only recognized host services'],
  ['duplicate', ['highlight', 'highlight'], 'needs must not contain duplicates'],
  ['non-array', 'highlight', 'needs must be an array of recognized host services'],
]) {
  test(`host service needs reject ${label}`, (t) => {
    assert.throws(() => loadRegistry(compositionFixture(t, { needs })), { message: `Invalid UI registry:\n- sample: ${message}` });
  });
}

test('host service needs allow absent and empty lists', (t) => {
  for (const metadata of [{}, { needs: [] }]) {
    assert.deepEqual(loadRegistry(compositionFixture(t, metadata)).components.get('sample').needs, metadata.needs);
  }
});

const textSlot = { accepts: [], content: 'text' };
const compositionCases = [
  ['bad category', { category: 'widget' }, 'category must be one of root, container, block, inline, overlay, form-content'],
  ['missing pageBlock category', { pageBlock: { type: 'sample' } }, 'pageBlock requires category block or overlay'],
  ['reserved pageBlock category', { category: 'inline', pageBlock: { type: 'sample' } }, 'pageBlock requires category block or overlay'],
  ['slots without category', { slots: { body: textSlot } }, 'slots require a category'],
  ['malformed slots', { category: 'block', slots: [] }, 'slots must be a record'],
  ['empty slot name', { category: 'block', slots: { '': textSlot } }, 'slot names must be non-empty strings'],
  ['malformed slot', { category: 'block', slots: { body: null } }, 'slot "body" must be an object'],
  ['bad content kind', { category: 'block', slots: { body: { ...textSlot, content: 'raw' } } }, 'slot "body" content must be blocks, inline, text or trusted-html'],
  ['bad accepts category', { category: 'block', slots: { body: { accepts: ['widget'], content: 'blocks' } } }, 'slot "body" accepts must be an array of valid categories'],
  ['blocks without accepted categories', { category: 'block', slots: { body: { ...textSlot, content: 'blocks' } } }, 'slot "body" blocks content requires non-empty accepts'],
  ...['inline', 'text', 'trusted-html'].map((content) => [
    `${content} with accepted categories`, { category: 'block', slots: { body: { accepts: ['block'], content } } },
    `slot "body" ${content} content requires empty accepts`,
  ]),
  ['inverted bounds', { category: 'block', slots: { body: { ...textSlot, min: 2, max: 1 } } }, 'slot "body" min must be less than or equal to max'],
  ['negative minimum', { category: 'block', slots: { body: { ...textSlot, min: -1 } } }, 'slot "body" min must be a non-negative integer'],
  ['negative maximum', { category: 'block', slots: { body: { ...textSlot, max: -1 } } }, 'slot "body" max must be a non-negative integer'],
];

function compositionFixture(t, metadata) {
  const root = mkdtempSync(join(tmpdir(), 'wlg-ui-composition-'));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const dir = join(root, 'sample');
  mkdirSync(dir);
  writeFileSync(join(dir, 'renderer.mts'), '');
  writeFileSync(join(dir, 'schema.json'), '{}');
  writeFileSync(join(dir, 'sample.manifest.mts'), `export default ${JSON.stringify({
    name: 'sample', kind: 'block', pageBlock: false, renderer: './renderer.mts',
    contract: { module: './renderer.mts', export: 'Schema', schema: './schema.json' }, ...metadata,
  })};`);
  return root;
}

for (const [name, metadata, message] of compositionCases) {
  test(`composition rejects ${name}`, (t) => {
    const root = compositionFixture(t, metadata);
    assert.throws(() => loadRegistry(root), { message: `Invalid UI registry:\n- sample: ${message}` });
  });
}

for (const category of ['root', 'container', 'inline']) {
  test(`composition permits the reserved category ${category} on a non-pageBlock`, (t) => {
    const root = compositionFixture(t, { category, slots: { body: { ...textSlot, max: 0 } } });
    const registry = loadRegistry(root);
    assert.equal(registry.categoryOf('sample'), category);
    assert.deepEqual(registry.slotsOf('sample'), { body: { ...textSlot, max: 0 } });
  });
}

test('manifest definitions are platform-independent and registry dependencies stay tooling-only', () => {
  const manifest = read('./manifest.mts');
  const registry = read('./registry.mts');
  assert.doesNotMatch(manifest, /^\s*import\b(?!\s+type\b)/m);
  assert.doesNotMatch(manifest, /\b(?:import|require)\s*\(/);
  for (const match of registry.matchAll(/^\s*import\s+(?:[^'";]+?\s+from\s+)?['"]([^'"]+)['"]/gm)) {
    assert.ok(['./manifest.mts', './tree.mts'].includes(match[1]) || (match[1].startsWith('node:') && isBuiltin(match[1])), match[1]);
  }
  assert.doesNotMatch(registry, /\bimport\s*\(/);
});

test('a module script embed needs an .mjs clientScript and a named init function, and nothing else may name one', () => {
  const check = (extra) => checkManifest({ name: 'x', kind: 'contract-only', pageBlock: false, clientScript: './x.mjs', ...extra }, '/components/x', () => true);
  assert.deepEqual(check({ clientScriptEmbed: 'module', clientInit: 'initX' }), []);
  assert.match(check({ clientScriptEmbed: 'module' }).join(), /requires clientInit/);
  assert.match(check({ clientScriptEmbed: 'module', clientInit: 'not a name' }).join(), /requires clientInit/);
  assert.match(check({ clientScriptEmbed: 'module', clientInit: 'initX', clientScript: './x.js' }).join(), /\.mjs file/);
  assert.match(check({ clientInit: 'initX' }).join(), /only valid with clientScriptEmbed module/);
  assert.match(check({ clientScriptEmbed: 'verbatim', clientInit: 'initX' }).join(), /only valid with clientScriptEmbed module/);
  assert.match(check({ clientScriptEmbed: 'classic' }).join(), /must be one of/);
  assert.deepEqual(check({ clientScriptEmbed: 'verbatim' }), []);
});
