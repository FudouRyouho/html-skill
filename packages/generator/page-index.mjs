// Page index entries for the optional `index: true` flag. Pure and side-effect free: sections in, entries out. The MARKUP is the UI library's Page index component
// (packages/ui/components/page-index/page-index.mts, render({ entries })); render.mjs hands it these entries. Only the derivation of the entries stays here, because it depends on the generator's sections and anchors.
// PROVISIONAL: the index schema is an open question (docs/generation.md); this is only the flag's derived list.
// Follows the contract in the system reference ("In-context navigation", system.md) and docs/components.md: a `nav.wlg-pn[data-wlg-pagenav]` with an open
// `details.wlg-pn__index` whose summary reads "Page index", one `ol.wlg-pn__list` of h2 links with h3 links nested in `ol.wlg-pn__sub`.
// page-index.js tracks only links whose target is the first element with that id and an h2/h3, which is what sections render.

/** Entries { level, title, anchor } of a document's sections in order; only levels 2 and 3 are indexed. This is the `data.entries` of the ui module's render(). */
export const indexEntries = (sections, anchors) => sections.map((s, i) => ({ level: s.level, title: s.title, anchor: anchors[i] })).filter((e) => e.level === 2 || e.level === 3);
