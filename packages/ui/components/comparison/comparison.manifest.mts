import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'comparison', kind: 'block', pageBlock: { type: 'comparison' },
  // A flow table with plain text or inline text/code/link runs in its body cells.
  category: 'block', needs: ['inline-runs'], slots: { cells: { accepts: [], content: 'inline' } },
  renderer: './comparison.mts', css: './comparison.css', cssOrder: 60,
  contract: { module: './comparison.contract.mts', export: 'ComparisonSchema', schema: './comparison.schema.json' },
  fixtures: { module: './comparison.fixtures.mts', export: 'fixtures', json: './comparison.fixtures.json' },
  uses: ['table'],
});
