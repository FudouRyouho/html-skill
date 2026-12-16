import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { loadRegistry } from './registry.mts';
import { assemblyAssets } from './assets.mts';

test('assembly assets are declared lookups, not arbitrary paths', () => {
  const registry = loadRegistry();
  const assets = assemblyAssets(registry.components.values());
  for (const m of registry.components.values()) {
    assert.deepEqual(assets.component(m.name), { css: m.css, clientScript: m.clientScript, fixtureJson: m.fixtures?.json, renderer: m.renderer });
  }
  assert.deepEqual(assets.roots, ['core.css', 'dialog.js', 'init.js']);
  assert.equal(assets.root('core.css'), 'core.css');
  assert.throws(() => assets.root('../core.css'));
  assert.throws(() => assets.root('other.js'));
  assert.throws(() => assets.component('../note'));
  assert.throws(() => assets.component('unknown'));
  assert.ok(Object.isFrozen(assets.roots));
  assert.ok(Object.isFrozen(assets.component('note')));
});

test('synthetic validated metadata is snapshotted and module has no runtime imports', () => {
  const m = { name: 'example', css: './example.css', renderer: './example.mts', fixtures: { json: './example.json' } };
  const assets = assemblyAssets([m]);
  m.css = './changed.css';
  assert.equal(assets.component('example').css, './example.css');
  assert.equal(assets.component('example').fixtureJson, './example.json');
  assert.doesNotMatch(readFileSync(new URL('./assets.mts', import.meta.url), 'utf8'), /^\s*import\s+(?!type\b)/m);
});
