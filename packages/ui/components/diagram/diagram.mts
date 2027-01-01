import { labelsFor } from "../../labels.mts";
import { escape } from "../../util.mts";
import type { TrustedHtml } from "../../util.mts";
import type { Diagram } from "./diagram.contract.mts";

type Ctx = { n: number; svg: TrustedHtml; hash: string; digest: string; lang?: string };

/** Split on line breaks and drop hand-typed numbering because the list numbers itself. */
export function alternativeItems(text: string): string[] {
  const items = String(text).split(/\r\n|\r|\n/).map((l) => l.trim().replace(/^\d{1,3}[.)]\s+/, "").trim()).filter((l) => l !== "");
  return items.length > 0 ? items : [String(text).trim()];
}

/** Wrap the pipeline's audited SVG as-is. The Mermaid source is not rendered here. */
export function render(c: Pick<Diagram, "title" | "textAlternative">, ctx: Ctx): string {
  for (const key of ["svg", "hash", "digest"] as const) if (typeof ctx?.[key] !== "string") throw new Error(`diagram: ctx.${key} is required (a string); the generator supplies the audited svg, hash and digest`);
  const cap = `diagram-${ctx.n}-caption`;
  const txt = `diagram-${ctx.n}-text`;
  const items = alternativeItems(c.textAlternative).map((t) => `<li>${escape(t)}</li>`).join("");
  return `<figure class="wlg-figure" data-wlg-diagram-hash="${ctx.hash}" data-wlg-svg-digest="${ctx.digest}"><div class="wlg-figure__art">${ctx.svg}</div><figcaption id="${cap}">${escape(c.title)}</figcaption><p class="wlg-label" id="${txt}-label">${labelsFor(ctx.lang).textAlternative}</p><ol class="wlg-figure__alt" id="${txt}" aria-labelledby="${txt}-label">${items}</ol></figure>`;
}
