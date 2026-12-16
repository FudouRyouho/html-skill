// Node 24 tooling only; the UI typecheck intentionally has no Node ambient declarations.
// @ts-expect-error Node built-in
import { readdirSync, statSync } from 'node:fs';
// @ts-expect-error Node built-in
import { join, resolve } from 'node:path';
// @ts-expect-error Node built-in
import { createRequire } from 'node:module';
import { checkManifest } from './manifest.mts';
import type { Category, ComponentManifest } from './manifest.mts';
import { BUILTIN_COMPONENTS, catalogFrom } from './tree.mts';
import type { Catalog } from './tree.mts';

export type LoadedManifest = ComponentManifest & { dir: string };

type Registry = {
  components: ReadonlyMap<string, LoadedManifest>;
  names: string[];
  dir(name: string): string;
  path(name: string, rel: string): string;
  pageBlocks(): string[];
  categoryOf(name: string): ComponentManifest['category'];
  slotsOf(name: string): ComponentManifest['slots'];
  byCategory(category: Category): string[];
};

/** Adapt loaded manifests to the host-independent tree catalog. */
export function catalogOf(registry: Registry): Catalog {
  const builtins = new Map(BUILTIN_COMPONENTS);
  if (registry.components.get('document')?.category === 'root') builtins.delete('document');
  return catalogFrom(registry.components.values(), builtins);
}

const manifestSuffix = import.meta.url.endsWith('.mts') ? '.manifest.mts' : '.manifest.mjs';
const require = createRequire(import.meta.url);
const here = (import.meta as ImportMeta & { dirname: string }).dirname;

/** Load the component directories under `root` (defaults to packages/ui/components). */
export function loadRegistry(root = join(here, 'components')): Registry {
  const components = new Map<string, LoadedManifest>();
  const loaded: { folder: string; manifest: ComponentManifest }[] = [];
  const foldersByName = new Map<string, string>();
  const problems: string[] = [];
  const entries: { name: string; isDirectory(): boolean }[] = readdirSync(resolve(root), { withFileTypes: true });
  const folders = entries.filter((entry) => entry.isDirectory()).map((entry) => entry.name).sort();
  for (const folder of folders) {
    const dir: string = resolve(root, folder);
    const expected = `${folder}${manifestSuffix}`;
    const files: string[] = readdirSync(dir);
    for (const file of files.sort()) {
      if (file.endsWith(manifestSuffix) && file !== expected) {
        problems.push(`${folder}: unexpected manifest ${file} (expected ${expected})`);
      }
    }
    if (!files.includes(expected)) {
      problems.push(`${folder}: missing manifest ${expected}`);
      continue;
    }
    let manifest: ComponentManifest;
    try {
      manifest = require(join(dir, expected)).default;
      if (!manifest || typeof manifest.name !== 'string') throw new Error('expected a default manifest export with a name');
    } catch (error) {
      problems.push(`${folder}: cannot load ${expected}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    for (const problem of checkManifest(manifest, dir, (path) => statSync(path, { throwIfNoEntry: false })?.isFile() === true)) {
      problems.push(`${folder}: ${problem}`);
    }
    loaded.push({ folder, manifest });
    const previous = foldersByName.get(manifest.name);
    if (previous !== undefined) {
      problems.push(`${folder}: duplicate manifest name ${JSON.stringify(manifest.name)} (also in ${previous})`);
    } else {
      foldersByName.set(manifest.name, folder);
      components.set(manifest.name, { ...manifest, dir });
    }
  }
  for (const { folder, manifest } of loaded) {
    for (const dependency of manifest.uses ?? []) {
      if (dependency === manifest.name) problems.push(`${folder}: uses cannot reference itself`);
      else if (!components.has(dependency)) problems.push(`${folder}: unknown uses entry ${JSON.stringify(dependency)}`);
    }
  }
  if (problems.length) throw new Error(`Invalid UI registry:\n- ${problems.join('\n- ')}`);

  function dir(name: string): string {
    const manifest = components.get(name);
    if (!manifest) throw new Error(`Unknown UI component ${JSON.stringify(name)}`);
    return manifest.dir;
  }
  return {
    components,
    names: [...components.keys()].sort(),
    dir,
    path: (name, rel) => join(dir(name), rel),
    pageBlocks: () => [...components.values()].flatMap(({ pageBlock }) => pageBlock ? [pageBlock.type] : []).sort(),
    categoryOf: (name) => components.get(name)?.category,
    slotsOf: (name) => components.get(name)?.slots,
    byCategory: (category) => [...components.values()].filter((m) => m.category === category).map((m) => m.name).sort(),
  };
}
