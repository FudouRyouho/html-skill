// Select data contract (TypeBox): the single source of truth. select.schema.json and select.fixtures.json are generated from this file and select.fixtures.mts by
// packages/ui/build-contracts.mjs (npm run build:contracts); the type `Select` is derived with Static. Only @sinclair/typebox is imported.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";

export const SelectSchema = Type.Object({
  // Type.Unsafe keeps the current keyword exactly: a bare const (Type.Literal would add "type": "string").
  type: Type.Unsafe<"select">({ const: "select" }),
  name: Type.String(),
  options: Type.Array(Type.Object({
    label: Type.String(),
    value: Type.Optional(Type.String()),
    selected: Type.Optional(Type.Boolean()),
  }, { additionalProperties: false })),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/select.schema.json",
  title: "Select component",
  description: "Board fixtures only; trusted author HTML fields, where used by other board components, are never accepted from page JSON. Open contract points: 1. Label wrappers. 2. Multiple selection. 3. Option groups.",
  additionalProperties: false,
});

export type Select = Static<typeof SelectSchema>;
