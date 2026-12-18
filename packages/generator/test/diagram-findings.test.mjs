import { test } from 'node:test';
import assert from 'node:assert/strict';
import { assignAnchors } from '../sections.mjs';
import { auditInlineSvg } from '../svg-audit-inline.mjs';

test('generated identifiers are reserved for diagram and code placements', () => {
  assert.deepEqual(assignAnchors(['Wlg diagram 1', 'Wlg code 1', 'Diagram 1 text label', 'Ordinary']), ['section-wlg-diagram-1', 'section-wlg-code-1', 'diagram-1-text-label-2', 'ordinary']);
});

test('prototype keys are rejected without throwing in attributes and CSS', () => {
  const opts = { rootId: 'wlg-diagram-1', captionId: 'diagram-1-caption', fallbacks: {} };
  for (const inner of ['<g constructor="x"/>', '<g __proto__="x"/>', '<g style="constructor:x"/>', '<g style="__proto__:x"/>']) {
    const svg = `<svg id="wlg-diagram-1" viewBox="0 0 1 1" width="1" role="img" aria-labelledby="diagram-1-caption">${inner}</svg>`;
    assert.match(auditInlineSvg(svg, opts), /not allowed/);
  }
});

test('anchors: every id under the generated placement prefixes is reserved, and the suffix loop terminates', () => {
  // real internal ids of a placed SVG: wlg-diagram-1-flowchart-A-0, wlg-diagram-1-edge0, wlg-diagram-1_stateDiagram-barbEnd, root wlg-diagram-1
  const titles = ['Wlg diagram 1 flowchart a 0', 'Wlg diagram 1 edge0', 'Wlg diagram 1 stateDiagram barbEnd', 'Wlg diagram 1', 'Wlg diagram 12 x', 'Wlg code 3 copy', 'Wlg diagram 1 flowchart a 0', 'Wlg diagram', 'Wlg diagramma 1'];
  const anchors = assignAnchors(titles);
  assert.deepEqual(anchors, ['section-wlg-diagram-1-flowchart-a-0', 'section-wlg-diagram-1-edge0', 'section-wlg-diagram-1-statediagram-barbend', 'section-wlg-diagram-1', 'section-wlg-diagram-12-x', 'section-wlg-code-3-copy', 'section-wlg-diagram-1-flowchart-a-0-2', 'wlg-diagram', 'wlg-diagramma-1']);
  assert.equal(new Set(anchors).size, anchors.length);
  assert.ok(anchors.every((a) => !/^wlg-(diagram|code)-\d+([-_]|$)/.test(a)));
});

test('anchors: repeated bare titles never reach the generated id space through their suffixed candidates; ordinary titles are unchanged', () => {
  assert.deepEqual(assignAnchors(['Wlg diagram', 'Wlg diagram', 'Wlg diagram']), ['wlg-diagram', 'section-wlg-diagram', 'section-wlg-diagram-2']);
  assert.deepEqual(assignAnchors(['Wlg code', 'Wlg code', 'Wlg code']), ['wlg-code', 'section-wlg-code', 'section-wlg-code-2']);
  assert.deepEqual(assignAnchors(['Wlg diagram', 'Section wlg diagram', 'Wlg diagram', 'Wlg diagram 1', 'Wlg diagram 1']), ['wlg-diagram', 'section-wlg-diagram', 'section-wlg-diagram-2', 'section-wlg-diagram-1', 'section-wlg-diagram-1-2']);
  assert.deepEqual(assignAnchors(['Usage', 'Usage', 'usage!', 'Modal 1 dialog', 'Modal 1 dialog']), ['usage', 'usage-2', 'usage-3', 'modal-1-dialog-2', 'modal-1-dialog-3']);
  const many = assignAnchors(Array.from({ length: 30 }, () => 'Wlg diagram'));
  assert.equal(new Set(many).size, 30);
  assert.ok(many.every((a) => !/^wlg-(diagram|code)-\d+([-_]|$)/.test(a)), many.join(','));
});
