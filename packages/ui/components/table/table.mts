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

export function render(data: Table, ctx: TableCtx = {}): string {
  const runs = ctx.runs ?? ownRuns;
  const id = `table-${ctx.n ?? 1}-caption`;
  const rowHeaders = data.rowHeaders === true;
  const col = (k: number) => ctx.column?.(k) ?? {};
  const attrs = (k: number) => col(k).attrs ?? "";
  const head = data.columns.map((c, k) => `<th scope="col"${attrs(k)}>${esc(c)}${col(k).after ?? ""}</th>`).join("");
  const body = data.rows.map((r) => `<tr>${r.map((c, k) => (rowHeaders && k === 0 ? `<th scope="row"${attrs(k)}>${runs(c)}</th>` : `<td${attrs(k)}>${runs(c)}</td>`)).join("")}</tr>`).join("");
  return `<div class="doc-table-wrap" role="region" tabindex="0" aria-labelledby="${id}"><table class="doc-table${ctx.tableClass ? ` ${ctx.tableClass}` : ""}"><caption id="${id}">${esc(data.caption)}</caption><thead><tr>${head}</tr></thead><tbody>${body}</tbody></table></div>`;
}
