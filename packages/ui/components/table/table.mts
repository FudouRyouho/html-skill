// Render validated Table data. The focusable scroll region is labelled by its caption;
// table.css owns the layout. Comparison uses the trusted tableClass and column hooks.
import { escape as esc } from "../../util.mts";
import type { Cell, Table } from "./table.contract.mts";

export type TableCtx = {
  n?: number;
  runs?: (cell: Cell) => string;
  tableClass?: string;
  column?: (k: number) => { attrs?: string; after?: string } | undefined;
};

// Break after / . - _ (except at the end) without changing the selectable code text.
const codeRun = (s: unknown) => esc(s).replace(/[/\.\-_](?!$)/g, "$&<wbr>");

function ownRuns(cell: Cell): string {
  if (typeof cell === "string") return esc(cell);
  return cell.map((r) => {
    if ("link" in r) throw new Error("table: a link run needs ctx.runs (link targets are resolved by the generator)");
    return "code" in r ? `<code class="doc-code">${codeRun(r.code)}</code>` : esc(r.text);
  }).join("");
}

// A body cell may be a plain Cell (one column) or { span, cell } (colspan, several columns; never the row header).
const isSpanCell = (c: unknown): c is { span: number; cell: Cell } => typeof c === "object" && c !== null && !Array.isArray(c) && "span" in c;

export function render(data: Table, ctx: TableCtx = {}): string {
  const runs = ctx.runs ?? ownRuns;
  const id = `table-${ctx.n ?? 1}-caption`;
  const rowHeaders = data.rowHeaders === true;
  const colAt = (k: number) => ctx.column?.(k) ?? {};
  const attrs = (k: number) => colAt(k).attrs ?? "";
  // ctx.column(k) decorates one column index; a spanned cell covers several, so probe every column it occupies and use
  // the first hit (in practice at most one column index in range ever returns attrs, e.g. Comparison's recommended column).
  const spanAttrs = (start: number, span: number) => {
    for (let k = start; k < start + span; k++) { const a = attrs(k); if (a) return a; }
    return "";
  };
  const head = data.columns.map((c, k) => `<th scope="col"${attrs(k)}>${esc(c)}${colAt(k).after ?? ""}</th>`).join("");
  const body = data.rows.map((r) => {
    let k = 0;
    const cells = r.map((c, i) => {
      const spanned = isSpanCell(c);
      const span = spanned ? c.span : 1;
      const value = spanned ? c.cell : c;
      const start = k;
      k += span;
      if (rowHeaders && i === 0) return `<th scope="row"${attrs(start)}>${runs(value)}</th>`;
      return `<td${span > 1 ? ` colspan="${span}"` : ""}${spanAttrs(start, span)}>${runs(value)}</td>`;
    }).join("");
    return `<tr>${cells}</tr>`;
  }).join("");
  // Opt-in presentational flags read from data (never ctx): boolean attributes, not modifier classes, so a component built on
  // Table (Comparison) that keeps these field names forwards them through its own `...data` spread with no renderer change.
  const flags = `${data.dividers ? " data-dividers" : ""}${data.zebra ? " data-zebra" : ""}${data.stickyFirstColumn ? " data-sticky-col" : ""}`;
  return `<div class="doc-table-wrap" role="region" tabindex="0" aria-labelledby="${id}"><table class="doc-table${ctx.tableClass ? ` ${ctx.tableClass}` : ""}"${flags}><caption id="${id}">${esc(data.caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
