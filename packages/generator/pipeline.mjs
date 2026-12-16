// manifest -> validated components -> HTML (built fully in memory) -> atomic write.
import { readFile, realpath, stat, writeFile, rename, unlink } from "node:fs/promises";
import { randomBytes } from "node:crypto";
import { basename, dirname, join, resolve } from "node:path";
import { loadRegistry } from "../ui/registry.mts";
import { resolveTheme, resolveThemeWithVariants, themeRoles } from "../ui/themes/resolve.mjs";
import validatePage from "./validators/page.mjs";
import validateSection from "./validators/section.mjs";
import validateModalRef from "./validators/modal-ref.mjs";
import validateTabsRef from "./validators/tabs-ref.mjs";
import { loadHighlighter, ToolError } from "./highlight.mjs";
import { checkReferenceSyntax, resolveConfined } from "./paths.mjs";
import { renderPage } from "./render.mjs";
import { leavesOf } from "./sections.mjs";
import { buildTree, compositionIssues, compositionPlacement, mergedDocumentProblem } from "./composition.mjs";
import { loadCopyAssets, loadDesignAssets, loadDialogAssets, loadNavigationAssets, loadPickerAssets, DesignAssetError } from "./design-assets.mjs";

export class GenError extends Error {
  /** @param {"parse"|"schema"|"read"|"reference"|"composition"|"output"|"highlight"|"diagram"} kind */
  constructor(kind, file, pointer, message) {
    super(message);
    this.kind = kind;
    this.file = file;
    this.pointer = pointer;
  }
  format() {
    return `error [${this.kind}] ${this.file}${this.pointer ? ` ${this.pointer}` : ""}: ${this.message}`;
  }
}

const decoder = new TextDecoder("utf-8", { fatal: true });

async function loadJson(file, kind = "read") {
  let bytes;
  try {
    bytes = await readFile(file);
  } catch (e) {
    throw new GenError(kind, file, "", `cannot read file (${e.code ?? e.message})`);
  }
  try {
    return JSON.parse(decoder.decode(bytes));
  } catch (e) {
    throw new GenError("parse", file, "", `invalid JSON: ${e.message}`);
  }
}

function schemaCheck(validate, data, file) {
  if (validate(data)) return;
  const msgs = validate.errors.map((er) => {
    let ptr = er.instancePath;
    if (er.keyword === "required") ptr += `/${er.params.missingProperty}`;
    if (er.keyword === "additionalProperties") ptr += `/${er.params.additionalProperty}`;
    return `${ptr || "/"}: ${er.message}`;
  });
  throw new GenError("schema", file, "", "\n  " + msgs.join("\n  "));
}

async function loadComponentValidators() {
  const { components } = loadRegistry();
  // The validator builder writes one standalone module per manifest name, not per block type.
  const load = async ({ name }) => (await import(`./validators/${encodeURIComponent(name)}.mjs`)).default;
  const byType = new Map();
  for (const manifest of components.values()) {
    if (manifest.pageBlock) byType.set(manifest.pageBlock.type, manifest.name === "modal" ? validateModalRef : manifest.name === "tabs" ? validateTabsRef : await load(manifest));
  }
  return {
    byType,
    fallback: byType.get(components.get("note").pageBlock.type),
    // Form has a contract but is not a page block.
    form: await load(components.get("form")),
  };
}

async function canonicalTarget(output) {
  try {
    return await realpath(output);
  } catch (e) {
    if (e.code !== "ENOENT") throw e;
    return join(await realpath(dirname(output)), basename(output));
  }
}

async function sameFile(a, b) {
  try {
    const [x, y] = await Promise.all([stat(a, { bigint: true }), stat(b, { bigint: true })]);
    return x.ino !== 0n && x.ino === y.ino && x.dev === y.dev;
  } catch {
    return false;
  }
}

/**
 * Resolves one local reference (manifest component, or a section's ref block), validates its shape and, for a modal, its Form slot.
 * Returns { component, real }. A section's own refs may only target note, code, diagram, modal, table or comparison.
 */
