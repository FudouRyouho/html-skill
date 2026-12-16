import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'code', kind: 'block', pageBlock: { type: 'code' },
  // A standalone code sample in the document flow; highlighting is renderer context.
  category: 'block', needs: ['highlight'],
  renderer: './code.mts', css: './code.css', cssOrder: 10, clientScript: './code.js',
  jsOrder: 10, banner: 'ui component: code.js',
  contract: { module: './code.contract.mts', export: 'CodeSchema', schema: './code.schema.json' },
  fixtures: { module: './code.fixtures.mts', export: 'fixtures', json: './code.fixtures.json' },
});
