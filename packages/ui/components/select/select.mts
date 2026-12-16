// Select component renderer (TypeScript, erasable syntax: the only runtime import is ../../util.mts; the Select type comes from select.contract.mts as a type-only import).
// `render(data)` takes validated Select data and returns the native <select> markup; the style is select.css. `ctx` is accepted for the shared renderer signature and unused.
import { escape } from "../../util.mts";
import type { Select } from "./select.contract.mts";

export function render(data: Pick<Select, "name" | "options">, _ctx?: unknown): string {
  const options = data.options.map((o) => `<option${o.value === undefined ? "" : ` value="${escape(o.value)}"`}${o.selected ? " selected" : ""}>${escape(o.label)}</option>`).join("");
  return `<select class="wlg-select" name="${escape(data.name)}">${options}</select>`;
}
