// Renders the standalone page. All untrusted text goes through escapeHtml or JSON-in-script escaping; no external assets.
import { createRequire } from "node:module";
import { basename } from "node:path";
import { loadRegistry } from "../ui/registry.mts";
import { renderTree } from "../ui/render-tree.mts";
import { buildTree } from "./composition.mjs";
import { loadComponentCss, loadComponentScript, loadDesignAssets, loadDialogAssets } from "./design-assets.mjs";
import { SECTION_CSS, assignAnchors, leavesOf, renderSectionContent, renderSectionParts, runs, sectionsOf } from "./sections.mjs";
import { indexEntries } from "./page-index.mjs";

export function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

/** JSON for a <script type="application/json"> body. JSON.stringify keeps CR/LF/NUL/lone surrogates as escapes; `<` also guards </script and <!--. */
export function jsonForScript(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

// The generator's composition glue interleaves with manifest cssOrder keys; the picker assets and their glue come last.
const ADAPTER_CSS_ORDER = 20;
const SECTION_CSS_ORDER = 40;
const NAV_ADAPTER_CSS_ORDER = 91;
const PICKER_CSS_ORDER = 100;
const PICKER_ADAPTER_CSS_ORDER = 101;

// The dialog script is a shared UI root asset; the picker scripts come from the design kit in loader order.
const DIALOG_JS_ORDER = 20;
const PICKER_JS_ORDER = 100;

// Layout glue the canonical sheets do not define (reading column).
const ADAPTER_CSS = `main{max-width:42rem;margin:0 auto;padding:var(--section-gap) var(--gutter)}`;

const registry = loadRegistry();
const requireEsm = createRequire(import.meta.url);
const renderers = new Map();
const blockRenderers = new Map();
const componentByBlockType = new Map();
for (const { name, renderer, pageBlock } of registry.components.values()) {
  if (!renderer) continue;
  const { render } = requireEsm(registry.path(name, renderer));
  renderers.set(name, render);
  if (pageBlock) {
    if (blockRenderers.has(pageBlock.type)) throw new Error(`Duplicate pageBlock type ${JSON.stringify(pageBlock.type)}`);
    blockRenderers.set(pageBlock.type, render);
    componentByBlockType.set(pageBlock.type, name);
  }
}
const pageIndexRender = renderers.get("page-index");
const documentRender = renderers.get("document");
const { checkInline } = requireEsm(registry.path("document", registry.components.get("document").renderer));

// Build contexts from declared host services, not from component names.
export function createPageBlockContexts(manifests, adapters) {
  const contexts = new Map();
  for (const { pageBlock, needs = [] } of manifests) {
    if (!pageBlock) continue;
    const { type, context } = pageBlock;
    if (contexts.has(type)) throw new Error(`Duplicate pageBlock type ${JSON.stringify(type)}`);
    if (context !== undefined && context !== 'none') throw new Error(`Unknown placement context ${JSON.stringify(context)}`);
    for (const service of needs) {
      if (typeof adapters[service] !== 'function') throw new Error(`Missing or unimplemented service ${JSON.stringify(service)}`);
    }
    contexts.set(type, (n, i) => {
      if (context === 'none' && needs.length === 0) return undefined;
      const result = context === 'none' ? {} : { n };
      for (const service of needs) Object.assign(result, adapters[service](i));
      return result;
    });
  }
  return contexts;
}

// Theme Picker (opt-in, `themePicker: true`). The picker's own CSS/JS come from the design assets (see design-assets.mjs). Its trigger (data-wlg-modal-open) is opened
// by the shared dialog script (packages/ui/dialog.js, one per page, also used by the document modal): close-with-value, focus return, scroll lock and the one-dialog guard
// are there, and the picker (theme-picker.js) reacts to its open/dismiss/confirm events. This generator keeps no picker script of its own.
// Layout glue for the picker header on a generated page: its width is the design default (the available page width, up to 72rem;
// theme-picker.css), and without JavaScript the trigger would do nothing, so it is not shown.
const PICKER_ADAPTER_CSS = `html:not(.wlg-js) .tp-trigger{display:none}`;

// Layout glue for the page index (emitted only with `index: true`, after page-index.css). The 42rem reading column is below the 46rem breakpoint
// of page-index.css, so with an index the page container is widened to 72rem (the picker bar's maximum) and left-anchored (not centered like
// the plain reading page): the index sits flush against the gutter, and the text column fills the rest of that 72rem budget (56rem, still a
// comfortable measure) instead of leaving a dead gap in its own grid track. Whatever the viewport has beyond the 72rem budget is reserved,
// deliberately, as free space on the right (future floating content), rather than split into two accidental margins either side of a centered block.
// Below the breakpoint page-index.css stacks the index as before.
// Above a 75rem viewport (decided on the "Document page" board), the 72rem container budget is lifted (main's padding alone keeps the gutter
// inset) and the layout grid gains a third column: index | body | deliberately reserved space for future floating content, which only exists
// because the container itself is no longer capped. The reading column widens to 64rem and centers within its track. Below 75rem the two
// lines above are unchanged (the existing left-anchored 56rem behavior already shipped).
const NAV_ADAPTER_CSS = `main{max-width:calc(var(--page-max) + 2 * var(--gutter));margin-inline:0}
.wlg-pn-body{max-width:56rem}
@media(min-width:75rem){
main{max-width:100%}
.wlg-pn-layout{grid-template-columns:minmax(14rem,18rem) minmax(0,3fr) minmax(0,1fr)}
.wlg-pn-body{max-width:64rem;margin-inline:auto}
}`;

function neededComponents(placed, picker, navigation) {
  const needed = new Set(placed);
  // Generator policy: the picker uses the shared Modal rules, and the index is flag-driven rather than a page block.
  if (picker) needed.add("modal");
  if (navigation) needed.add("page-index");
  // Set iteration also visits newly added dependencies, once each, including through cycles.
  for (const name of needed) {
    for (const dependency of registry.components.get(name).uses ?? []) needed.add(dependency);
  }
  return needed;
}

function pageStyles(needed, sections, picker, navigation) {
  const entries = [{ key: ADAPTER_CSS_ORDER, text: ADAPTER_CSS }];
  for (const name of needed) {
    const { css, cssOrder } = registry.components.get(name);
    if (!css || cssOrder === undefined) continue;
    const text = (name === "page-index" ? navigation?.css : undefined) ?? loadComponentCss(name, undefined, css);
    entries.push({ key: cssOrder, text: `/* ui component: ${basename(css)} */\n${text}` });
  }
  if (sections.length > 0 || needed.has("table")) entries.push({ key: SECTION_CSS_ORDER, text: SECTION_CSS });
  if (navigation) entries.push({ key: NAV_ADAPTER_CSS_ORDER, text: NAV_ADAPTER_CSS });
  if (picker) {
    entries.push({ key: PICKER_CSS_ORDER, text: picker.css.map((a) => `/* canonical design asset: ${a.name} */\n${a.css}`).join("\n") });
    entries.push({ key: PICKER_ADAPTER_CSS_ORDER, text: PICKER_ADAPTER_CSS });
  }
  return entries.sort((a, b) => a.key - b.key).map(({ text }) => text).join("\n");
}

function pageScripts(needed, placed, picker, navigation, dialog, copy) {
  // Reuse assets the pipeline has already read and checked; other scripts load through the same component loader.
  const preloaded = new Map([["code", copy?.js[0]?.js], ["page-index", navigation?.js]]);
  const entries = [];
  for (const name of needed) {
    const { clientScript, jsOrder, banner, clientScriptEmbed } = registry.components.get(name);
    if (!clientScript || jsOrder === undefined) continue;
    // Copy and form behavior belong to actual leaf placements, not shared styles (notably the picker dialog).
    if ((name === "code" || name === "modal") && !placed.has(name)) continue;
    if (name === "page-index" && !navigation) continue;
    entries.push({ key: jsOrder, banner, code: preloaded.get(name) ?? loadComponentScript(name), ...(clientScriptEmbed === "module" ? { type: "module" } : {}) });
  }
  if (placed.has("modal") || picker) {
    for (const { js } of (dialog ?? loadDialogAssets()).js) {
      entries.push({ key: DIALOG_JS_ORDER, banner: "ui: dialog.js", code: js });
    }
  }
  for (const { name, js } of picker?.js ?? []) {
    entries.push({ key: PICKER_JS_ORDER, banner: `design asset: ${name}`, code: js });
  }
  return entries.sort((a, b) => a.key - b.key).map(({ banner = false, code, type }) => ({ banner, content: code, ...(type ? { type } : {}) }));
}

/** @param diagrams optional `{ svg, hash }` per diagram (audited inline SVG text and its identity hash) indexed like the leaves, supplied only when a diagram exists
 * @param highlight optional { html: string[] indexed like components } supplied only when a non-plaintext block exists
 * @param picker optional Theme Picker assets from loadPickerAssets(), supplied only when the manifest sets themePicker: true
 * @param navigation optional page-index assets from loadNavigationAssets() ({ css, js }: the page-index component stylesheet and script), supplied only when the manifest sets index: true
 * @param dialog optional shared dialog script from loadDialogAssets(), supplied when the page has a dialog (a modal component or the Theme Picker); read here if omitted
 * @param copy optional shared copy script from loadCopyAssets(), supplied when the page has a code block; read here if omitted */
export function renderPage(page, components, highlight, diagrams, design = loadDesignAssets(), picker = undefined, navigation = undefined, dialog = undefined, copy = undefined) {
  // Check even supplied assets that this particular page does not use, before callbacks.
  design.forEach((a, i) => checkInline(a.css, 'style', `design[${i}].css`));
  picker?.css?.forEach((a, i) => checkInline(a.css, 'style', `picker.css[${i}].css`));
  picker?.js?.forEach((a, i) => checkInline(a.js, 'script', `picker.js[${i}].js`));
  if (navigation) {
    checkInline(navigation.css, 'style', 'navigation.css');
    checkInline(navigation.js, 'script', 'navigation.js');
  }
  dialog?.css?.forEach((a, i) => checkInline(a.css, 'style', `dialog.css[${i}].css`));
  dialog?.js?.forEach((a, i) => checkInline(a.js, 'script', `dialog.js[${i}].js`));
  copy?.css?.forEach((a, i) => checkInline(a.css, 'style', `copy.css[${i}].css`));
  copy?.js?.forEach((a, i) => checkInline(a.js, 'script', `copy.js[${i}].js`));
  const designCss = design.map((a) => `/* ui: ${a.name} */\n${a.css}`).join("\n");
  const lang = page.lang ?? "en";
  // Placement numbers and the highlight/diagram arrays are indexed by LEAF (every non-section component and every section ref, in
  // document order); without sections the leaves are exactly the components, so the output is unchanged.
  const leaves = leavesOf(components);
  const placed = new Set(leaves.map(({ type }) => componentByBlockType.get(type)));
  const needed = neededComponents(placed, picker, navigation);
  // Every leaf (note, code, diagram, modal, table) takes the next number of ONE common placement sequence in document order; code, diagram, modal and
  // table ids (wlg-code-N, diagram-N, modal-N-*, table-N-caption) all use it.
  const contexts = createPageBlockContexts(registry.components.values(), {
    highlight: (i) => ({ highlighted: highlight?.html[i] }),
    'diagram-svg': (i) => {
      const value = diagrams?.[i];
      if (!value) throw new Error(`Missing diagram-svg service data for leaf ${i}`);
      const { svg, hash, digest } = value;
      return { svg, hash, digest };
    },
    'inline-runs': () => ({ runs }),
  });
  const sections = sectionsOf(components);
  const anchors = assignAnchors(sections.map((s) => s.title));
  let sectionNo = 0;
  const body = renderTree(buildTree({ page, components }), {
    renderLeaf: (c, n) => blockRenderers.get(c.type)(c, contexts.get(c.type)(n, n - 1)),
    renderComposite: (node, n, renderChild) => renderers.get(node.type)(node, { n, renderChild }),
    renderSectionContent,
    renderSection: (section, parts) => renderSectionParts(section, anchors[sectionNo++], parts),
  }, { separator: "\n" });
  const css = pageStyles(needed, sections, picker, navigation);
  const script = pageScripts(needed, placed, picker, navigation, dialog, copy);
  return documentRender({
    lang: escapeHtml(lang), title: escapeHtml(page.title),
    description: page.description ? escapeHtml(page.description) : undefined, designCss, css,
    pickerMarkup: picker ? `${picker.markup(page.title, page.theme)}\n` : "",
    body: navigation ? `<div class="wlg-pn-root"><div class="wlg-pn-layout">\n${pageIndexRender({ entries: indexEntries(sections, anchors) })}\n<div class="wlg-pn-body">\n${body}\n</div></div></div>` : body,
    scripts: script,
  });
}
