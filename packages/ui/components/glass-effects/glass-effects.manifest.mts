import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'glass-effects', kind: 'ui-only', pageBlock: false,
  css: './glass-effects.css', clientScript: './glass-effects.js', clientScriptEmbed: 'verbatim',
});
