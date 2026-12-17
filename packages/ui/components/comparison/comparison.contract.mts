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

const SpanCell = Type.Object({
  span: Type.Integer({ minimum: 2, description: "Same field as Table's: how many columns this cell occupies (colspan). At least 2." }),
  cell: Text,
}, { additionalProperties: false, description: "A body cell spanning several options. Never the row header: a row's first cell (the criterion) is always a plain cell, checked as composition." });
const RowCell = Type.Unsafe<string | RunType[] | { span: number; cell: string | RunType[] }>({
  description: "A body cell: plain text/runs (one option), or { span, cell } to span several options. That spans sum to exactly columns.length per row, and never cover the row header, is checked as composition.",
  oneOf: [Plain, Type.Array(Run, { minItems: 1 }), SpanCell],
});

export const ComparisonSchema = Type.Object({
  type: Type.Unsafe<"comparison">({ const: "comparison" }),
  caption: { ...Plain, description: "Plain text; the table's accessible name." } satisfies TString as TString,
  columns: Type.Array(Plain, { description: "Header cells: the criteria column first, then one per option. At least one is checked as composition." }),
  rows: Type.Array(Type.Array(RowCell), { description: "Body rows, one per criterion; the first cell of each is its row header. At least one row, and that each row's cells (span counted) sum to exactly columns.length, are checked as composition." }),
  recommended: Type.Optional(Type.Integer({
    minimum: 1,
    description: 'Optional. The 0-based index in `columns` of the recommended column; at least 1 because column 0 holds the criteria. That its upper bound is columns.length - 1 is checked as composition. The column is tinted and its header carries the text flag "Recommended".',
  })),
  dividers: Type.Optional(Type.Boolean({ description: "Optional, default false. Same field as Table's: a 1px rule between columns, forwarded as-is (comparison.mts spreads data into the Table renderer)." })),
  zebra: Type.Optional(Type.Boolean({ description: "Optional, default false. Same field as Table's: even body rows take a flat tinted fill, forwarded as-is." })),
  stickyFirstColumn: Type.Optional(Type.Boolean({ description: "Optional, default false. Same field as Table's: the first cell of every row stays in view while the rest scrolls, forwarded as-is." })),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/comparison.schema.json",
  title: "Comparison component",
  description: "PROVISIONAL (status Prototype). Options laid side by side against the same criteria: the Table data (caption, columns, rows) plus an optional recommended column. Column 0 holds the criteria (every body row starts with a row header); the other columns are the options. Cell text is a string or an array of closed runs (text, code, link); never HTML. A body cell may instead be { span, cell } to span several options (colspan) when they behave the same for that criterion; never the row header. Shape only: at least one column and one row, rectangular rows (spans counted), link targets, and that `recommended` is inside the columns are checked as composition.",
  additionalProperties: false,
});

export type Comparison = Static<typeof ComparisonSchema>;
