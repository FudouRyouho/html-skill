// Document index (wlg-pn), not the wlg-index dock. The generator supplies heading ids without '#'.
// Level 3 nests under the latest level 2; orphan level 3 entries and all other levels are ignored.
// The index is unique per page, so wlg-pn-title does not use a placement number.
import { escape as esc } from "../../util.mts";
import type { PageIndex } from "./page-index.contract.mts";

type Entry = PageIndex["entries"][number];

export function render(data: PageIndex, _ctx?: object): string {
  const items: { e: Entry; sub: Entry[] }[] = [];
  for (const e of data.entries) {
    if (e.level === 2) items.push({ e, sub: [] });
    else if (e.level === 3 && items.length > 0) items[items.length - 1].sub.push(e);
  }
  const link = (e: Entry) => `<a href="#${esc(e.anchor)}">${esc(e.title)}</a>`;
  const list = items
    .map(({ e, sub }) => `<li>${link(e)}${sub.length > 0 ? `<ol class="wlg-pn__sub">${sub.map((x) => `<li>${link(x)}</li>`).join("")}</ol>` : ""}</li>`)
    .join("");
  return `<nav class="wlg-pn" aria-label="On this page" data-wlg-pagenav><details class="wlg-pn__index" open><summary>Page index</summary><p class="wlg-pn__title" id="wlg-pn-title">On this page</p><ol class="wlg-pn__list" aria-labelledby="wlg-pn-title">${list}</ol></details></nav>`;
}
