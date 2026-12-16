// The generator derives entries from document headings. This contract does not emit a schema file or validator.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";

export const emitSchema = false;

export const PageIndexSchema = Type.Object({
  entries: Type.Array(Type.Object({
    level: Type.Number(),
    title: Type.String(),
    anchor: Type.String(),
  }, { additionalProperties: false })),
}, {
  $id: "https://html-skill.local/schemas/page-index.schema.json",
  additionalProperties: false,
});

export type PageIndex = Static<typeof PageIndexSchema>;
