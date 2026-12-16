import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogOf, loadRegistry } from './registry.mts';
import { BUILTIN_COMPONENTS, catalogFrom, validateTree } from './tree.mts';

const node = (type, children) => children === undefined ? { type } : { type, children };
const document = (...content) => node('document', { content });
const section = (...content) => node('section', { content });
const modal = (...body) => node('modal', { body });
const blocks = (accepts, bounds) => ({ accepts, content: 'blocks', ...bounds });
const real = catalogOf(loadRegistry());
const synthetic = catalogFrom([
  { name: 'leaf', category: 'block' },
  { name: 'branch', category: 'block', slots: { items: blocks(['block']) } },
  { name: 'widget', category: 'block', slots: { markup: { content: 'trusted-html', accepts: [], min: 1 } } },
  { name: 'control' },
]);
const signatures = (issues) => issues.map(({ path, code }) => [path, code]);
const top = '/children/content/0';

test('tree module has only a type dependency on manifest metadata', () => {
  const source = readFileSync(new URL('./tree.mts', import.meta.url), 'utf8');
  const withoutTypes = source.replace(/^import\s+type\s+\{[^}]*\}\s+from\s+['"]\.\/manifest\.mts['"];?\s*$/gm, '');
  assert.doesNotMatch(withoutTypes, /\bimport\b|\brequire\s*\(|['"](?:node:|fs['"]|[^'"]*registry\.(?:mjs|mts)['"])/);
  assert.doesNotMatch(withoutTypes, /\bfrom\s*['"]/);
});

test('catalogs include temporary built-ins and reject shadowing them', () => {
  assert.deepEqual([...catalogFrom([])], [...BUILTIN_COMPONENTS]);
  assert.deepEqual([...BUILTIN_COMPONENTS.keys()], ['document', 'section', 'tab-panel', 'paragraph', 'list']);
  for (const type of ['paragraph', 'list']) {
    assert.deepEqual(real.get(type), { category: 'block', slots: {} });
  }
  assert.throws(() => catalogFrom([{ name: 'document', category: 'root' }]), {
    message: 'Component "document" collides with a built-in component.',
  });
  assert.deepEqual([...catalogFrom([{ name: 'leaf', category: 'block' }], new Map())], [
    ['leaf', { category: 'block', slots: {} }],
  ]);
});

test('registry document metadata overrides only its temporary builtin', () => {
  const definition = { name: 'document', category: 'root', slots: { content: blocks(['block'], { min: 2 }) } };
  const registry = { components: new Map([['document', definition]]) };
  const catalog = catalogOf(registry);
  assert.deepEqual(catalog.get('document'), { category: 'root', slots: definition.slots });
  assert.deepEqual(signatures(validateTree(document(node('paragraph')), catalog)), [['/children/content', 'slot-min']]);
  assert.deepEqual(validateTree(document(node('paragraph')), catalogFrom([])), []);
  registry.components.set('document', { name: 'document', category: 'block' });
  assert.throws(() => catalogOf(registry), { message: 'Component "document" collides with a built-in component.' });
  registry.components.set('document', definition);
  registry.components.set('section', { name: 'section', category: 'container' });
  assert.throws(() => catalogOf(registry), { message: 'Component "section" collides with a built-in component.' });
});

test('real document structure is valid without contract props', () => {
  assert.deepEqual(validateTree(document(section(node('note'), node('code'), node('table'), modal(node('form')))), real), []);
});

test('exactly one root is required, at the top', () => {
  for (const [catalog, leaf] of [[real, 'note'], [synthetic, 'leaf']]) {
    assert.deepEqual(signatures(validateTree(node(leaf), catalog)), [['', 'root-required']]);
    assert.deepEqual(signatures(validateTree(document(document(node(leaf))), catalog)), [
      [top, 'category-not-accepted'], [top, 'root-nested'],
    ]);
    assert.deepEqual(signatures(validateTree([document(node(leaf)), document(node(leaf))], catalog)), [
      ['', 'children-shape'], ['', 'root-required'],
    ]);
  }
});

test('unknown and uncategorized types are not tree components', () => {
  assert.deepEqual(validateTree(document(node('missing')), synthetic), [
    { path: top, code: 'unknown-type', message: 'Unknown component type "missing".' },
  ]);
  for (const [catalog, types] of [[synthetic, ['control']], [real, ['select', 'page-index', 'dock']]]) {
    for (const type of types) {
      assert.deepEqual(validateTree(document(node(type)), catalog), [
        { path: top, code: 'unknown-type', message: `Unknown component type "${type}".` },
      ]);
    }
  }
});

test('unknown slots have escaped JSON Pointer paths', () => {
  for (const [catalog, leaf] of [[real, 'note'], [synthetic, 'leaf']]) {
    assert.deepEqual(validateTree(document(node(leaf, { 'x/y~z': [] })), catalog), [
      { path: `${top}/children/x~1y~0z`, code: 'unknown-slot', message: `Unknown slot "x/y~z" on "${leaf}".` },
    ]);
  }
});

test('non-block slots cannot occur under children, even with an empty array', () => {
  for (const [catalog, component, slot] of [[synthetic, 'widget', 'markup'], [real, 'table', 'cells']]) {
    assert.deepEqual(validateTree(document(node(component)), catalog), []);
    assert.deepEqual(signatures(validateTree(document(node(component, { [slot]: [] })), catalog)), [
      [`${top}/children/${slot}`, 'slot-not-blocks'],
    ]);
  }
});

test('slot categories keep sections flat, overlays unnested, and forms in modal bodies', () => {
  for (const [parent, slot, child, category, accepts] of [
    ['section', 'content', node('form'), 'form-content', 'block, overlay'],
    ['section', 'content', section(node('note')), 'container', 'block, overlay'],
    ['modal', 'body', modal(node('form')), 'overlay', 'form-content'],
  ]) {
    assert.deepEqual(validateTree(document(node(parent, { [slot]: [child] })), real), [{
      path: `${top}/children/${slot}/0`, code: 'category-not-accepted',
      message: `"${child.type}" (${category}) is not accepted in ${parent}.${slot}; accepted: ${accepts}.`,
    }]);
  }
  assert.deepEqual(validateTree(document(modal(node('note'))), real), [{
    path: `${top}/children/body/0`, code: 'category-not-accepted',
    message: '"note" (block) is not accepted in modal.body; accepted: form-content.',
  }]);
  assert.deepEqual(signatures(validateTree(document(node('branch', { items: [section(node('leaf'))] })), synthetic)), [
    [`${top}/children/items/0`, 'category-not-accepted'],
  ]);
});

test('tabs require panels only, and panels require blocks and cannot appear elsewhere', () => {
  const panel = (...content) => node('tab-panel', { content });
  const tabs = (...items) => node('tabs', { panel: items });
  assert.deepEqual(validateTree(document(tabs(panel(node('code')), panel(node('note')))), real), []);
  assert.ok(signatures(validateTree(document(tabs(panel(), panel(node('code')))), real)).some(([, code]) => code === 'slot-min'));
  assert.ok(signatures(validateTree(document(panel(node('code'))), real)).some(([, code]) => code === 'type-not-accepted'));
  assert.ok(signatures(validateTree(document(tabs(section(node('code')), panel(node('code')))), real)).some(([, code]) => code === 'type-not-accepted'));
  assert.ok(signatures(validateTree(document(tabs(node('code'), panel(node('code')))), real)).some(([, code]) => code === 'category-not-accepted'));
});

test('disclosure body requires exactly one block', () => {
  const disclosure = (...body) => node('disclosure', { body });
  assert.deepEqual(validateTree(document(disclosure(node('paragraph'))), real), []);
  assert.deepEqual(signatures(validateTree(document(disclosure()), real)), [[`${top}/children/body`, 'slot-min']]);
  assert.deepEqual(signatures(validateTree(document(disclosure(node('paragraph'), node('note'))), real)), [[`${top}/children/body`, 'slot-max']]);
  assert.deepEqual(signatures(validateTree(document(disclosure(node('form'))), real)), [[`${top}/children/body/0`, 'category-not-accepted']]);
});

test('modal body requires the concrete form even for another form-content component', () => {
  const catalog = new Map(real);
  catalog.set('other-form', { category: 'form-content', slots: {} });
  assert.deepEqual(validateTree(document(modal(node('other-form'))), catalog), [{
    path: `${top}/children/body/0`, code: 'type-not-accepted',
    message: '"other-form" is not accepted in modal.body; required type: "form".',
  }]);
  assert.deepEqual(validateTree(document(modal(node('form'))), catalog), []);
});

test('child cardinality counts missing slots as zero and includes exact bounds', () => {
  assert.deepEqual(signatures(validateTree(document(node('modal')), real)), [[`${top}/children/body`, 'slot-min']]);
  assert.deepEqual(signatures(validateTree(document(modal()), real)), [[`${top}/children/body`, 'slot-min']]);
  assert.deepEqual(validateTree(document(modal(node('form'), node('form'))), real), [{
    path: `${top}/children/body`, code: 'slot-max', message: 'modal.body allows at most 1 child node(s); found 2.',
  }]);
  assert.deepEqual(signatures(validateTree(document(node('section')), real)), [[`${top}/children/content`, 'slot-min']]);
  assert.deepEqual(signatures(validateTree(document(), synthetic)), [['/children/content', 'slot-min']]);
});

test('depth defaults to four, counts root at zero and is configurable', () => {
  const branch = (child) => node('branch', { items: [child] });
  const depth4 = document(branch(branch(branch(node('leaf')))));
  const depth5 = document(branch(branch(branch(branch(node('leaf'))))));
  assert.deepEqual(validateTree(depth4, synthetic), []);
  assert.deepEqual(signatures(validateTree(depth5, synthetic)), [[top + '/children/items/0'.repeat(4), 'max-depth']]);
  assert.deepEqual(validateTree(depth5, synthetic, { maxDepth: 5 }), []);
  assert.deepEqual(signatures(validateTree(document(node('note')), real, { maxDepth: 0 })), [[top, 'max-depth']]);
});

test('malformed nodes, children records and slot arrays are reported without throwing', () => {
  for (const value of [null, false, 1, 'document', [], {}, { type: null }]) {
    assert.deepEqual(signatures(validateTree(value, real)), [['', 'children-shape'], ['', 'root-required']]);
  }
  for (const children of [null, false, [], 'invalid']) {
    assert.ok(signatures(validateTree(node('document', children), real)).some(([path, code]) => path === '/children' && code === 'children-shape'));
  }
  assert.deepEqual(signatures(validateTree(node('document', { content: {} }), real)), [
    ['/children/content', 'children-shape'], ['/children/content', 'slot-min'],
  ]);
  assert.deepEqual(signatures(validateTree(document(null, [], {}, { type: 7 }, 'note'), real)),
    Array.from({ length: 5 }, (_, i) => [`/children/content/${i}`, 'children-shape']));
});

test('cycles are detected per ancestor path; reusable frozen nodes are allowed', () => {
  const branch = node('branch', { items: [] });
  branch.children.items.push(branch);
  assert.deepEqual(signatures(validateTree(document(branch), synthetic)), [[`${top}/children/items/0`, 'cycle']]);
  const freeze = (value) => {
    if (value && typeof value === 'object') { Object.values(value).forEach(freeze); Object.freeze(value); }
    return value;
  };
  const shared = node('note');
  const tree = freeze(document(section(shared, shared)));
  assert.deepEqual(validateTree(tree, real), []);
});

test('props hook sees each node and its pointer once and surfaces its messages', () => {
  const form = node('form');
  const overlay = modal(form);
  const tree = document(overlay);
  const seen = [];
  const issues = validateTree(tree, real, { validateProps(value, path) {
    seen.push([value, path]);
    return value === form ? ['Missing field', 'Missing label'] : [];
  } });
  const formPath = `${top}/children/body/0`;
  assert.deepEqual(seen, [[tree, ''], [overlay, top], [form, formPath]]);
  assert.deepEqual(issues, ['Missing field', 'Missing label'].map(message => ({ path: formPath, code: 'props', message })));
});

test('issues across branches and at the same pointer are sorted by path then code', () => {
  const nested = document(node('note'));
  const tree = document(node('modal', { z: [], body: [nested, node('missing')] }), node('section'));
  const expected = [
    [`${top}/children/body`, 'slot-max'],
    [`${top}/children/body/0`, 'category-not-accepted'],
    [`${top}/children/body/0`, 'root-nested'],
    [`${top}/children/body/1`, 'unknown-type'],
    [`${top}/children/z`, 'unknown-slot'],
    ['/children/content/1/children/content', 'slot-min'],
  ];
  assert.deepEqual(signatures(validateTree(tree, real)), expected);
  assert.deepEqual(validateTree(tree, real), validateTree(tree, real));
});
