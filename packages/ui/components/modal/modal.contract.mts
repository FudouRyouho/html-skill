// Modal data contract (TypeBox): modal.schema.json is derived by packages/ui/build-contracts.mjs.
import { Type } from "@sinclair/typebox";
import type { Static } from "@sinclair/typebox";
import { FormSchema } from "../form/form.contract.mts";

const { $id: _id, $schema: _schema, description: _description, ...formShape } = FormSchema;

const singleLine = { minLength: 1, maxLength: 200, pattern: "^[^\\u0000-\\u001f\\u007f\\u2028\\u2029]*[^\\s\\u0000-\\u001f\\u007f\\u2028\\u2029][^\\u0000-\\u001f\\u007f\\u2028\\u2029]*$" };

export const ModalSchema = Type.Object({
  // Keep the legacy bare const, without adding a type keyword.
  type: Type.Unsafe<"modal">({ const: "modal" }),
  title: Type.String({ ...singleLine, description: "Plain text, single line; the dialog's accessible name and heading." }),
  triggerLabel: Type.String({ ...singleLine, description: "Plain text, single line; the opener button's label." }),
  children: Type.Object({
    body: Type.Tuple([Type.Unsafe<Static<typeof FormSchema>>(formShape)]),
  }, { additionalProperties: false }),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/modal.schema.json",
  title: "Modal component",
  description: "A native dialog opened by a button, with one Form in its body slot. Plain text only.",
  additionalProperties: false,
});

export type Modal = Static<typeof ModalSchema>;
