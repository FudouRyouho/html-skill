import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'document', kind: 'ui-only', pageBlock: false,
  category: 'root', renderer: 'document.mts',
  slots: { content: { accepts: ['container', 'block', 'overlay'], content: 'blocks', min: 1 } },
});
