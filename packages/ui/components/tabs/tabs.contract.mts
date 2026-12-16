import { Type } from '@sinclair/typebox';
import type { Static } from '@sinclair/typebox';
import type { Node } from '../../tree.mts';

export const TabsSchema = Type.Object({
  type: Type.Unsafe<'tabs'>({ const: 'tabs' }),
  label: Type.String(),
  children: Type.Object({
    panel: Type.Array(Type.Object({
      type: Type.Unsafe<'tab-panel'>({ const: 'tab-panel' }),
      label: Type.String(),
      children: Type.Object({ content: Type.Array(Type.Unsafe<Node>({ type: 'object', properties: { type: { type: 'string' } }, required: ['type'] }), { minItems: 1 }) }, { additionalProperties: false }),
    }, { additionalProperties: false }), { minItems: 2, maxItems: 4 }),
  }, { additionalProperties: false }),
}, {
  $schema: 'http://json-schema.org/draft-07/schema#',
  $id: 'https://html-skill.local/schemas/tabs.schema.json',
  title: 'Tabs component',
  description: 'Panels contain block nodes; the generator reads a separate wire file (tabs-ref) whose panels reference them. Open contract points: alternative initial selection; more than four tabs and other panel variants.',
  additionalProperties: false,
});
export type Tabs = Static<typeof TabsSchema>;
