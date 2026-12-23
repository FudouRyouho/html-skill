import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';

const ui = resolve(import.meta.dirname, '..');
const repo = resolve(ui, '../..');

export function builtUiFixture() {
  const scratch = mkdtempSync(join(tmpdir(), 'html-skill-dist-test-'));
  const dist = join(scratch, 'dist');
  const build = join(ui, 'build-dist.mjs');
  const noStrip = '--no-experimental-strip-types';
  const read = (file) => readFileSync(file, 'utf8');

  function run(args, cwd = scratch, expected = { status: 0, stdout: '', stderr: '' }) {
    const { status, stdout, stderr, error } = spawnSync(process.execPath, args, { cwd, encoding: 'utf8' });
    if (error) throw error;
    assert.deepEqual({ status, stdout, stderr }, expected, args.join(' '));
  }

  function copy(from, to) {
    mkdirSync(dirname(to), { recursive: true });
    cpSync(from, to, { recursive: true });
  }

  function generatorLayout(name) {
    const layout = join(scratch, name);
    copy(dist, join(layout, 'packages/ui'));
    const generator = 'packages/generator';
    const uiImports = new Map([
      ['pipeline.mjs', ['registry']],
      ['render.mjs', ['registry', 'render-tree']],
      ['design-assets.mjs', ['registry']],
      ['composition.mjs', ['registry', 'tree', 'document']],
      ['sections.mjs', ['document']],
    ]);
    for (const entry of readdirSync(join(repo, generator))) {
      if (!entry.endsWith('.mjs') || entry === 'build-validators.mjs') continue;
      const from = join(repo, generator, entry);
      const to = join(layout, generator, entry);
      const modules = uiImports.get(entry);
      if (modules) {
        mkdirSync(dirname(to), { recursive: true });
        let text = read(from);
        for (const module of modules) {
          const specifier = `../ui/${module}.mts`;
          assert.ok(text.includes(specifier), `${entry}: ${specifier}`);
          text = text.replaceAll(specifier, `../ui/${module}.mjs`);
        }
        writeFileSync(to, text);
      } else copy(from, to);
    }
    for (const path of [`${generator}/validators`, `${generator}/cli.mjs`]) copy(join(repo, path), join(layout, path));
    writeFileSync(join(layout, 'reject-generator-deps.mjs'), String.raw`
      import { registerHooks } from 'node:module';
      const forbidden = /(?:\.contract\.mjs(?:$|[?#])|\/node_modules\/(?:@sinclair\/typebox|ajv)\/)/;
      registerHooks({ resolve(specifier, context, next) {
        if (/^(?:@sinclair\/typebox|ajv)(?:\/|$)/.test(specifier) || forbidden.test(specifier)) {
          throw new Error('Unexpected generator dependency: ' + specifier);
        }
        const result = next(specifier, context);
        if (forbidden.test(result.url)) throw new Error('Unexpected generator dependency: ' + result.url);
        return result;
      } });
    `);
    return layout;
  }

  return { repo, scratch, dist, build, noStrip, read, run, copy, generatorLayout,
    cleanup: () => rmSync(scratch, { recursive: true, force: true }) };
}
