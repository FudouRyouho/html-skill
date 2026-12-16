import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { catalogOf, loadRegistry } from './registry.mts';
import { BUILTIN_COMPONENTS, catalogFrom, validateTree } from './tree.mts';
import { fixtures } from './components/note/note.fixtures.mts';
import { render } from './components/note/note.mts';

const indexUrl = new URL('./index.mts', import.meta.url);
const registry = loadRegistry();

test('the committed index is generated from the registry', async () => {
  const { renderIndex } = await import('./build-index.mjs');
  assert.equal(readFileSync(indexUrl, 'utf8'), renderIndex(registry));
});

test('the index exports each declared renderer and contract exactly once, in registry order', async () => {
  const index = await import(indexUrl.href);
  const expected = [];
  for (const name of registry.names) {
    const manifest = registry.components.get(name);
    const [first, ...rest] = name.split('-');
    const namespace = first + rest.map(word => word.charAt(0).toUpperCase() + word.slice(1)).join('');
    for (const [alias, path] of [[namespace, manifest.renderer], [`${namespace}Contract`, manifest.contract?.module]]) {
      if (!path) continue;
      const specifier = `./components/${name}/${path.replaceAll('\\', '/').replace(/^\.\//, '')}`;
      expected.push(`export * as ${alias} from '${specifier}';`);
      assert.equal(index[alias], await import(new URL(specifier, indexUrl).href), alias);
    }
  }
  const lines = readFileSync(indexUrl, 'utf8').split('\n');
  assert.deepEqual(lines.filter(line => line.startsWith('export * as ')), expected);
  assert.equal(index.document, await import('./components/document/document.mts'));
  assert.equal(typeof index.document.render, 'function');
  assert.equal(index.documentContract, undefined);
});

test('the package root exposes the generated index and Note renders the same fixture', async () => {
  const index = await import('@html-skill/ui');
  assert.equal(index, await import(indexUrl.href));
  assert.equal(index.loadRegistry, loadRegistry);
  assert.equal(index.assemblyAssets(registry.components.values()).component('note').css, registry.components.get('note').css);
  assert.equal(index.catalogOf, catalogOf);
  assert.equal(index.validateTree, validateTree);
  assert.equal(index.catalogFrom, catalogFrom);
  assert.equal(index.BUILTIN_COMPONENTS, BUILTIN_COMPONENTS);
  for (const key of ['defineManifest', 'escape', 'jsonForScript', 'trustedHtml', 'assignAnchors', 'validateDocumentHeadings', 'validateDocumentTables', 'validateDocumentLinks', 'validateDocument', 'renderTree']) {
    assert.equal(typeof index[key], 'function', key);
  }
  assert.equal(typeof index.note.render, 'function');
  assert.equal(index.note.render(fixtures[0].data), render(fixtures[0].data));
});

test('the package exposes core.css and package metadata but rejects deep imports', async () => {
  assert.equal(import.meta.resolve('@html-skill/ui/core.css'), new URL('./core.css', import.meta.url).href);
  assert.equal(import.meta.resolve('@html-skill/ui/package.json'), new URL('./package.json', import.meta.url).href);
  await assert.rejects(import('@html-skill/ui/components/note/note.mts'), { code: 'ERR_PACKAGE_PATH_NOT_EXPORTED' });
});
