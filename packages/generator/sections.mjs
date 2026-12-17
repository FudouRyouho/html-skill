// The `section` component: slug rule, composition checks and rendering. Pure and side-effect free (no I/O); the pipeline resolves
// references and the renderer embeds the result. Kept separable on purpose: removing the component means deleting this file,
// schemas/section.schema.json, its validator and the few call sites in pipeline.mjs / render.mjs (see docs/decisions.md).
//
// A resolved section is the validated JSON with each `{ ref }` block replaced by `{ ref, component }` (the loaded and validated target).

import { assignAnchors } from '../ui/document.mts';
export { assignAnchors, slugify } from '../ui/document.mts';

/** Component types a section may reference. A form is only valid as a modal's body.ref; sections do not nest. */
export const SECTION_REF_TYPES = Object.freeze(["note", "code", "diagram", "modal", "table", "comparison"]);

/** Resolved sections of a component list, in document order. */
export const sectionsOf = (components) => components.filter((c) => c.type === "section");

/** Leaf components (everything that is not a section, plus each section's resolved refs) in document order. This order defines placement numbers. */
export function leavesOf(components) {
  const out = [];
  // A tabs component is a leaf and so are the components in its panels, in pre-order (the order renderTree numbers them).
  const add = (node) => {
    out.push(node);
    for (const panel of node.children?.panel ?? []) for (const child of panel.children?.content ?? []) add(child);
  };
  for (const c of components) {
    if (c.type !== "section") add(c);
    else for (const b of c.content) if ("ref" in b) add(b.component);
  }
  return out;
}

function* linksIn(text, pointer) {
  if (Array.isArray(text)) for (let k = 0; k < text.length; k++) if ("link" in text[k]) yield { target: text[k].link, pointer: `${pointer}/${k}/link` };
}
function* linksOfBlock(b, i) {
  const p = `/content/${i}`;
  if (b.type === "paragraph") yield* linksIn(b.text, `${p}/text`);
  else if (b.type === "list") for (let k = 0; k < b.items.length; k++) yield* linksIn(b.items[k], `${p}/items/${k}`);
}
// A body cell is either a plain Cell or { span, cell: Cell } (colspan); never an array (a run array is handled by linksIn itself).
const isSpanCell = (c) => c !== null && typeof c === "object" && !Array.isArray(c) && "span" in c;
function* linksOfTable(t) {
  for (let r = 0; r < t.rows.length; r++) for (let c = 0; c < t.rows[r].length; c++) {
    const raw = t.rows[r][c];
    yield* isSpanCell(raw) ? linksIn(raw.cell, `/rows/${r}/${c}/cell`) : linksIn(raw, `/rows/${r}/${c}`);
  }
}

const unknownLink = (target) => `link target ${JSON.stringify(target)} is not a section anchor of this document (anchors come from the section titles by the slug rule, written without '#')`;

/** Legacy checks not supplied by UI document validation. */
export function legacyTablePrecheck(b, file) {
  const noun = b.type === "comparison" ? "comparison" : "table";
  if (b.columns.length < 1) return { file, pointer: "/columns", message: `a ${noun} needs at least one column` };
  if (b.rows.length < 1) return { file, pointer: "/rows", message: `a ${noun} needs at least one row` };
  return null;
}

/**
 * Composition checks the schema cannot express. `entries` = [{ section, file }] in document order; `tables` = [{ table, file }], every table or comparison leaf
 * (top-level or referenced from a section) in document order. A table problem is reported against the table's own file, with a pointer inside it.
 * Returns the first problem as { file, pointer, message }, or null.
 */
