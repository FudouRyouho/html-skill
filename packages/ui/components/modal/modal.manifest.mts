import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'modal', kind: 'block', pageBlock: { type: 'modal' },
  // The dialog opens above the page and contains one Form.
  category: 'overlay',
  slots: { body: { accepts: ['form-content'], content: 'blocks', min: 1, max: 1, note: 'one concrete Form' } },
  renderer: './modal.mts', css: './modal.css', cssOrder: 80, clientScript: './modal.js',
  jsOrder: 30, clientScriptEmbed: 'verbatim', banner: false,
  contract: { module: './modal.contract.mts', export: 'ModalSchema', schema: './modal.schema.json' },
  fixtures: { module: './modal.fixtures.mts', export: 'fixtures', json: './modal.fixtures.json' },
  uses: ['form'],
});
