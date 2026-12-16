// Adapt the generator's resolved file layout to the UI's inline tree for validation only.
import { catalogOf, loadRegistry } from "../ui/registry.mts";
import { placement, validateTree } from "../ui/tree.mts";
import { validateDocument } from "../ui/document.mts";
import { legacyTablePrecheck } from "./sections.mjs";

export function buildTree({ page, components }) {
  const { components: _refs, ...pageProps } = page;
  const leafNode = (component) => ({ ...component });
  const content = components.map((component) => {
    if (component.type !== "section") return leafNode(component);
    const { type, title, level } = component;
    return { type, title, level, children: {
      content: component.content.map((block) => "ref" in block ? leafNode(block.component) : { ...block }),
    } };
  });
  return { type: "document", ...pageProps, children: { content } };
}

// Sidecar only: file order follows the pipeline's leavesOf traversal.
export function sourceProvenance({ components, files, sectionEntries }) {
  const sources = new Map();
  let leafIndex = 0;
  let sectionIndex = 0;
  // A leaf takes the next file; the panels of a tabs component follow it in pre-order, like leavesOf.
  const leaf = (node, path) => {
    sources.set(path, { file: files[leafIndex++], pointer: "" });
    (node.children?.panel ?? []).forEach((panel, p) => {
      (panel.children?.content ?? []).forEach((child, c) => leaf(child, `${path}/children/panel/${p}/children/content/${c}`));
    });
  };
  components.forEach((component, i) => {
    const path = `/children/content/${i}`;
    if (component.type !== "section") {
      leaf(component, path);
      return;
    }
    const file = sectionEntries[sectionIndex++].file;
    sources.set(path, { file, pointer: "" });
    component.content.forEach((block, j) => {
      if ("ref" in block) leaf(block.component, `${path}/children/content/${j}`);
      else sources.set(`${path}/children/content/${j}`, { file, pointer: `/content/${j}` });
    });
  });
  return sources;
}

export function translateSourceIssue(sources, { path, message }) {
  let match;
  for (const [nodePath, source] of sources) {
    if ((path === nodePath || path.startsWith(`${nodePath}/`)) && (!match || nodePath.length > match.nodePath.length)) {
      match = { nodePath, source };
    }
  }
  if (!match) return undefined;
  return { file: match.source.file, pointer: match.source.pointer + path.slice(match.nodePath.length), message };
}

// Diagnostic only: UI validation omits nonempty dimension checks, so its
// issue order cannot determine the authoritative generator error in their presence.
// Inputs must already have passed tree placement and component schema validation.
export function compareDocumentValidation(input) {
  const sources = sourceProvenance(input);
  return validateDocument(buildTree(input)).map((issue) => {
    const translated = translateSourceIssue(sources, issue);
    if (!translated || typeof translated.file !== "string" || !translated.file) {
      throw new Error(`Missing source provenance for ${issue.path}`);
    }
    return translated;
  });
}

// Preserve UI issue order within each legacy validation phase for the pipeline.
export function mergedDocumentProblem(input) {
  const tree = buildTree(input);
  const sources = sourceProvenance(input);
  const tables = new Map();
  const sections = new Set();
  // Tables and comparisons are collected at any depth (top level, in a section, in a tabs panel), in document order.
  const collect = (node, path) => {
    if (node.type === "table" || node.type === "comparison") tables.set(path, node);
    for (const [slot, items] of Object.entries(node.children ?? {})) items.forEach((child, i) => collect(child, `${path}/children/${slot}/${i}`));
  };
  tree.children.content.forEach((node, i) => {
    const path = `/children/content/${i}`;
    if (node.type === "section") sections.add(path);
    collect(node, path);
  });
  const headings = [], tableIssues = new Map(), sectionLinks = [], tableLinks = [];
  const source = (path, message) => {
    const result = translateSourceIssue(sources, { path, message });
    if (!result || typeof result.file !== "string" || !result.file) throw new Error(`Missing source provenance for ${path}`);
    return result;
  };
  for (const issue of validateDocument(tree)) {
    const translated = source(issue.path, issue.message);
    const tablePath = [...tables.keys()].find((path) => issue.path.startsWith(`${path}/`));
    const sectionPath = [...sections].find((path) => issue.path.startsWith(`${path}/`));
    if (["first-heading-level", "heading-level-jump"].includes(issue.code) && sectionPath && issue.path === `${sectionPath}/level`) headings.push(translated);
    else if (["table-row-width", "comparison-recommended-range"].includes(issue.code) && tablePath) {
      if (!tableIssues.has(tablePath)) tableIssues.set(tablePath, []);
      tableIssues.get(tablePath).push(translated);
    } else if (issue.code === "unknown-link" && tablePath) tableLinks.push(translated);
    else if (issue.code === "unknown-link" && sectionPath) sectionLinks.push(translated);
    else throw new Error(`Unclassifiable document issue ${issue.code} at ${issue.path}`);
  }
  if (headings.length) return headings[0];
  for (const [path, table] of tables) {
    const { file } = source(path, "");
    const precheck = legacyTablePrecheck(table, file);
    if (precheck) return precheck;
    if (tableIssues.has(path)) return tableIssues.get(path)[0];
  }
  return sectionLinks[0] ?? tableLinks[0] ?? null;
}

let catalog;
const getCatalog = () => catalog ??= catalogOf(loadRegistry());
export function compositionPlacement(parent, slot, child) {
  return placement(getCatalog(), parent, slot, child);
}
export function compositionIssues(tree) {
  return validateTree(tree, getCatalog()).map(({ path, message }) => `${path}: ${message}`);
}
