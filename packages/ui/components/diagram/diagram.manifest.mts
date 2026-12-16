import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'diagram', kind: 'block', pageBlock: { type: 'diagram' },
  // A standalone figure in the document flow; the host supplies the rendered SVG.
  category: 'block', needs: ['diagram-svg'],
  renderer: './diagram.mts', css: './diagram.css', cssOrder: 70,
  contract: { module: './diagram.contract.mts', export: 'DiagramSchema', schema: './diagram.schema.json' },
  fixtures: { module: './diagram.fixtures.mts', export: 'fixtures', json: './diagram.fixtures.json' },
});
