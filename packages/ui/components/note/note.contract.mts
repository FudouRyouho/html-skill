// Note data contract (TypeBox): the single source of truth. note.schema.json and note.fixtures.json are generated from this file and note.fixtures.mts by
// packages/ui/build-contracts.mjs (npm run build:contracts); the type `Note` is derived with Static. Only @sinclair/typebox is imported.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";

const KINDS = ["note", "tip", "important", "warning", "caution"] as const;

export const NoteSchema = Type.Object({
  // Type.Unsafe keeps the current keywords exactly: a bare const and a bare enum (Type.Literal/Type.String would add "type": "string").
  type: Type.Unsafe<"note">({ const: "note" }),
  label: Type.String({ description: 'Muted semantic label identifying the note (for example "Note").', minLength: 1 }),
  kind: Type.Optional(Type.Unsafe<(typeof KINDS)[number]>({ description: 'Optional alert kind selecting the inline icon (GitHub-alert vocabulary). Absent means "note". The icon is never coloured; the label carries the meaning.', enum: [...KINDS] })),
  body: Type.String({ description: "Plain text; never interpreted as HTML.", minLength: 1 }),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/note.schema.json",
  title: "Note component",
  description: "One short caveat tied to the surrounding text. Plain text only.",
  additionalProperties: false,
});

export type Note = Static<typeof NoteSchema>;
