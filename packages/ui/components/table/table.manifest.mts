import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'table', kind: 'block', pageBlock: { type: 'table' },
  // A flow table with plain text or inline text/code/link runs in its body cells.
  category: 'block', needs: ['inline-runs'], slots: { cells: { accepts: [], content: 'inline' } },
  renderer: './table.mts', css: './table.css', cssOrder: 50,
  contract: { module: './table.contract.mts', export: 'TableSchema', schema: './table.schema.json' },
  fixtures: { module: './table.fixtures.mts', export: 'fixtures', json: './table.fixtures.json' },
});
