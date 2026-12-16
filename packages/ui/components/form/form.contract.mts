// Form data contract (TypeBox): form.schema.json is derived by packages/ui/build-contracts.mjs.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";

export const FormSchema = Type.Object({
  // Keep the legacy bare const, without adding a type keyword.
  type: Type.Unsafe<"form">({ const: "form" }),
  field: Type.Object({
    label: Type.String({
      description: "Plain text; the required text field's visible label.",
      minLength: 1,
      maxLength: 4000,
      pattern: "[^\\s]",
    }),
  }, { additionalProperties: false }),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/form.schema.json",
  title: "Form definition",
  description: "A local required text field. Valid only as the target of a Modal's body.ref, never as a top-level component. It never submits or stores data; see docs/modal-form.md.",
  additionalProperties: false,
});

export type Form = Static<typeof FormSchema>;
