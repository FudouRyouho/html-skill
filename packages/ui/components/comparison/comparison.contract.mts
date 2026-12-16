// Comparison data contract. Derive comparison.schema.json with node packages/ui/build-contracts.mjs comparison.
import { Type } from "@sinclair/typebox";
import type { Static, TString } from "@sinclair/typebox";

// Table's matching schema pieces are private. Keep the legacy local definitions inline.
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

// Optional never keys prevent mixed runs in TypeScript's structural union.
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

export const ComparisonSchema = Type.Object({
  type: Type.Unsafe<"comparison">({ const: "comparison" }),
  caption: { ...Plain, description: "Plain text; the table's accessible name." } satisfies TString as TString,
  columns: Type.Array(Plain, { description: "Header cells: the criteria column first, then one per option. At least one is checked as composition." }),
  rows: Type.Array(Type.Array(Text), { description: "Body rows, one per criterion; the first cell of each is its row header. At least one row, and exactly columns.length cells per row, are checked as composition." }),
  recommended: Type.Optional(Type.Integer({
    minimum: 1,
    description: 'Optional. The 0-based index in `columns` of the recommended column; at least 1 because column 0 holds the criteria. That its upper bound is columns.length - 1 is checked as composition. The column is tinted and its header carries the text flag "Recommended".',
  })),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/comparison.schema.json",
  title: "Comparison component",
  description: "PROVISIONAL (status Prototype). Options laid side by side against the same criteria: the Table data (caption, columns, rows) plus an optional recommended column. Column 0 holds the criteria (every body row starts with a row header); the other columns are the options. Cell text is a string or an array of closed runs (text, code, link); never HTML. Shape only: at least one column and one row, rectangular rows, link targets, and that `recommended` is inside the columns are checked as composition.",
  additionalProperties: false,
});

export type Comparison = Static<typeof ComparisonSchema>;
