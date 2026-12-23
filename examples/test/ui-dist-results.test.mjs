// Published results produced using the built UI; separate from the distribution contract.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, test } from 'node:test';
import { builtUiFixture } from '../../packages/ui/testing/built-ui.mjs';
import { examples } from './list-examples.mjs';

const { repo, dist, build, noStrip, run, copy, generatorLayout, cleanup } = builtUiFixture();
before(() => run([build, '--out', dist]));
after(cleanup);

test('generator uses only the built JS registry and preserves example bytes', async (t) => {
  const layout = generatorLayout('generator-layout');
  for (const { name, needsMermaid } of examples) {
    const skip = needsMermaid && !(process.env.WLG_MERMAID_DIR && process.env.WLG_MERMAID_BROWSER && process.env.WLG_HIGHLIGHT_JS_DIR)
      ? 'Requires configured Mermaid, browser and Highlight.js' : false;
    await t.test(name, { skip }, () => {
      const dir = `examples/${name}`;
      const artifacts = `${dir}/artifacts/json`;
      copy(join(repo, artifacts), join(layout, artifacts));
      run([noStrip, '--import', './reject-generator-deps.mjs', 'packages/generator/cli.mjs', `${artifacts}/page.json`, `${dir}/document.html`], layout);
      assert.ok(readFileSync(join(layout, dir, 'document.html')).equals(readFileSync(join(repo, dir, 'document.html'))), `${name}: generated HTML differs from the reference`);
    });
  }
});
