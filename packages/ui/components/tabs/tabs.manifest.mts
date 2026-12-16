import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'tabs', kind: 'block', pageBlock: { type: 'tabs' },
  category: 'block',
  slots: { panel: { accepts: ['container'], content: 'blocks', min: 2, max: 4 } },
  renderer: './tabs.mts', css: './tabs.css', cssOrder: 15, clientScript: './client.mjs',
  jsOrder: 15, clientScriptEmbed: 'module', clientInit: 'initTabs', banner: 'ui component: tabs/client.mjs',
  contract: { module: './tabs.contract.mts', export: 'TabsSchema', schema: './tabs.schema.json' },
  fixtures: { module: './tabs.fixtures.mts', export: 'fixtures', json: './tabs.fixtures.json' },
});
