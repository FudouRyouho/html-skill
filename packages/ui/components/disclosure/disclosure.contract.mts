// Disclosure data contract (TypeBox): the single source of truth. disclosure.schema.json and disclosure.fixtures.json are generated from this file and disclosure.fixtures.mts by
// packages/ui/build-contracts.mjs (npm run build:contracts); the type `Disclosure` is derived with Static. Runtime import: only @sinclair/typebox.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";
import type { Node } from "../../tree.mts";

export const DisclosureSchema = Type.Object({
  // Type.Unsafe keeps a bare const (Type.Literal would add "type": "string").
  type: Type.Unsafe<"disclosure">({ const: "disclosure" }),
  summary: Type.String(),
  children: Type.Object({
    body: Type.Array(Type.Unsafe<Node>({ type: "object", properties: { type: { type: "string" } }, required: ["type"] }), { minItems: 1, maxItems: 1 }),
  }, { additionalProperties: false }),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/disclosure.schema.json",
  title: "Disclosure component",
  description: "Board fixtures only: body contains one block node. Open contract point: open-by-default state.",
  additionalProperties: false,
});

export type Disclosure = Static<typeof DisclosureSchema>;
