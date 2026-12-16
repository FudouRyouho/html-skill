import { defineManifest } from '../../manifest.mts';

export default defineManifest({
  name: 'note', kind: 'block', pageBlock: { type: 'note', context: 'none' },
  // A standalone callout in the document flow with a text body prop.
  category: 'block',
  renderer: './note.mts', css: './note.css', cssOrder: 30,
  contract: { module: './note.contract.mts', export: 'NoteSchema', schema: './note.schema.json' },
  fixtures: { module: './note.fixtures.mts', export: 'fixtures', json: './note.fixtures.json' },
});
