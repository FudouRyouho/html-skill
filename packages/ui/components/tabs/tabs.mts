import { escape } from '../../util.mts';
import type { TrustedHtml } from '../../util.mts';
import type { Node } from '../../tree.mts';
import type { Tabs } from './tabs.contract.mts';

export function render(data: Tabs, ctx: { n: number; renderChild: (node: Node) => TrustedHtml }): string {
  const id = (i: number, kind: string) => `wlg-tabs-${ctx.n}-${kind}-${i + 1}`;
  const tabs = data.children.panel.map((tab, i) => `<button id="${id(i, 'tab')}" type="button" role="tab" aria-selected="${i === 0}" aria-controls="${id(i, 'panel')}"${i ? ' tabindex="-1"' : ''}>${escape(tab.label)}</button>`).join('');
  const panels = data.children.panel.map((tab, i) => `<div class="wlg-tabs__panel" id="${id(i, 'panel')}" role="tabpanel" aria-labelledby="${id(i, 'tab')}">${tab.children.content.map(ctx.renderChild).join('')}</div>`).join('');
  return `<div class="wlg-tabs" data-wlg-tabs><div class="wlg-tabs__list wlg-glass" data-glass-fx role="tablist" aria-label="${escape(data.label)}">${tabs}</div>${panels}</div>`;
}