async function loadReference({ ref, ownerFile, pointer, rootReal, sources, inSection, inPanel = false, validators }) {
  const parent = inPanel ? "tab-panel" : inSection ? "section" : "document";
  const bad = checkReferenceSyntax(ref);
  if (bad) throw new GenError("reference", ownerFile, pointer, `${bad}: ${JSON.stringify(ref)}`);
  const hit = await resolveConfined(rootReal, ref);
  if (!hit.ok) throw new GenError("reference", ownerFile, pointer, `${hit.message}: ${JSON.stringify(ref)}`);
  let component = await loadJson(hit.real);
  const type = component?.type;
  const recognized = type === "section" || type === "form" || validators.byType.has(type);
  if (recognized && compositionPlacement(parent, "content", type) === "rejected") {
    const message = inPanel
      ? `${JSON.stringify(ref)} is a ${JSON.stringify(type)}, which is not accepted in a tabs panel; a panel may reference only ${[...validators.byType.keys()].filter((t) => t !== "tabs" && compositionPlacement("tab-panel", "content", t) === "accepted").join(", ")}`
      : component?.type === "form"
      ? (inSection
        ? `${JSON.stringify(ref)} is a "form", which is only valid as the body.ref of a modal; a section may reference only note, code, diagram, modal, table or comparison`
        : `${JSON.stringify(ref)} is a "form", which is only valid as the body.ref of a modal, not as a top-level component`)
      : component?.type === "section"
        ? `${JSON.stringify(ref)} is a "section"; a section may reference only note, code, diagram, modal, table or comparison (sections are flat and do not nest)`
        : `${JSON.stringify(ref)} is a ${JSON.stringify(type)}, which is not accepted in ${inSection ? "section.content" : "document.content"}`;
    throw new GenError("composition", ownerFile, pointer, message);
  }
  if (inPanel && type === "tabs") {
    throw new GenError("composition", ownerFile, pointer, `${JSON.stringify(ref)} is a "tabs"; tabs do not nest, a panel may hold other components only`);
  }
  const validate = component?.type === "section"
    ? validateSection
    : validators.byType.get(component?.type) ?? validators.fallback;
  schemaCheck(validate, component, hit.real);
  if (component?.type === "modal") {
    // The single body slot: manifest-relative, confined, must be a Form. Nothing nests further (a Form has no references).
    const slot = "/body/ref";
    const fref = component.body.ref;
    const fbad = checkReferenceSyntax(fref);
    if (fbad) throw new GenError("reference", hit.real, slot, `${fbad}: ${JSON.stringify(fref)}`);
    const fhit = await resolveConfined(rootReal, fref);
    if (!fhit.ok) throw new GenError("reference", hit.real, slot, `${fhit.message}: ${JSON.stringify(fref)}`);
    const loaded = await loadJson(fhit.real);
    const actual = typeof loaded?.type === "string" ? loaded.type : "(none)";
    if (compositionPlacement("modal", "body", loaded?.type) !== "accepted") {
      throw new GenError("composition", hit.real, slot, `modal slot "body" expects a "form" but ${JSON.stringify(fref)} is "${actual}"`);
    }
    schemaCheck(validators.form, loaded, fhit.real);
    sources.push(fhit.real);
    const { body: _body, ...props } = component;
    component = { ...props, children: { body: [loaded] } };
  }
  if (component?.type === "tabs") {
    // Each panel reference is resolved like a section reference; `nested` lists the panel files in document (pre-order) order.
    const nested = [];
    const panel = [];
    for (let p = 0; p < component.panels.length; p++) {
      const content = [];
      for (let c = 0; c < component.panels[p].content.length; c++) {
        const leaf = await loadReference({ ref: component.panels[p].content[c].ref, ownerFile: hit.real, pointer: `/panels/${p}/content/${c}/ref`, rootReal, sources, inPanel: true, validators });
        sources.push(leaf.real);
        nested.push(leaf.real, ...leaf.nested);
        content.push(leaf.component);
      }
      panel.push({ type: "tab-panel", label: component.panels[p].label, children: { content } });
    }
    return { component: { type: "tabs", label: component.label, children: { panel } }, real: hit.real, nested };
  }
  return { component, real: hit.real, nested: [] };
}

