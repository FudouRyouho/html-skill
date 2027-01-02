import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { after, before, test } from 'node:test';
import { loadRegistry } from './registry.mts';
import { builtUiFixture } from './testing/built-ui.mjs';
import { TableSchema } from './components/table/table.contract.mts';
import { ComparisonSchema } from './components/comparison/comparison.contract.mts';
import { render as renderNote } from './components/note/note.mts';

const ui = import.meta.dirname;
const registry = loadRegistry();
const { scratch, dist, build, noStrip, read, run, copy, generatorLayout, cleanup } = builtUiFixture();
const url = (file) => pathToFileURL(file).href;

function files(root) {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    if (entry.isDirectory()) return files(join(root, entry.name)).map((file) => `${entry.name}/${file}`);
    assert.ok(entry.isFile(), entry.name);
    return [entry.name];
  }).sort();
}

before(() => run([build, '--out', dist]));
after(cleanup);

test('dist contains only the registry-derived modules, declarations and byte-identical assets plus the theme resolver', () => {
  const { include } = JSON.parse(read(join(ui, 'tsconfig.build.json')));
  const modules = new Set(include.filter((path) => /^[^/*?]+\.mts$/.test(path)).map((path) => path.replace(/\.mts$/, '.mjs')));
  const assets = new Set(['core.css', 'dialog.js', 'init.js', 'themes/resolve.mjs', 'themes/resolve.d.mts', 'themes/catalog.mjs']);
  for (const m of registry.components.values()) {
    const base = `components/${m.name}/`;
    const names = [`./${m.name}.manifest.mts`, m.renderer, m.contract?.module, m.fixtures?.module];
    for (const name of names.filter(Boolean)) modules.add(base + name.replace(/^\.\//, '').replace(/\.mts$/, '.mjs'));
    for (const name of [m.css, m.clientScript, m.contract?.schema, m.fixtures?.json].filter(Boolean)) {
      assets.add(base + name.replace(/^\.\//, ''));
    }
    // A browser ES module ships its hand-written declarations (a sibling .d.mts).
    if (m.clientScript?.endsWith('.mjs')) assets.add(base + m.clientScript.replace(/^\.\//, '').replace(/\.mjs$/, '.d.mts'));
  }
  const expected = [...modules, ...Array.from(modules, (f) => f.replace(/\.mjs$/, '.d.mts')), ...assets, 'base.css', 'package.json'].sort();
  assert.deepEqual(files(dist), expected);
  for (const asset of assets) assert.deepEqual(readFileSync(join(dist, asset)), readFileSync(join(ui, asset)), asset);
  assert.equal(JSON.parse(read(join(dist, 'package.json'))).version, JSON.parse(read(join(ui, 'package.json'))).version);

  run([noStrip, '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { loadRegistry } from ${JSON.stringify(url(join(dist, 'registry.mjs')))};
    assert.equal(process.features.typescript, false);
    const registry = loadRegistry();
    assert.deepEqual(registry.names, ${JSON.stringify(registry.names)});
    for (const [name, metadata] of ${JSON.stringify([...registry.components].map(([name, { category, slots }]) => [name, { category, slots }]))}) {
      assert.deepEqual(registry.categoryOf(name), metadata.category, name);
      assert.deepEqual(registry.slotsOf(name), metadata.slots, name);
    }
  `]); // loadRegistry checks every declared path is a file.
});

test('check mode accepts an exact tree and rejects missing, changed and extra files without replacing it', () => {
  const copyPath = join(scratch, 'check');
  copy(dist, copyPath);
  run([build, '--check', '--out', copyPath]);
  rmSync(join(copyPath, 'core.css'));
  rmSync(join(copyPath, 'themes/resolve.mjs'));
  writeFileSync(join(copyPath, 'dialog.js'), 'changed');
  writeFileSync(join(copyPath, 'extra.txt'), 'stale');
  writeFileSync(join(copyPath, 'themes/extra.mjs'), 'stale');
  const before = files(copyPath).map((f) => [f, readFileSync(join(copyPath, f))]);
  run([build, '--check', '--out', copyPath], scratch, {
    status: 1, stdout: '', stderr: 'UI dist differs:\n- missing core.css\n- changed dialog.js\n- extra extra.txt\n- extra themes/extra.mjs\n- missing themes/resolve.mjs\n',
  });
  assert.deepEqual(files(copyPath).map((f) => [f, readFileSync(join(copyPath, f))]), before);
  writeFileSync(join(copyPath, 'themes/resolve.mjs'), 'changed');
  run([build, '--check', '--out', copyPath], scratch, {
    status: 1, stdout: '', stderr: 'UI dist differs:\n- missing core.css\n- changed dialog.js\n- extra extra.txt\n- extra themes/extra.mjs\n- changed themes/resolve.mjs\n',
  });
  run([build, '--out', copyPath]);
  assert.deepEqual(files(copyPath), files(dist));
  for (const file of files(dist)) assert.deepEqual(readFileSync(join(copyPath, file)), readFileSync(join(dist, file)), file);
});

test('fake installation exposes only public exports and works with strict consumer types', async () => {
  const installed = join(scratch, 'node_modules/@html-skill/ui');
  copy(dist, installed);
  copy(join(ui, 'node_modules/@sinclair/typebox'), join(scratch, 'node_modules/@sinclair/typebox'));
  const built = await import(url(join(installed, 'index.mjs')));
  const source = await import('./index.mts');
  for (const name of registry.names) {
    assert.deepEqual(built.assemblyAssets(registry.components.values()).component(name), source.assemblyAssets(registry.components.values()).component(name));
  }
  assert.deepEqual(built.assemblyAssets([]).roots, source.assemblyAssets([]).roots);
  assert.throws(() => built.assemblyAssets([]).root('../core.css'));
  assert.deepEqual(built.tableContract.TableSchema, TableSchema);
  assert.deepEqual(built.comparisonContract.ComparisonSchema, ComparisonSchema);
  const fixture = JSON.parse(read(join(ui, 'components/note/note.fixtures.json')))[0].data;
  run([noStrip, '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import * as ui from '@html-skill/ui';
    assert.equal(process.features.typescript, false);
    assert.deepEqual(ui.loadRegistry().names, ${JSON.stringify(registry.names)});
    assert.equal(ui.note.render(${JSON.stringify(fixture)}), ${JSON.stringify(renderNote(fixture))});
    assert.equal(ui.noteContract.NoteSchema.type, 'object');
    assert.deepEqual(ui.validateTree({ type: 'document', children: { content: [{ type: 'note' }] } }, ui.catalogOf(ui.loadRegistry())), []);
    assert.equal(ui.renderTree({ type: 'document', children: { content: [{ type: 'note' }] } }, { renderLeaf: (node, n) => node.type + n, renderSectionContent: () => '', renderSection: () => '' }), 'note1');
    assert.deepEqual(ui.assignAnchors(['Résumé', 'resume']), ['resume', 'resume-2']);
    assert.deepEqual(ui.validateDocumentHeadings({ type: 'document', children: { content: [{ type: 'section', level: 2 }] } }), []);
    assert.equal(import.meta.resolve('@html-skill/ui/core.css'), ${JSON.stringify(url(join(installed, 'core.css')))});
    await assert.rejects(import('@html-skill/ui/components/note/note.mjs'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
  `]);
  writeFileSync(join(scratch, 'consumer.mts'), `
    import { assignAnchors, validateDocumentHeadings, catalogOf, loadRegistry, validateTree, renderTree, note, noteContract, tableContract, trustedHtml, type TreeRenderers, type Catalog, type Node, type TreeIssue, type TrustedHtml } from '@html-skill/ui';
    const catalog: Catalog = catalogOf(loadRegistry());
    const tree: Node = { type: 'document', children: { content: [{ type: 'note' }] } };
    const renderers: TreeRenderers = { renderLeaf: () => trustedHtml('leaf'), renderSectionContent: () => trustedHtml('content'), renderSection: (_node, content) => trustedHtml(content.join('')) };
    const body: TrustedHtml = renderTree(tree, renderers);
    void body;
    const issues: TreeIssue[] = validateTree(tree, catalog);
    const anchors: string[] = assignAnchors(['Title']);
    const headingIssues: TreeIssue[] = validateDocumentHeadings(tree);
    void [anchors, headingIssues];
    void issues;
    const sample: noteContract.Note = { type: 'note', label: 'Note', body: 'hello' };
    note.render(sample);
    const trusted: TrustedHtml = trustedHtml('raw');
    // @ts-expect-error a Note has no text field
    const badNote: noteContract.Note = { ...sample, text: 'not a field' };
    // @ts-expect-error mixed runs are not assignable
    const badCell: tableContract.Cell = [{ text: 'a', code: 'b' }];
    // @ts-expect-error a raw string is not TrustedHtml
    const badHtml: TrustedHtml = 'raw';
    void [trusted, badNote, badCell, badHtml];
  `);
  run([join(ui, 'node_modules/typescript/bin/tsc'), '--strict', '--noEmit', '--module', 'nodenext', '--target', 'esnext', '--types', '', 'consumer.mts']);
});

test('installed UI exposes Tabs render, styled base, component styles and a side-effect-free client', () => {
  const host = join(scratch, 'tabs-consumer');
  copy(dist, join(host, 'node_modules/@html-skill/ui'));
  run([noStrip, '--input-type=module', '-e', `
    import assert from 'node:assert/strict';
    import { readFileSync } from 'node:fs';
    import { render } from '@html-skill/ui/tabs';
    const asset = (name) => readFileSync(new URL(import.meta.resolve('@html-skill/ui/' + name)), 'utf8');
    Object.defineProperty(globalThis, 'document', { get() { throw new Error('Tabs touched the DOM on import'); } });
    const { initTabs } = await import('@html-skill/ui/tabs/client');
    assert.equal(typeof initTabs, 'function');
    assert.equal(globalThis.WLGTabs, undefined);
    const base = asset('base.css');
    assert.deepEqual([...base.matchAll(/--palette-name:\\s*"([^"]+)"/g)].map((m) => m[1]), ['Graphite Mono']);
    assert.doesNotMatch(base, /\\[data-theme=/);
    assert.match(asset('tabs.css'), /\\.wlg-tabs__list/);
    assert.match(asset('tabs.css'), /data-wlg-tabs-ready/);
    const panel = (label) => ({ type: 'tab-panel', label, children: { content: [{ type: 'note' }] } });
    const html = render({ type: 'tabs', label: 'Demo', children: { panel: [panel('One'), panel('Two')] } }, { n: 2, renderChild: () => '<p>Host content</p>' });
    assert.match(html, /aria-controls="wlg-tabs-2-panel-1"/);
    assert.match(html, /<p>Host content<\\/p>/);
    assert.doesNotMatch(html, /<!doctype|<body|\\shidden(?:[\\s=>]|$)/i);
  `], host);
});

test('isolated generator resolves the default theme from the built UI', () => {
  const layout = generatorLayout('generator-theme-layout');
  const artifacts = 'artifacts/json';
  mkdirSync(join(layout, artifacts, 'notes'), { recursive: true });
  writeFileSync(join(layout, artifacts, 'notes/caveat.json'), JSON.stringify({
    type: 'note', kind: 'note', label: 'Caveat', body: 'Isolated note content.',
  }));
  writeFileSync(join(layout, artifacts, 'page.json'), JSON.stringify({
    title: 'Isolated theme test', components: ['notes/caveat.json'],
  }));
  run([noStrip, '--import', './reject-generator-deps.mjs', 'packages/generator/cli.mjs', `${artifacts}/page.json`, 'output.html'], layout);
  const html = read(join(layout, 'output.html'));
  assert.match(html, /<title>Isolated theme test<\/title>/);
  assert.match(html, /Isolated note content\./);
  assert.match(html, /:root\s*\{/);
});

test('isolated generator emits only the selected theme from the built UI without Picker', () => {
  const layout = generatorLayout('generator-selected-theme-layout');
  assert.deepEqual(files(join(layout, 'packages/ui')).filter((file) => file.endsWith('.mts') && !file.endsWith('.d.mts')), []);
  const artifacts = 'artifacts/json';
  mkdirSync(join(layout, artifacts, 'notes'), { recursive: true });
  writeFileSync(join(layout, artifacts, 'notes/caveat.json'), JSON.stringify({
    type: 'note', kind: 'note', label: 'Caveat', body: 'Isolated note content.',
  }));
  writeFileSync(join(layout, artifacts, 'page.json'), JSON.stringify({
    title: 'Isolated selected theme test', components: ['notes/caveat.json'], theme: 'violet-haven',
  }));
  run([noStrip, '--import', './reject-generator-deps.mjs', 'packages/generator/cli.mjs', `${artifacts}/page.json`, 'output.html'], layout);
  const html = read(join(layout, 'output.html'));
  assert.match(html, /<title>Isolated selected theme test<\/title>/);
  assert.match(html, /Isolated note content\./);
  assert.doesNotMatch(html, /data-theme-picker|theme-dialog|tp-bar/);
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((match) => match[1].replace(/\/\*[\s\S]*?\*\//g, '')).join('\n');
  const names = [...css.matchAll(/--palette-name\s*:\s*["']([^"']+)["']\s*;/g)].map((match) => match[1]);
  assert.deepEqual(names, ['Violet Haven']);
  for (const [role, value] of Object.entries({ paper: '#171825', ink: '#f5f0ff', accent: '#cfb5ff', code: '#10121e' })) {
    const declarations = [...css.matchAll(new RegExp(`--${role}\\s*:\\s*([^;]+);`, 'g'))]
      .map((match) => match[1].trim().toLowerCase());
    assert.deepEqual(declarations, [value], `only the selected ${role} is emitted`);
  }
});

test('isolated built UI renders a section and Picker with no design tree or TypeScript runtime', () => {
  const layout = generatorLayout('generator-picker-layout');
  const file = join(layout, 'page.json');
  writeFileSync(file, JSON.stringify({ title: 'Isolated Picker', themePicker: true, components: ['section.json'] }));
  writeFileSync(join(layout, 'section.json'), JSON.stringify({
    type: 'section', level: 2, title: 'Built UI section', content: [{ type: 'paragraph', text: 'Built UI content.' }],
  }));
  run([noStrip, '--import', './reject-generator-deps.mjs', 'packages/generator/cli.mjs', 'page.json', 'output.html'], layout);
  const html = read(join(layout, 'output.html'));
  assert.match(html, /id="theme-dialog"/);
  assert.match(html, /Built UI section/);
  assert.match(html, /Built UI content\./);
});
