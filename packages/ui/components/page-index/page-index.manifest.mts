import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  // The host derives the index from document headings; it is not a composition node.
  // Its contract opts out of schema emission.
  name: 'page-index', kind: 'block', pageBlock: false,
  renderer: './page-index.mts', css: './page-index.css', cssOrder: 90, clientScript: './page-index.js',
  jsOrder: 40, clientScriptEmbed: 'verbatim', banner: 'ui component: page-index.js',
  contract: { module: './page-index.contract.mts', export: 'PageIndexSchema', schema: false },
  fixtures: { module: './page-index.fixtures.mts', export: 'fixtures', json: './page-index.fixtures.json' },
});