export function checkSections(entries, tables = []) {
  let prev = null;
  for (const { section: s, file } of entries) {
    if (prev === null && s.level !== 2) return { file, pointer: "/level", message: `the first section must be level 2 (the page title is level 1), found level ${s.level}` };
    if (prev !== null && s.level > prev + 1) return { file, pointer: "/level", message: `heading level jumps from ${prev} to ${s.level}; use level ${prev + 1} in between` };
    prev = s.level;
  }
  for (const { table: b, file } of tables) {
    const noun = b.type === "comparison" ? "comparison" : "table";
    const precheck = legacyTablePrecheck(b, file);
    if (precheck) return precheck;
    const rowHeaders = b.type === "comparison" || b.rowHeaders === true;
    for (let r = 0; r < b.rows.length; r++) {
      const row = b.rows[r];
      if (rowHeaders && row.length > 0 && isSpanCell(row[0])) return { file, pointer: `/rows/${r}/0`, message: `${noun} row ${r}'s first cell is the row header and cannot span columns` };
      let total = 0;
      for (const cell of row) total += isSpanCell(cell) ? cell.span : 1;
      if (total !== b.columns.length) return { file, pointer: `/rows/${r}`, message: `${noun} row ${r} has ${total} column${total === 1 ? "" : "s"} of cells (spans counted) but there are ${b.columns.length} columns` };
    }
    // A comparison's recommended column is a 0-based index into `columns`; column 0 holds the criteria (the schema checks integer and minimum 1, the upper bound needs columns.length).
    if (b.type === "comparison" && b.recommended !== undefined && b.recommended >= b.columns.length) {
      return { file, pointer: "/recommended", message: b.columns.length < 2 ? "a comparison needs at least two columns (the criteria and one option) to recommend one" : `comparison recommended column ${b.recommended} is outside the ${b.columns.length} columns; use an index from 1 to ${b.columns.length - 1} (column 0 holds the criteria)` };
    }
  }
  // Link targets are checked once the anchors exist (they come from the slug rule, not from the raw titles).
  const anchors = assignAnchors(entries.map((e) => e.section.title));
  const known = new Set(anchors);
  for (const { section: s, file } of entries) {
    for (let i = 0; i < s.content.length; i++) {
      for (const l of linksOfBlock(s.content[i], i)) {
        if (!known.has(l.target)) return { file, pointer: l.pointer, message: unknownLink(l.target) };
      }
    }
  }
  for (const { table, file } of tables) {
    for (const l of linksOfTable(table)) if (!known.has(l.target)) return { file, pointer: l.pointer, message: unknownLink(l.target) };
  }
  return null;
}

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// Inline code: <wbr> after / . - _ (except at the very end) offers natural break points (a path breaks at its separators, not inside a name). <wbr> adds no
// character, so selection and copy text are unchanged; the escaped text is otherwise exactly esc().
const codeRun = (s) => esc(s).replace(/[/.\-_](?!$)/g, "$&<wbr>");

/** Inline markup of a text value (string or runs). Exported: it is the `ctx.runs` the generator hands to the Table module, which cannot resolve link runs itself. */
export function runs(text) {
  if (typeof text === "string") return esc(text);
  return text.map((r) => ("code" in r ? `<code class="doc-code">${codeRun(r.code)}</code>` : "link" in r ? `<a class="doc-link" href="#${esc(r.link)}">${esc(r.text)}</a>` : esc(r.text))).join("");
}

// Adapter CSS (layout glue only; colours, spacing and type come from the canonical tokens). Emitted only when the page has a section.
// Selectors are class-scoped so that the note/code/modal markup placed inside a section is never restyled.
export const SECTION_CSS = `.doc-section{margin:var(--section-gap) 0}
.doc-section>:is(h2,h3,h4){margin:0 0 var(--pair-gap);overflow-wrap:break-word}
.doc-section>h4{font:600 var(--text-h4)/1.3 var(--serif)}
.doc-section>h3{font-size:var(--text-h3)}
.doc-p{margin:var(--pair-gap) 0;overflow-wrap:break-word}
.doc-list{margin:var(--pair-gap) 0;padding-inline-start:1.5rem}
.doc-list li{margin:var(--space-1) 0;overflow-wrap:break-word}
.doc-code{font-family:var(--mono);font-size:.92em;padding:.1em .3em;border:1px solid var(--line);border-radius:.25em;background:var(--surface);overflow-wrap:break-word}
.doc-link{color:inherit;overflow-wrap:break-word;text-underline-offset:.2em}`;

/**
 * One resolved section. `anchor` is its id; `ctx.renderRef(block)` renders a resolved ref block (it owns the placement counter);
 * Tables are components now: a table is a ref block like a note, rendered by `ctx.renderRef` through packages/ui/components/table/table.mts.
 */
export function renderSectionContent(b) {
  if (b.type === "paragraph") return `<p class="doc-p">${runs(b.text)}</p>`;
  return `<${b.ordered ? "ol" : "ul"} class="doc-list">${b.items.map((t) => `<li>${runs(t)}</li>`).join("")}</${b.ordered ? "ol" : "ul"}>`;
}

export function renderSectionParts(s, anchor, body) {
  const tag = `h${s.level}`;
  return `<section class="doc-section" aria-labelledby="${esc(anchor)}"><${tag} id="${esc(anchor)}">${esc(s.title)}</${tag}>\n${body.join("\n")}\n</section>`;
}

export function renderSection(s, anchor, ctx) {
  return renderSectionParts(s, anchor, s.content.map((b) => "ref" in b ? ctx.renderRef(b) : renderSectionContent(b)));
}
