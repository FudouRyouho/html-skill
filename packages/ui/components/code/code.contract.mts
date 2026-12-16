// Code data contract (TypeBox): code.schema.json is generated from this file by packages/ui/build-contracts.mjs.
// Highlighted HTML belongs to the rendering context, never to Code data.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";

export const CodeSchema = Type.Object({
  type: Type.Unsafe<"code">({ const: "code" }),
  language: Type.String({
    description: 'Highlight.js language name or alias (for example "javascript", "json"), or "plaintext" for no highlighting. Never inferred.',
    pattern: "^[A-Za-z0-9][A-Za-z0-9_+#.-]*$",
    maxLength: 64,
  }),
  source: Type.String({
    description: 'Exact source text, preserved byte for byte for copying (including CR LF). Only "plaintext" may be empty.',
  }),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/code.schema.json",
  title: "Code block component",
  description: 'Source text the reader copies, with an explicit language. Highlighted at generation time; "plaintext" is the explicit no-highlighting choice.',
  additionalProperties: false,
  if: {
    required: ["language"],
    properties: { language: { not: { const: "plaintext" } } },
  },
  then: {
    properties: { source: { type: "string", minLength: 1 } },
  },
});

export type Code = Static<typeof CodeSchema>;