export async function generate(manifestArg, outputArg) {
  const manifestFile = resolve(manifestArg);
  const output = resolve(outputArg);

  // 1. Manifest: read, parse, schema -- before any reference is touched.
  const page = await loadJson(manifestFile);
  schemaCheck(validatePage, page, manifestFile);

  // 2. References, confined to the manifest's (canonical) directory.
  const validators = await loadComponentValidators();
  const rootReal = await realpath(dirname(manifestFile));
  const sources = [await realpath(manifestFile)];
  const components = []; // top-level components; a section keeps its refs resolved as { ref, component }
  const sectionEntries = []; // { section, file } in document order
  const files = []; // per LEAF (every non-section component and every section ref, in document order)
  for (let i = 0; i < page.components.length; i++) {
    const hit = await loadReference({ ref: page.components[i], ownerFile: manifestFile, pointer: `/components/${i}`, rootReal, sources, inSection: false, validators });
    const component = hit.component;
    if (component?.type === "section") {
      const content = [];
      for (let j = 0; j < component.content.length; j++) {
        const block = component.content[j];
        if (!("ref" in block)) { content.push(block); continue; }
        const leaf = await loadReference({ ref: block.ref, ownerFile: hit.real, pointer: `/content/${j}/ref`, rootReal, sources, inSection: true, validators });
        sources.push(leaf.real);
        files.push(leaf.real, ...leaf.nested);
        content.push({ ref: block.ref, component: leaf.component });
      }
      const resolved = { ...component, content };
      sectionEntries.push({ section: resolved, file: hit.real });
      components.push(resolved);
    } else {
      files.push(hit.real, ...hit.nested);
      components.push(component);
    }
    sources.push(hit.real);
  }
  const issues = compositionIssues(buildTree({ page, components, files }));
  if (issues.length) throw new GenError("composition", manifestFile, "", "\n  " + issues.join("\n  "));
  const problem = mergedDocumentProblem({ page, components, files, sectionEntries });
  if (problem) throw new GenError("composition", problem.file, problem.pointer, problem.message);
  if (page.index === true && !sectionEntries.some((e) => e.section.level === 2 || e.section.level === 3)) {
    throw new GenError("composition", manifestFile, "/index", '"index": true needs at least one section of level 2 or 3 to derive the page index from');
  }
  const leaves = leavesOf(components);

  // 3. Output guards (still before any tool is loaded).
  let target;
  try {
    target = await canonicalTarget(output);
  } catch (e) {
    throw new GenError("output", output, "", `output directory is not usable (${e.code ?? e.message})`);
  }
  for (const src of sources) {
    if (src === target || (await sameFile(src, output))) {
      throw new GenError("output", output, "", `output would overwrite source file ${src}`);
    }
  }

  // 4. Highlight.js is loaded lazily, only now that all input is valid and only for non-plaintext code.
  let highlight;
  const firstIdx = leaves.findIndex((c) => c.type === "code" && c.language !== "plaintext");
  if (firstIdx >= 0) {
    let engine;
    try {
      engine = await loadHighlighter();
    } catch (e) {
      if (!(e instanceof ToolError)) throw e;
      throw new GenError("highlight", files[firstIdx], "/language", e.message);
    }
    const html = [];
    for (let i = 0; i < leaves.length; i++) {
      const c = leaves[i];
      if (c.type !== "code" || c.language === "plaintext") continue;
      const out = engine.highlight(c.language, c.source);
      if (out === null) {
        throw new GenError("highlight", files[i], "/language", `language ${JSON.stringify(c.language)} is not supported by Highlight.js ${engine.version}; choose a supported language or use "plaintext" explicitly`);
      }
      html[i] = out;
    }
    highlight = { html };
  }

  // The canonical design assets (core.css alone, the one shared sheet): read once; the diagram fallbacks come from core.css.
  let design;
  try {
    design = loadDesignAssets();
    design = design.map((asset) => asset.name === "core.css"
      ? { ...asset, css: (page.themePicker === true ? resolveThemeWithVariants : resolveTheme)(asset.css, page.theme) }
      : asset);
  } catch (e) {
    if (!(e instanceof DesignAssetError)) throw e;
    throw new GenError("read", e.file, "", e.message);
  }

  // 5. Mermaid is likewise loaded lazily, only for Diagram components, after all validation. The source is checked as text first (allowed types, no `%%{`
  //    directive, no front matter), before any tool is located. Each SVG is then turned into the canonical INLINE SVG (sentinel colours replaced by the closed
  //    `var(--role, fallback)` map, unmapped colours rejected) and audited by the separate strict inline audit (svg-audit-inline.mjs) before it is embedded. The
  //    inline SVG enters the page DOM: any failure rejects the run and leaves the previous output untouched.
  let diagrams;
  // Placement numbers: every leaf (table and comparison included) takes its 1-based position in document order, the same sequence render.mjs uses.
  const placement = leaves.map((_, i) => i + 1);
  const dIdx = leaves.map((c, i) => (c.type === "diagram" ? i : -1)).filter((i) => i >= 0);
  if (dIdx.length > 0) {
    const inline = await import("./svg-inline.mjs");
    const { auditInlineSvg } = await import("./svg-audit-inline.mjs");
    for (const i of dIdx) {
      const problem = inline.checkDiagramSource(leaves[i].source);
      if (problem) throw new GenError("diagram", files[i], "/source", problem);
    }
    const { locateTools, renderMermaid, DiagramToolError, MERMAID_CONFIG } = await import("./mermaid.mjs");
    let tools;
    try {
      tools = await locateTools();
    } catch (e) {
      if (!(e instanceof DiagramToolError)) throw e;
      throw new GenError("diagram", files[dIdx[0]], "/source", e.message);
    }
    let fallbacks;
    try {
      fallbacks = inline.paletteFallbacks(themeRoles(page.theme));
    } catch (e) {
      if (!(e instanceof inline.InlineSvgError)) throw e;
      throw new GenError("diagram", files[dIdx[0]], "/source", e.message);
    }
    diagrams = [];
    const usedIds = new Set();
    for (const i of dIdx) {
      const rootId = `wlg-diagram-${placement[i]}`; // the placement number, like the caption id
      const captionId = `diagram-${placement[i]}-caption`;
      let raw;
      try {
        raw = await renderMermaid(tools, leaves[i].source, process.env, { svgId: rootId });
      } catch (e) {
        if (!(e instanceof DiagramToolError)) throw e;
        throw new GenError("diagram", files[i], "/source", e.message);
      }
      let prepared;
      try {
        prepared = inline.prepareInlineSvg(raw, { rootId, captionId, fallbacks });
      } catch (e) {
        if (!(e instanceof inline.InlineSvgError)) throw e;
        throw new GenError("diagram", files[i], "/source", e.message.startsWith("generated SVG rejected") ? e.message : `generated SVG rejected, not embedded: ${e.message}`);
      }
      // Page-level check: ids are unique across every diagram on the page.
      const bad = auditInlineSvg(prepared.svg, { rootId, captionId, fallbacks, usedIds });
      if (bad) throw new GenError("diagram", files[i], "/source", `generated SVG rejected, not embedded: ${bad}`);
      diagrams[i] = { svg: prepared.svg, digest: inline.svgDigest(prepared.svg), hash: inline.diagramHash({ source: leaves[i].source, config: MERMAID_CONFIG, versions: tools.versions, fallbacks }) };
    }
  }

  // 6. Build the whole document in memory, then same-directory temp write + rename.
  // The Theme Picker assets are read only for a manifest that opts in (`themePicker: true`); flagless pages never touch them.
  let picker;
  if (page.themePicker === true) {
    try {
      picker = await loadPickerAssets();
    } catch (e) {
      if (!(e instanceof DesignAssetError)) throw e;
      throw new GenError("read", e.file, "", e.message);
    }
  }
  // The navigation assets (page index) are likewise read only for a manifest that opts in (`index: true`).
  let navigation;
  if (page.index === true) {
    try {
      navigation = loadNavigationAssets();
    } catch (e) {
      if (!(e instanceof DesignAssetError)) throw e;
      throw new GenError("read", e.file, "", e.message);
    }
  }
  // The shared dialog script is read only for a page that has a dialog: a modal component or the Theme Picker (the picker's open/close/guard is that script).
  let dialog;
  if (page.themePicker === true || leaves.some((c) => c.type === "modal")) {
    try {
      dialog = loadDialogAssets();
    } catch (e) {
      if (!(e instanceof DesignAssetError)) throw e;
      throw new GenError("read", e.file, "", e.message);
    }
  }
  // The shared copy script is read only for a page that has a code block (plaintext included: the copy button is not about highlighting).
  let copy;
  if (leaves.some((c) => c.type === "code")) {
    try {
      copy = loadCopyAssets();
    } catch (e) {
      if (!(e instanceof DesignAssetError)) throw e;
      throw new GenError("read", e.file, "", e.message);
    }
  }
  const html = renderPage(page, components, highlight, diagrams, design, picker, navigation, dialog, copy);
  const tmp = join(dirname(output), `.${basename(output)}.${process.pid}.${randomBytes(6).toString("hex")}.tmp`);
  try {
    await writeFile(tmp, html, { flag: "wx" });
    await rename(tmp, output);
  } catch (e) {
    await unlink(tmp).catch(() => {});
    throw new GenError("output", output, "", `cannot write output (${e.code ?? e.message})`);
  }
}
