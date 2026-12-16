import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'dock', kind: 'ui-only', pageBlock: false,
  // A CSS-only composition part with companion client behavior, not a document node.
  css: './dock.css', clientScript: './dock.js',
});
