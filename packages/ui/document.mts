import type { Node, TreeIssue } from './tree.mts';

export function slugify(title: string): string {
  const s = String(title).normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, "-").replace(/^-+|-+$/g, "").normalize("NFC");
  return s === "" ? "section" : s;
}

const RESERVED_IDS = new Set(["wlg-pn-title", "theme-dialog", "theme-dialog-h", "theme-open"]);
const GENERATED_SPACE = /^wlg-(?:diagram|code)-\d+(?:[-_].*)?$/;
const reserved = (id: string) => RESERVED_IDS.has(id) || /^(diagram-\d+-(caption|text|text-label)|modal-\d+-(dialog|title|form|field|error|result)|table-\d+-caption)$/.test(id);

/** Assign unique, non-reserved anchors in title order. */
export function assignAnchors(titles: readonly string[]): string[] {
  const used = new Set<string>();
  return titles.map((title) => {
    let base = slugify(title);
    let id = base;
    for (let k = 2; used.has(id) || reserved(id) || GENERATED_SPACE.test(id); k++) {
      if (GENERATED_SPACE.test(id) && !base.startsWith("section-")) { base = `section-${slugify(title)}`; id = base; k = 1; continue; }
      id = `${base}-${k}`;
    }
    used.add(id);
    return id;
  });
}

/** Resolve in-document links after tree and component validation. */
export function validateDocumentLinks(tree: Node): TreeIssue[] {
  const sections = (tree.children?.content ?? []).map((node, index) => ({ node, index })).filter(({ node }) => node.type === 'section');
  const known = new Set(assignAnchors(sections.map(({ node }) => node.title as string)));
  const issues: TreeIssue[] = [];
  function links(value: unknown, path: string): void {
    if (!Array.isArray(value)) return;
    value.forEach((run, i) => {
      if ('link' in run && !known.has(run.link)) {
        issues.push({ code: 'unknown-link', path: `${path}/${i}/link`, message: `link target ${JSON.stringify(run.link)} is not a section anchor of this document (anchors come from the section titles by the slug rule, written without '#')` });
      }
    });
  }
  for (const { node, index } of sections) {
    (node.children?.content ?? []).forEach((block, i) => {
      const path = `/children/content/${index}/children/content/${i}`;
      if (block.type === 'paragraph') links(block.text, `${path}/text`);
      else if (block.type === 'list') (block.items as unknown[]).forEach((item, k) => links(item, `${path}/items/${k}`));
    });
  }
  function visit(current: Node, path: string): void {
    if (current.type === 'table' || current.type === 'comparison') {
      (current.rows as unknown[][]).forEach((row, r) => row.forEach((cell, c) => {
        const wrapped = isSpanCell(cell);
        links(wrapped ? (cell as { cell: unknown }).cell : cell, wrapped ? `${path}/rows/${r}/${c}/cell` : `${path}/rows/${r}/${c}`);
      }));
    }
    for (const [slot, children] of Object.entries(current.children ?? {})) {
      const key = slot.replaceAll('~', '~0').replaceAll('/', '~1');
      children.forEach((child, i) => visit(child, `${path}/children/${key}/${i}`));
    }
  }
  visit(tree, '');
  return issues;
}

// A body cell is either a plain Cell or { span, cell: Cell } (colspan); never an array (a run array is handled by links/runs itself).
const isSpanCell = (c: unknown): c is { span: number; cell: unknown } => c !== null && typeof c === 'object' && !Array.isArray(c) && 'span' in c;

/** Validate table composition after tree placement and component shape validation. */
export function validateDocumentTables(tree: Node): TreeIssue[] {
  const issues: TreeIssue[] = [];
  function visit(current: Node, path: string): void {
    if (current.type === 'table' || current.type === 'comparison') {
      const columns = current.columns as string[];
      const rows = current.rows as unknown[][];
      const noun = current.type;
      const rowHeaders = noun === 'comparison' || current.rowHeaders === true;
      for (const [r, row] of rows.entries()) {
        if (rowHeaders && row.length > 0 && isSpanCell(row[0])) {
          issues.push({ code: 'table-row-width', path: `${path}/rows/${r}/0`, message: `${noun} row ${r}'s first cell is the row header and cannot span columns` });
          continue;
        }
        const total = row.reduce((sum: number, cell) => sum + (isSpanCell(cell) ? cell.span : 1), 0);
        if (total !== columns.length) issues.push({ code: 'table-row-width', path: `${path}/rows/${r}`, message: `${noun} row ${r} has ${total} column${total === 1 ? '' : 's'} of cells (spans counted) but there are ${columns.length} columns` });
      }
      const recommended = current.recommended as number | undefined;
      if (noun === 'comparison' && recommended !== undefined && recommended >= columns.length) {
        issues.push({ code: 'comparison-recommended-range', path: `${path}/recommended`, message: columns.length < 2 ? 'a comparison needs at least two columns (the criteria and one option) to recommend one' : `comparison recommended column ${recommended} is outside the ${columns.length} columns; use an index from 1 to ${columns.length - 1} (column 0 holds the criteria)` });
      }
    }
    for (const [slot, children] of Object.entries(current.children ?? {})) {
      const key = slot.replaceAll('~', '~0').replaceAll('/', '~1');
      children.forEach((child, i) => visit(child, `${path}/children/${key}/${i}`));
    }
  }
  visit(tree, '');
  return issues;
}

/** Validate a document after validateTree and component schema validation have succeeded. */
export function validateDocument(tree: Node): TreeIssue[] {
  return [...validateDocumentHeadings(tree), ...validateDocumentTables(tree), ...validateDocumentLinks(tree)];
}

/** Validate headings on an already expanded and schema-valid document tree. */
export function validateDocumentHeadings(tree: Node): TreeIssue[] {
  const issues: TreeIssue[] = [];
  let prev: number | null = null;
  for (const [i, section] of (tree.children?.content ?? []).entries()) {
    if (section.type !== 'section') continue;
    const level = section.level as number;
    const path = `/children/content/${i}/level`;
    if (prev === null && level !== 2) issues.push({ code: 'first-heading-level', path, message: `the first section must be level 2 (the page title is level 1), found level ${level}` });
    else if (prev !== null && level > prev + 1) issues.push({ code: 'heading-level-jump', path, message: `heading level jumps from ${prev} to ${level}; use level ${prev + 1} in between` });
    prev = level;
  }
  return issues;
}
