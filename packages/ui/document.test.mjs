import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { assignAnchors as legacy, checkSections, slugify } from '../generator/sections.mjs';
import { assignAnchors, validateDocumentHeadings, validateDocumentTables, validateDocumentLinks } from './document.mts';
import * as document from './document.mts';

const tree = (...content) => ({ type: 'document', children: { content } });
const section = (level) => ({ type: 'section', level });
const freeze = (v) => { if (v && typeof v === 'object') { Object.values(v).forEach(freeze); Object.freeze(v); } return v; };

test('anchor policy matches legacy, including reserved and suffixed collisions', () => {
  const titles = freeze(['Résumé', 'resume', '!!!', '', 'theme-open', 'diagram 1 caption', 'modal 1 title', 'table 1 caption', 'wlg diagram', 'wlg diagram', 'wlg diagram 1 foo', 'x', 'x 2', 'x', '漢字']);
  assert.equal(legacy, assignAnchors);
  assert.deepEqual(assignAnchors(titles), ['resume', 'resume-2', 'section', 'section-2', 'theme-open-2', 'diagram-1-caption-2', 'modal-1-title-2', 'table-1-caption-2', 'wlg-diagram', 'section-wlg-diagram', 'section-wlg-diagram-1-foo', 'x', 'x-2', 'x-3', '漢字']);
  assert.deepEqual(assignAnchors(titles), assignAnchors(titles));
});

test('generator slugify preserves standalone Unicode and coercion behavior', () => {
  assert.deepEqual(['Résumé', '漢字', '!!!', 42, null].map(slugify), ['resume', '漢字', 'section', '42', 'null']);
});

test('heading validation is deterministic, pure and ignores root leaves', () => {
  const valid = freeze(tree({type:'note'}, ...[2,3,4,2].map(section)));
  assert.deepEqual(validateDocumentHeadings(valid), []);
  const invalid = freeze(tree({type:'note'}, section(3), section(2), {type:'code'}, section(4)));
  const expected = [
    { code: 'first-heading-level', path: '/children/content/1/level', message: 'the first section must be level 2 (the page title is level 1), found level 3' },
    { code: 'heading-level-jump', path: '/children/content/4/level', message: 'heading level jumps from 2 to 4; use level 3 in between' },
  ];
  assert.deepEqual(validateDocumentHeadings(invalid), expected);
  assert.deepEqual(validateDocumentHeadings(invalid), expected);
});

test('table checks match legacy and retain nested document paths without mutation', () => {
  const table = { type: 'table', caption: 'T', columns: ['A', 'B'], rows: [['a'], ['a', 'b', 'c']] };
  const comparison = { type: 'comparison', caption: 'C', columns: ['A', 'B'], rows: [['a', 'b']], recommended: 2 };
  const single = { type: 'comparison', caption: 'C', columns: ['A'], rows: [['a']], recommended: 1 };
  const valid = { ...comparison, recommended: 1 };
  const input = freeze(tree({ type: 'note' }, { type: 'section', children: { content: [table, { type: 'paragraph' }, { type: 'tabs', children: { 'a~/b': [comparison, single, valid] } }] } }));
  const expected = [
    { code: 'table-row-width', path: '/children/content/1/children/content/0/rows/0', message: 'table row 0 has 1 column of cells (spans counted) but there are 2 columns' },
    { code: 'table-row-width', path: '/children/content/1/children/content/0/rows/1', message: 'table row 1 has 3 columns of cells (spans counted) but there are 2 columns' },
    { code: 'comparison-recommended-range', path: '/children/content/1/children/content/2/children/a~0~1b/0/recommended', message: 'comparison recommended column 2 is outside the 2 columns; use an index from 1 to 1 (column 0 holds the criteria)' },
    { code: 'comparison-recommended-range', path: '/children/content/1/children/content/2/children/a~0~1b/1/recommended', message: 'a comparison needs at least two columns (the criteria and one option) to recommend one' },
  ];
  assert.deepEqual(validateDocumentTables(input), expected);
  assert.deepEqual(validateDocumentTables(input), expected);
  for (const [item, issue] of [[table, expected[0]], [comparison, expected[2]], [single, expected[3]]]) {
    const legacyIssue = checkSections([], [{ table: item, file: 'fixture' }]);
    assert.equal(legacyIssue.message, issue.message);
    assert.ok(issue.path.endsWith(legacyIssue.pointer));
  }
  assert.equal(checkSections([], [{ table: valid, file: 'fixture' }]), null);
});

