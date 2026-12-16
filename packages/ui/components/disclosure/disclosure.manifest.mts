import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'disclosure', kind: 'block', pageBlock: false,
  category: 'block',
  slots: { body: { accepts: ['block'], content: 'blocks', min: 1, max: 1 } },
  renderer: './disclosure.mts', css: './disclosure.css',
  contract: { module: './disclosure.contract.mts', export: 'DisclosureSchema', schema: './disclosure.schema.json' },
  fixtures: { module: './disclosure.fixtures.mts', export: 'fixtures', json: './disclosure.fixtures.json' },
});
