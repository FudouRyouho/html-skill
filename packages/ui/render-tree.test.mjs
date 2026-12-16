import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { renderTree } from './render-tree.mts';
import { render as renderTabs } from './components/tabs/tabs.mts';
import { render as renderDisclosure } from './components/disclosure/disclosure.mts';

const node = (type, content) => content ? { type, children: { content } } : { type };
const callbacks = { renderLeaf: (n, i) => `${n.type}${i}`, renderSectionContent: n => n.type, renderSection: (n, parts) => `[${parts.join('|')}]` };

test('renders ordered sections and leaves with shared placement and actual nodes, without mutation', () => {
  const note = node('note'), para = node('paragraph'), list = node('list'), code = node('code');
  const modal = { type: 'modal', children: { body: [node('form')] } };
  const section = node('section', [para, code, list, modal]);
  const tree = node('document', [note, section, node('note')]);
  const freeze = x => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } }; freeze(tree);
  const seen = [];
  assert.equal(renderTree(tree, {
    renderLeaf: (n, i) => { seen.push([n, i]); return `${n.type}${i}`; },
    renderSectionContent: n => { seen.push([n]); return n.type; },
    renderSection: (n, parts) => { seen.push([n, parts]); return `[${parts.join('|')}]`; },
  }), 'note1[paragraph|code2|list|modal3]note4');
  assert.deepEqual(seen, [[note, 1], [para], [code, 2], [list], [modal, 3], [section, ['paragraph', 'code2', 'list', 'modal3']], [tree.children.content[2], 4]]);
});

test('optional separator affects only top-level results, with empty default', () => {
  const tree = node('document', [node('note'), node('section', [node('paragraph'), node('code')]), node('note')]);
  assert.equal(renderTree(tree, callbacks), 'note1[paragraph|code2]note3');
  assert.equal(renderTree(tree, callbacks, { separator: '\n' }), 'note1\n[paragraph|code2]\nnote3');
});

test('rejects unsupported trees and missing callbacks', () => {
  assert.throws(() => renderTree(node('note'), callbacks), /document/);
  assert.throws(() => renderTree(node('document', [node('section', [node('section', [node('note')])])]), callbacks), /nested section/i);
  assert.throws(() => renderTree(node('document', [node('tabs', [node('note')])]), callbacks), /renderComposite/);
  assert.throws(() => renderTree(node('document', [node('other', [node('note')])]), callbacks), /Unsupported children on other/);
  for (const name of Object.keys(callbacks)) assert.throws(() => renderTree(node('document', [node('note')]), { ...callbacks, [name]: undefined }), new RegExp(name));
});

test('real composite renderers dispatch panel blocks and disclosure body in placement order', () => {
  const code1 = node('code'), code2 = node('code'), inner = node('code'), sibling = node('code');
  const disclosure = { type: 'disclosure', summary: 'More', children: { body: [inner] } };
  const tabs = { type: 'tabs', label: 'Examples', children: { panel: [
    { type: 'tab-panel', label: 'One', children: { content: [code1, disclosure] } },
    { type: 'tab-panel', label: 'Two', children: { content: [code2] } },
  ] } };
  const tree = node('document', [tabs, sibling]);
  const freeze = x => { if (x && typeof x === 'object') { Object.values(x).forEach(freeze); Object.freeze(x); } }; freeze(tree);
  const seen = [];
  const html = renderTree(tree, { ...callbacks,
    renderLeaf: (n, i) => { seen.push([n, i]); return `<code id="code-${i}"></code>`; },
    renderComposite: (n, i, renderChild) => {
      seen.push([n, i]);
      return n.type === 'tabs' ? renderTabs(n, { n: i, renderChild }) : renderDisclosure(n, { renderChild });
    },
  });
  assert.deepEqual(seen, [[tabs, 1], [code1, 2], [disclosure, 3], [inner, 4], [code2, 5], [sibling, 6]]);
  for (const id of ['wlg-tabs-1-panel-1', 'wlg-tabs-1-panel-2', 'code-2', 'code-4', 'code-5', 'code-6']) assert.equal(html.split(`id="${id}"`).length - 1, 1);
  assert.match(html, /<details class="wlg-disclosure">/);
});

test('composite paragraph children use section content callback without numbering', () => {
  const d = { type: 'disclosure', children: { body: [node('paragraph')] } };
  assert.equal(renderTree(node('document', [d, node('code')]), { ...callbacks, renderComposite: (n, i, child) => `${i}:${child(n.children.body[0])}` }), '1:paragraphcode2');
});

test('renderer has no runtime dependencies', () => {
  const source = readFileSync(new URL('./render-tree.mts', import.meta.url), 'utf8').replace(/^import type .*$/gm, '');
  assert.doesNotMatch(source, /\bimport\b|\brequire\s*\(|['"]node:|registry|generator/);
});
