// Comparison delegates layout, escaping and runs to Table. Column 0 is always
// the criteria row header; an optional recommendation marks an option column.
import { render as tableRender } from "../table/table.mts";
import type { Comparison } from "./comparison.contract.mts";
import type { Cell } from "../table/table.contract.mts";

type ComparisonCtx = { n?: number; runs?: (cell: Cell) => string };

/** Fixed flag text; the tint is never the only signal. */
export const FLAG_TEXT = "Recommended";

export function render(data: Comparison, ctx: ComparisonCtx = {}): string {
  const { recommended } = data;
  if (recommended !== undefined && !(Number.isInteger(recommended) && recommended >= 1 && recommended < data.columns.length)) {
    throw new Error(`comparison: recommended must be an integer from 1 to ${data.columns.length - 1} (column 0 holds the criteria), got ${JSON.stringify(recommended)}`);
  }
  const column = (k: number) => (k === recommended ? { attrs: " data-pick", after: `<span class="wlg-compare__flag">${FLAG_TEXT}</span>` } : undefined);
  return tableRender({ ...data, type: "table", rowHeaders: true }, { ...ctx, tableClass: "wlg-compare", column });
}