test('a span-counted row matches columns.length (valid), and a row header cannot span columns, matching legacy', () => {
  const ok = { type: 'table', caption: 'T', rowHeaders: true, columns: ['A', 'B', 'C'], rows: [['x', { span: 2, cell: 'y' }]] };
  assert.deepEqual(validateDocumentTables(freeze(tree(ok))), []);
  assert.equal(checkSections([], [{ table: ok, file: 'fixture' }]), null);

  const headerSpanned = { type: 'table', caption: 'T', rowHeaders: true, columns: ['A', 'B'], rows: [[{ span: 2, cell: 'x' }]] };
  const issues = validateDocumentTables(freeze(tree(headerSpanned)));
  assert.deepEqual(issues, [{ code: 'table-row-width', path: '/children/content/0/rows/0/0', message: "table row 0's first cell is the row header and cannot span columns" }]);
  const legacyIssue = checkSections([], [{ table: headerSpanned, file: 'fixture' }]);
  assert.equal(legacyIssue.message, issues[0].message);
  assert.ok(issues[0].path.endsWith(legacyIssue.pointer));
});

test('comparison reports row width before recommendation when both are invalid', () => {
  const comparison = { type: 'comparison', caption: 'C', columns: ['A', 'B'], rows: [['only one']], recommended: 2 };
  const issues = validateDocumentTables(freeze(tree(comparison)));
  assert.deepEqual(issues.map(({ code, path }) => ({ code, path })), [
    { code: 'table-row-width', path: '/children/content/0/rows/0' },
    { code: 'comparison-recommended-range', path: '/children/content/0/recommended' },
  ]);
  const first = checkSections([], [{ table: comparison, file: 'fixture' }]);
  assert.equal(first.pointer, '/rows/0');
  assert.equal(issues[0].message, first.message);
});

test('document links preserve legacy ordering, pointers and anchor policy', () => {
  const link = (target) => ({ text: 'label', link: target });
  const table = { type: 'table', caption: 'T', columns: ['A'], rows: [[[link('bad-table')]]] };
  const comparison = { type: 'comparison', caption: 'C', columns: ['A'], rows: [[[link('bad-comparison')]]] };
  const blocks = [
    { type: 'paragraph', text: [link('resume-2'), link('theme-open-2'), link('section-wlg-code-1'), link('bad-paragraph'), {text:'bad'}, {code:'bad'}] },
    { type: 'list', items: ['bad', [link('bad-list')]] },
    { type: 'disclosure', children: { body: [table] } },
  ];
  const sections = [
    { type:'section', title:'Résumé', level:2, children:{content:blocks} },
    { type:'section', title:'resume', level:2, children:{content:[]} },
    { type:'section', title:'theme open', level:2, children:{content:[]} },
    { type:'section', title:'wlg code 1', level:2, children:{content:[]} },
  ];
  const input = freeze(tree(comparison, ...sections));
  const message = target => `link target ${JSON.stringify(target)} is not a section anchor of this document (anchors come from the section titles by the slug rule, written without '#')`;
  const expected = [
    ['/children/content/1/children/content/0/text/3/link', 'bad-paragraph'],
    ['/children/content/1/children/content/1/items/1/0/link', 'bad-list'],
    ['/children/content/0/rows/0/0/0/link', 'bad-comparison'],
    ['/children/content/1/children/content/2/children/body/0/rows/0/0/0/link', 'bad-table'],
  ].map(([path, target]) => ({code:'unknown-link', path, message:message(target)}));
  assert.deepEqual(validateDocumentLinks(input), expected);
  assert.deepEqual(validateDocumentLinks(input), expected);
  const entries = sections.map(s => ({section:{...s, content:s.children.content}, file:'section'}));
  const first = checkSections(entries, [{table:comparison, file:'comparison'}, {table, file:'table'}]);
  assert.equal(first.message, expected[0].message);
  assert.ok(expected[0].path.endsWith(first.pointer.replace('/content/', '/children/content/')));
  assert.deepEqual(validateDocumentLinks(freeze(tree({type:'section', title:'A', level:2, children:{content:[{type:'paragraph', text:[link('a'), {code:'missing'}, {text:'missing'}]}, {type:'list', items:[[link('a')]]}, {...table, rows:[[[link('a')]]]}, {...comparison, rows:[['missing']]}]}}))), []);
});

