import type { Node } from './tree.mts';
import type { TrustedHtml } from './util.mts';

export type TreeRenderers = {
  renderLeaf: (node: Node, n: number) => TrustedHtml;
  renderSectionContent: (node: Node) => TrustedHtml;
  renderSection: (node: Node, content: readonly TrustedHtml[]) => TrustedHtml;
  renderComposite?: (node: Node, n: number, renderChild: (child: Node) => TrustedHtml) => TrustedHtml;
};

/** Render only the body of an already schema- and tree-validated inline document.
 * Callbacks are supplied by the host: their branded results express host trust,
 * not sanitization. This function never interprets props as HTML. Modal is a
 * leaf; its form is the leaf renderer's responsibility.
 */
export function renderTree(document: Node, renderers: TreeRenderers, options: { separator?: string } = {}): TrustedHtml {
  if (!document || document.type !== 'document') throw new Error('Expected a document root.');
  for (const key of ['renderLeaf', 'renderSectionContent', 'renderSection'] as const) {
    if (typeof renderers?.[key] !== 'function') throw new Error(`Missing callback ${key}.`);
  }
  let n = 0;
  const leaf = (node: Node): TrustedHtml => {
    if (node.type === 'tabs' || node.type === 'disclosure') {
      if (typeof renderers.renderComposite !== 'function') throw new Error('Missing callback renderComposite.');
      return renderers.renderComposite(node, ++n, content);
    }
    if (node.type !== 'modal' && node.children && Object.keys(node.children).length) {
      throw new Error(`Unsupported children on ${node.type}.`);
    }
    return renderers.renderLeaf(node, ++n);
  };
  const content = (node: Node): TrustedHtml => {
    if (node.type === 'section') throw new Error('Unsupported nested section.');
    if (node.type === 'paragraph' || node.type === 'list') {
      if (node.children && Object.keys(node.children).length) throw new Error(`Unsupported children on ${node.type}.`);
      return renderers.renderSectionContent(node);
    }
    return leaf(node);
  };
  const rendered = (document.children?.content ?? []).map(node => node.type === 'section'
    ? renderers.renderSection(node, (node.children?.content ?? []).map(content))
    : leaf(node));
  return rendered.join(options.separator ?? '') as TrustedHtml;
}
