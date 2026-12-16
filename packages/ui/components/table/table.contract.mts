// Table data contract. Derive table.schema.json with node packages/ui/build-contracts.mjs table.
import { Type } from "@sinclair/typebox";
import type { Static, TString } from "@sinclair/typebox";

const Plain = Type.String({
  pattern: "\\S",
  description: "A string with at least one non-whitespace character; whitespace-only text is empty text.",
});
const TextRun = Type.Object({ text: Plain }, { additionalProperties: false });
const CodeRun = Type.Object({ code: Plain }, { additionalProperties: false });
const LinkRun = Type.Object({
  link: Type.String({ minLength: 1, description: "The anchor of a section of the same document (no '#')." }),
  text: Plain,
}, { additionalProperties: false });

// Optional never keys prevent TypeScript's structural union from allowing mixed runs.
type RunType =
  | (Static<typeof TextRun> & { code?: never; link?: never })
  | (Static<typeof CodeRun> & { text?: never; link?: never })
  | (Static<typeof LinkRun> & { code?: never });

// Preserve draft-07 oneOf; Type.Union would emit anyOf.
const Run = Type.Unsafe<RunType>({ oneOf: [TextRun, CodeRun, LinkRun] });
const Text = Type.Unsafe<string | RunType[]>({
  description: "Plain text: a string, or an array of closed runs. Never interpreted as HTML.",
  oneOf: [Plain, Type.Array(Run, { minItems: 1 })],
});

export const TableSchema = Type.Object({
  type: Type.Unsafe<"table">({ const: "table" }),
  caption: { ...Plain, description: "Plain text; the table's accessible name." } satisfies TString as TString,
  columns: Type.Array(Plain, { description: "Header cells. At least one is checked as composition." }),
  rows: Type.Array(Type.Array(Text), { description: "Body rows. At least one row, and exactly columns.length cells per row, are checked as composition." }),
  rowHeaders: Type.Optional(Type.Boolean({ description: "Optional, default false. When true the first cell of each body row renders as a row header (th scope=row) instead of td." })),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/table.schema.json",
  title: "Table component",
  description: "PROVISIONAL. A table with a caption (its accessible name), header cells and body rows. Cell text is a string or an array of closed runs (text, code, link); never HTML. Shape only: at least one column and one row, rectangular rows and link targets are checked as composition. With rowHeaders true the first cell of each body row is a row header (th scope=row).",
  additionalProperties: false,
});

export type Table = Static<typeof TableSchema>;
export type Cell = Static<typeof Text>;
