// Node 24: node build-dist.mjs [--check] [--out <dir>]
import { execFileSync } from 'node:child_process';
import {
  copyFileSync, cpSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync,
  realpathSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';
import { renderIndex } from './build-index.mjs';
import { loadRegistry } from './registry.mts';
import { assemblyAssets } from './assets.mts';
import { resolveTheme } from './themes/resolve.mjs';

const here = import.meta.dirname;
const defaultOut = join(here, 'dist');
const local = (file) => join(here, file);
const rootAssets = assemblyAssets([]).roots;

function parse(args) {
  let check = false;
  let out;
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--check' && !check) check = true;
    else if (args[i] === '--out' && out === undefined && args[i + 1] && !args[i + 1].startsWith('--')) out = resolve(args[++i]);
    else throw new Error('Usage: node build-dist.mjs [--check] [--out <dir>]');
  }
  return { check, out: out ?? defaultOut };
}

function node(args, failure) {
  try {
    execFileSync(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'], encoding: 'utf8' });
  } catch (error) {
    const detail = `${error.stdout ?? ''}${error.stderr ?? ''}`.trim() || error.message;
    throw new Error(`${failure}\n${detail}`);
  }
}

function checkSources() {
  const registry = loadRegistry(); // Validate all manifest paths and dependencies before using the data.
  if (readFileSync(local('index.mts'), 'utf8') !== renderIndex(registry)) {
    throw new Error('packages/ui/index.mts is stale; run node packages/ui/build-index.mjs');
  }
  // The existing deriver writes only on drift. Deny all writes so it doubles as a check.
  node(['--permission', `--allow-fs-read=${here}`, local('build-contracts.mjs')],
    'Contract artifact check failed; if generated JSON is stale, run node packages/ui/build-contracts.mjs');
  return registry;
}

function asJS(path) {
  if (!path.endsWith('.mts') || path.endsWith('.d.mts')) throw new Error(`Expected a runtime .mts module: ${path}`);
  return path.replace(/\.mts$/, '.mjs');
}

function finalize(stage, registry) {
  for (const asset of rootAssets) copyFileSync(local(asset), join(stage, asset));
  writeFileSync(join(stage, 'base.css'), resolveTheme(readFileSync(local('core.css'), 'utf8')));
  mkdirSync(join(stage, 'themes'), { recursive: true });
  copyFileSync(local('themes/resolve.mjs'), join(stage, 'themes/resolve.mjs'));
  copyFileSync(local('themes/resolve.d.mts'), join(stage, 'themes/resolve.d.mts'));
  copyFileSync(local('themes/catalog.mjs'), join(stage, 'themes/catalog.mjs'));
  for (const { dir, ...manifest } of registry.components.values()) {
    const component = join(stage, 'components', manifest.name);
    for (const asset of [manifest.css, manifest.clientScript, manifest.contract?.schema, manifest.fixtures?.json]) {
      if (!asset) continue;
      const dest = join(component, asset);
      mkdirSync(dirname(dest), { recursive: true });
      copyFileSync(join(dir, asset), dest);
    }
    // A browser ES module ships its hand-written declarations next to it.
    const types = manifest.clientScript?.endsWith('.mjs') ? manifest.clientScript.replace(/\.mjs$/, '.d.mts') : undefined;
    if (types && lstatSync(join(dir, types), { throwIfNoEntry: false })?.isFile()) copyFileSync(join(dir, types), join(component, types));
    if (manifest.renderer) manifest.renderer = asJS(manifest.renderer);
    if (manifest.contract) manifest.contract = { ...manifest.contract, module: asJS(manifest.contract.module) };
    if (manifest.fixtures) manifest.fixtures = { ...manifest.fixtures, module: asJS(manifest.fixtures.module) };
    writeFileSync(join(component, `${manifest.name}.manifest.mjs`),
      `import { defineManifest } from '../../manifest.mjs';\nexport default defineManifest(${JSON.stringify(manifest, null, 2)});\n`);
  }
  const source = JSON.parse(readFileSync(local('package.json'), 'utf8'));
  writeFileSync(join(stage, 'package.json'), JSON.stringify({
    name: '@html-skill/ui', version: source.version, private: true,
    exports: {
      '.': { types: './index.d.mts', import: './index.mjs' },
      './tabs': { types: './components/tabs/tabs.d.mts', import: './components/tabs/tabs.mjs' },
      './tabs/client': { types: './components/tabs/client.d.mts', import: './components/tabs/client.mjs' },
      './base.css': './base.css',
      './tabs.css': './components/tabs/tabs.css',
      './core.css': './core.css', './package.json': './package.json',
    },
    dependencies: { '@sinclair/typebox': source.devDependencies['@sinclair/typebox'] },
  }, null, 2) + '\n');
}

function fileSet(root, prefix = '', result = new Map()) {
  if (!prefix && !lstatSync(root, { throwIfNoEntry: false })?.isDirectory()) return result;
  for (const entry of readdirSync(root, { withFileTypes: true })) {
    const path = join(root, entry.name);
    const key = prefix + entry.name;
    if (entry.isDirectory()) fileSet(path, `${key}/`, result);
    else result.set(key, entry.isFile() ? path : null);
  }
  return result;
}

function checkDist(stage, out) {
  const expected = fileSet(stage);
  const actual = fileSet(out);
  const differences = [];
  for (const file of [...new Set([...expected.keys(), ...actual.keys()])].sort()) {
    if (!expected.has(file)) differences.push(`extra ${file}`);
    else if (!actual.has(file)) differences.push(`missing ${file}`);
    else if (!actual.get(file) || !readFileSync(expected.get(file)).equals(readFileSync(actual.get(file)))) {
      differences.push(`changed ${file}`);
    }
    if (differences.length === 10) break;
  }
  if (differences.length) throw new Error(`UI dist differs:\n- ${differences.join('\n- ')}`);
}

function contains(parent, child) {
  const rel = relative(parent, child);
  return rel === '' || (!isAbsolute(rel) && rel !== '..' && !rel.startsWith(`..${sep}`));
}

function canonical(path) {
  if (lstatSync(path, { throwIfNoEntry: false })) return realpathSync(path);
  return join(canonical(dirname(path)), relative(dirname(path), path));
}

function replaceDist(stage, out) {
  const existing = lstatSync(out, { throwIfNoEntry: false });
  const target = canonical(out);
  if (contains(target, here) || (contains(here, target) && relative(defaultOut, target) !== '') ||
      contains(target, stage) || contains(stage, target)) {
    throw new Error(`Unsafe UI dist output directory: ${out}`);
  }
  if (existing && !existing.isDirectory()) throw new Error(`UI dist output must be a directory: ${out}`);
  if (existing && relative(defaultOut, target) !== '' && readdirSync(out).length) {
    // Do not recursively replace an unrelated nonempty directory passed by mistake.
    const metadata = lstatSync(join(out, 'package.json'), { throwIfNoEntry: false });
    const entry = metadata?.isFile() && JSON.parse(readFileSync(join(out, 'package.json'), 'utf8'));
    if (entry?.name !== '@html-skill/ui' || entry.exports?.['.']?.import !== './index.mjs') {
      throw new Error(`Refusing to replace a directory that is not a UI dist: ${out}`);
    }
  }
  if (existing) rmSync(out, { recursive: true });
  cpSync(stage, out, { recursive: true });
}

try {
  const { check, out } = parse(process.argv.slice(2));
  const stage = mkdtempSync(join(tmpdir(), 'html-skill-ui-build-'));
  try {
    const registry = checkSources();
    node([local('node_modules/typescript/bin/tsc'), '-p', local('tsconfig.build.json'), '--outDir', stage], 'UI compilation failed');
    finalize(stage, registry);
    node(['--no-experimental-strip-types', '--input-type=module', '-e', `
      import assert from 'node:assert/strict';
      import { catalogOf, loadRegistry } from ${JSON.stringify(pathToFileURL(join(stage, 'registry.mjs')).href)};
      import { validateTree } from ${JSON.stringify(pathToFileURL(join(stage, 'tree.mjs')).href)};
      const registry = loadRegistry();
      assert.deepEqual(registry.names, ${JSON.stringify(registry.names)});
      assert.deepEqual(validateTree({ type: 'document' }, catalogOf(registry)).map(({ code }) => code), ['slot-min']);
    `], 'Staged UI registry and tree validation failed');
    if (check) checkDist(stage, out);
    else replaceDist(stage, out);
  } finally {
    rmSync(stage, { recursive: true, force: true });
  }
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