test('combined document validation preserves category order and input', () => {
  const link = target => ({ text: 'label', link: target });
  const input = freeze(tree(
    { type: 'comparison', caption: 'C', columns: ['A', 'B'], rows: [[[link('table-missing')]]], recommended: 2 },
    { type: 'section', title: 'A', level: 3, children: { content: [{ type: 'paragraph', text: [link('section-missing')] }] } },
  ));
  const before = JSON.stringify(input);
  const issues = document.validateDocument(input);
  assert.deepEqual(issues.map(({code, path}) => ({code, path})), [
    {code:'first-heading-level', path:'/children/content/1/level'},
    {code:'table-row-width', path:'/children/content/0/rows/0'},
    {code:'comparison-recommended-range', path:'/children/content/0/recommended'},
    {code:'unknown-link', path:'/children/content/1/children/content/0/text/0/link'},
    {code:'unknown-link', path:'/children/content/0/rows/0/0/0/link'},
  ]);
  assert.deepEqual(issues, [...validateDocumentHeadings(input), ...validateDocumentTables(input), ...validateDocumentLinks(input)]);
  assert.equal(JSON.stringify(document.validateDocument(input)), JSON.stringify(issues));
  assert.equal(JSON.stringify(input), before);
  const valid = freeze(tree({ type:'section', title:'A', level:2, children:{content:[{type:'paragraph', text:[link('a')]}, {type:'table', caption:'T', columns:['A'], rows:[[[link('a')]]]}]} }));
  assert.deepEqual(document.validateDocument(valid), []);
});

test('heading issues follow document order beyond single-digit indices', () => {
  const input = tree(section(3), ...Array.from({ length: 8 }, () => section(2)), section(4), section(2), section(4));
  assert.deepEqual(validateDocumentHeadings(input).map(issue => issue.path), [
    '/children/content/0/level', '/children/content/9/level', '/children/content/11/level',
  ]);
});

test('aggregate first error matches legacy after interspersed leaves and two-digit indices', () => {
  const sections = Array.from({ length: 12 }, (_, i) => ({ type: 'section', title: `Section ${i}`, level: i === 9 || i === 11 ? 4 : 2, content: [] }));
  const inlineSections = sections.map(({ content, ...s }) => ({ ...s, children: { content } }));
  const table = { type: 'table', caption: 'T', columns: ['A', 'B'], rows: [['short']] };
  const input = tree({ type: 'note' }, ...inlineSections.slice(0, 10), table, ...inlineSections.slice(10));
  const issue = document.validateDocument(input)[0];
  const legacy = checkSections(sections.map(s => ({ section: s, file: 'section.json' })), [{ table, file: 'table.json' }]);
  assert.equal(issue.code, 'heading-level-jump');
  assert.equal(issue.path, '/children/content/10/level');
  assert.equal(legacy.pointer, '/level');
  assert.equal(issue.message, legacy.message);
});

test('document module has no runtime imports', () => {
  const source = readFileSync(new URL('./document.mts', import.meta.url), 'utf8').replace(/^import type .*$/gm, '');
  assert.doesNotMatch(source, /\bimport\b|\brequire\s*\(|node:|registry/);
});
