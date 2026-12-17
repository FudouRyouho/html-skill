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

const SpanCell = Type.Object({
  span: Type.Integer({ minimum: 2, description: "How many columns this body cell occupies (colspan); the row's other cells make up the rest. At least 2 (a span of 1 is just a plain cell)." }),
  cell: Text,
}, { additionalProperties: false, description: "A body cell spanning several columns. Never the row header: when rowHeaders is true, a row's first cell is always a plain cell, checked as composition." });
const RowCell = Type.Unsafe<string | RunType[] | { span: number; cell: string | RunType[] }>({
  description: "A body cell: plain text/runs (one column), or { span, cell } to span several columns. That spans sum to exactly columns.length per row, and never cover the row header, is checked as composition.",
  oneOf: [Plain, Type.Array(Run, { minItems: 1 }), SpanCell],
});

export const TableSchema = Type.Object({
  type: Type.Unsafe<"table">({ const: "table" }),
  caption: { ...Plain, description: "Plain text; the table's accessible name." } satisfies TString as TString,
  columns: Type.Array(Plain, { description: "Header cells. At least one is checked as composition." }),
  rows: Type.Array(Type.Array(RowCell), { description: "Body rows. At least one row, and that each row's cells (span counted) sum to exactly columns.length, are checked as composition." }),
  rowHeaders: Type.Optional(Type.Boolean({ description: "Optional, default false. When true the first cell of each body row renders as a row header (th scope=row) instead of td." })),
  dividers: Type.Optional(Type.Boolean({ description: "Optional, default false. A 1px rule between columns (table.css), in addition to the row rule under every cell." })),
  zebra: Type.Optional(Type.Boolean({ description: "Optional, default false. Even body rows take a flat tinted fill (table.css); never the only way a row is told apart." })),
  stickyFirstColumn: Type.Optional(Type.Boolean({ description: "Optional, default false. The first cell of every row stays in view while the rest of the table scrolls horizontally (table.css)." })),
}, {
  $schema: "http://json-schema.org/draft-07/schema#",
  $id: "https://html-skill.local/schemas/table.schema.json",
  title: "Table component",
  description: "PROVISIONAL. A table with a caption (its accessible name), header cells and body rows. Cell text is a string or an array of closed runs (text, code, link); never HTML. Shape only: at least one column and one row, rectangular rows (spans counted) and link targets are checked as composition. With rowHeaders true the first cell of each body row is a row header (th scope=row), never spanned. A body cell may instead be { span, cell } to occupy span columns (colspan); no header grouping (thead) and no rowspan. dividers, zebra and stickyFirstColumn are independent, combinable, opt-in presentational flags (table.css reads them as data-* attributes on the table); a component built on Table (like Comparison) that keeps these same field names forwards them for free, no renderer change needed.",
  additionalProperties: false,
});

export type Table = Static<typeof TableSchema>;
export type Cell = Static<typeof Text>;
