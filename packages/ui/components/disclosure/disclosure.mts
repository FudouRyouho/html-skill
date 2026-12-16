// Disclosure renders a host-prepared child; it never interprets node data as HTML.
import { escape } from "../../util.mts";
import type { TrustedHtml } from "../../util.mts";
import type { Node } from "../../tree.mts";
import type { Disclosure } from "./disclosure.contract.mts";

export function render(data: Pick<Disclosure, "summary" | "children">, ctx: { renderChild: (child: Node) => TrustedHtml }): string {
  return `<details class="wlg-disclosure"><summary>${escape(data.summary)}</summary><div class="wlg-disclosure__body">${ctx.renderChild(data.children.body[0])}</div></details>`;
}
