// Code component renderer (TypeScript: the only runtime imports are ../../util.mts and ../../labels.mts). `render(data, ctx)` takes validated Code data ({ type, language, source }) and returns the markup;
// the style is code.css (the single copy of every Code rule). ctx.n is the 1-based common placement number (the id is `wlg-code-<n>`); ctx.highlighted is the OPTIONAL
// already-highlighted inner HTML of `source` supplied by the generator (Highlight.js runs in the generator, not here): when it is absent the source is shown as plain escaped text.
// "plaintext" never uses ctx.highlighted.
//
// Markup: the canonical `wlg-code` classes and hooks (code.css, packages/ui/components/code/code.js). The only generator-only hook is `script.code-source`: the exact source as JSON, which the shared
// copy script copies verbatim (HTML parsing would turn CR LF in the visible text into LF). The focusable `pre` is `role="group"` named by `aria-label="<label>"` (a generic element
// cannot carry a name, and "region" would add a landmark per block; aria-labelledby on the visible label was measured in Edge to give the UPPERCASE name, because the label is shown
// with text-transform, while the button's aria-label is exact) and the copy button is `aria-label="Copy <label>"` (its visible text stays "Copy"). The copy button
// is hidden without JavaScript by code.css (html:not(.wlg-js)), so it carries no `hidden` attribute. Highlighted token colours come from the `--syntax-*` mapping in code.css; no
// Highlight.js stylesheet is shipped.

import { clientLabels, labelsFor } from "../../labels.mts";
import { escape, jsonForScript } from "../../util.mts";
import type { TrustedHtml } from "../../util.mts";
import type { Code } from "./code.contract.mts";

type Ctx = { n: number; highlighted?: TrustedHtml; lang?: string };

// The ONE small fixed display map for the language label of a code block (always shown, human readable).
// Keys are the Highlight.js names and aliases that documents use; an unknown key falls back to itself with its first letter capitalised.
// The code-block board writes the same words by hand; the board test (design/highlight-comparison.test.mjs) reads this map to keep them equal.
export const LANGUAGE_LABELS = Object.freeze({
  bash: "Shell", sh: "Shell", shell: "Shell",
  json: "JSON",
  ts: "TypeScript", typescript: "TypeScript",
  js: "JavaScript", javascript: "JavaScript",
  html: "HTML", css: "CSS", xml: "XML", sql: "SQL", http: "HTTP",
  md: "Markdown", markdown: "Markdown",
  diff: "Diff",
  plaintext: "Plain text",
  yaml: "YAML", yml: "YAML",
  python: "Python", py: "Python",
});

export function languageLabel(language: string): string {
  const key = String(language).toLowerCase();
  if (Object.hasOwn(LANGUAGE_LABELS, key)) return LANGUAGE_LABELS[key as keyof typeof LANGUAGE_LABELS];
  return language.charAt(0).toUpperCase() + language.slice(1);
}

export function render(c: Code, ctx: Ctx): string {
  const plain = c.language === "plaintext";
  const inner = plain || ctx.highlighted === undefined ? escape(c.source) : ctx.highlighted;
  const cls = plain ? "language-plaintext" : `hljs language-${escape(c.language)}`;
  const id = `wlg-code-${ctx.n}`;
  const t = labelsFor(ctx.lang);
  const label = plain ? t.plainText : escape(languageLabel(c.language));
  const client = clientLabels(t, { "data-wlg-copied": "copied", "data-wlg-copy-failed": "copyFailed" });
  return `<div class="wlg-code"><div class="wlg-code__bar"><span class="wlg-label">${label}</span><button type="button" class="wlg-button wlg-code__copy" data-wlg-copy="#${id}"${client} aria-label="${t.copy} ${label}">${t.copy}</button><span class="wlg-label" role="status" data-wlg-copy-status></span></div><pre tabindex="0" role="group" aria-label="${label}"><code id="${id}" class="${cls}">${inner}</code></pre><script type="application/json" class="code-source">${jsonForScript(c.source)}</script></div>`;
}
