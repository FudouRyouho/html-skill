import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'document', kind: 'ui-only', pageBlock: false,
  category: 'root', renderer: 'document.mts', css: './document.css', cssOrder: 95,
  slots: { content: { accepts: ['container', 'block', 'overlay'], content: 'blocks', min: 1 } },
});
