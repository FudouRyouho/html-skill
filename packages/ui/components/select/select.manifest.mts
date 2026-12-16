import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'select', kind: 'block', pageBlock: false,
  // A native form control used in board fixtures, not a standalone document block.
  renderer: './select.mts', css: './select.css',
  contract: { module: './select.contract.mts', export: 'SelectSchema', schema: './select.schema.json' },
  fixtures: { module: './select.fixtures.mts', export: 'fixtures', json: './select.fixtures.json' },
});
