import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'theme-picker', kind: 'ui-only', pageBlock: false,
  renderer: './theme-picker.mts', css: './theme-picker.css', clientScript: './theme-picker.js',
  clientScriptEmbed: 'verbatim', uses: ['glass-effects', 'modal'],
});
