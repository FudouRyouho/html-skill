import type { Category, SlotDecl } from './manifest.mts';

export type Node = { type: string; children?: Record<string, Node[]>; [prop: string]: unknown };
type ComponentDefinition = { category: Category; slots: Readonly<Record<string, SlotDecl>> };
export type Catalog = ReadonlyMap<string, ComponentDefinition>;
export type TreeIssue = { code: string; path: string; message: string };

// Temporary definitions until they become components.
export const BUILTIN_COMPONENTS: Catalog = new Map<string, ComponentDefinition>([
  ['document', { category: 'root', slots: { content: { accepts: ['container', 'block', 'overlay'], content: 'blocks', min: 1 } } }],
  ['section', { category: 'container', slots: { content: { accepts: ['block', 'overlay'], content: 'blocks', min: 1 } } }],
  ['tab-panel', { category: 'container', slots: { content: { accepts: ['block'], content: 'blocks', min: 1 } } }],
  ['paragraph', { category: 'block', slots: {} }],
  ['list', { category: 'block', slots: {} }],
]);

export function catalogFrom(
  entries: Iterable<{ name: string; category?: Category; slots?: Readonly<Record<string, SlotDecl>> }>,
  builtins: Catalog = BUILTIN_COMPONENTS,
): Catalog {
  const catalog = new Map(builtins);
  for (const { name, category, slots } of entries) {
    if (builtins.has(name)) throw new Error(`Component ${JSON.stringify(name)} collides with a built-in component.`);
    if (category !== undefined) catalog.set(name, { category, slots: slots ?? {} });
  }
  return catalog;
}

/** Placement only; unknown types remain distinguishable for host-specific error handling. */
export function placement(catalog: Catalog, parent: string, slot: string, child: unknown): 'accepted' | 'rejected' | 'type-rejected' | 'unknown' {
  const declaration = catalog.get(parent)?.slots[slot];
  const component = typeof child === 'string' ? catalog.get(child) : undefined;
  if (!component) return 'unknown';
  if (child === 'tab-panel' && !(parent === 'tabs' && slot === 'panel')) return 'type-rejected';
  if (!declaration || !declaration.accepts.includes(component.category)) return 'rejected';
  if (parent === 'tabs' && slot === 'panel' && child !== 'tab-panel') return 'type-rejected';
  if (parent === 'modal' && slot === 'body' && child !== 'form') return 'type-rejected';
  return 'accepted';
}

type Options = { maxDepth?: number; validateProps?: (node: Node, path: string) => readonly string[] };
type Visit = { value: unknown; path: string; depth: number; parentSlot?: { parent: string; slot: string; label: string; declaration: SlotDecl } };

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function pointerKey(key: string): string {
  return key.replaceAll('~', '~0').replaceAll('/', '~1');
}

function compare(a: string, b: string): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** Inspect placement and child slots only. The host may opt into validating props. */
export function validateTree(tree: unknown, catalog: Catalog, options?: Options): TreeIssue[] {
  const maxDepth = options?.maxDepth ?? 4;
  const issues: TreeIssue[] = [];
  const ancestors = new Set<object>();
  // Explicit enter/leave frames keep the ancestor set local to each path without using the call stack.
  const pending: (Visit | { leave: object })[] = [{ value: tree, path: '', depth: 0 }];
  const issue = (path: string, code: string, message: string) => issues.push({ code, path, message });
  const childrenPath = (path: string, slot: string) => `${path}/children/${pointerKey(slot)}`;

  function visit({ value, path, depth, parentSlot }: Visit) {
    const type = isRecord(value) && Object.hasOwn(value, 'type') ? value.type : undefined;
    const component = typeof type === 'string' ? catalog.get(type) : undefined;
    if (depth === 0 && component?.category !== 'root') {
      issue(path, 'root-required', 'The tree must have a root-category component at its top.');
    }
    if (!isRecord(value) || typeof type !== 'string') {
      issue(path, 'children-shape', 'Expected a component object with a string type.');
      return;
    }
    const name = JSON.stringify(type);
    if (depth > maxDepth) issue(path, 'max-depth', `${name} is at depth ${depth}; maximum depth is ${maxDepth}.`);
    if (!component) issue(path, 'unknown-type', `Unknown component type ${name}.`);
    if (depth !== 0 && component?.category === 'root') {
      issue(path, 'root-nested', `${name} is a root-category component and cannot be nested.`);
    }
    if (parentSlot && component) {
      const result = placement(catalog, parentSlot.parent, parentSlot.slot, type);
      if (result === 'rejected') issue(path, 'category-not-accepted', `${name} (${component.category}) is not accepted in ${parentSlot.label}; accepted: ${parentSlot.declaration.accepts.join(', ')}.`);
      if (result === 'type-rejected') issue(path, 'type-not-accepted', type === 'tab-panel' ? `${name} is only accepted in tabs.panel.` : `${name} is not accepted in ${parentSlot.label}; required type: "${parentSlot.parent === 'tabs' ? 'tab-panel' : 'form'}".`);
    }
    if (ancestors.has(value)) {
      issue(path, 'cycle', `${name} repeats an ancestor node.`);
      return;
    }
    if (options?.validateProps) {
      try {
        for (const message of options.validateProps(value as Node, path)) issue(path, 'props', message);
      } catch {
        issue(path, 'props', `The props validator failed for ${name}.`);
      }
    }

    const children = Object.hasOwn(value, 'children') ? value.children : undefined;
    const slots = component?.slots ?? {};
    const visits: Visit[] = [];
    const counts = new Map<string, number>();
    if (isRecord(children)) {
      for (const [slot, items] of Object.entries(children)) {
        const slotPath = childrenPath(path, slot);
        const declaration = Object.hasOwn(slots, slot) ? slots[slot] : undefined;
        const label = `${type}.${slot}`;
        if (component && !declaration) issue(slotPath, 'unknown-slot', `Unknown slot ${JSON.stringify(slot)} on ${name}.`);
        if (declaration && declaration.content !== 'blocks') {
          issue(slotPath, 'slot-not-blocks', `${label} has ${declaration.content} content and does not accept child nodes.`);
        }
        if (!Array.isArray(items)) {
          issue(slotPath, 'children-shape', `Expected an array of child nodes in ${label}.`);
          continue;
        }
        counts.set(slot, items.length);
        const placement = declaration?.content === 'blocks' ? { parent: type, slot, label, declaration } : undefined;
        for (let i = 0; i < items.length; i++) {
          visits.push({ value: items[i], path: `${slotPath}/${i}`, depth: depth + 1, parentSlot: placement });
        }
      }
    } else if (children !== undefined) {
      issue(`${path}/children`, 'children-shape', `Expected a children record on ${name}.`);
    }

    for (const [slot, { content, min = 0, max }] of Object.entries(slots)) {
      if (content !== 'blocks') continue; // Other content is found in props, not in the tree.
      const count = counts.get(slot) ?? 0;
      const slotPath = childrenPath(path, slot);
      if (count < min) issue(slotPath, 'slot-min', `${type}.${slot} requires at least ${min} child node(s); found ${count}.`);
      if (max !== undefined && count > max) issue(slotPath, 'slot-max', `${type}.${slot} allows at most ${max} child node(s); found ${count}.`);
    }

    ancestors.add(value);
    pending.push({ leave: value });
    for (let i = visits.length - 1; i >= 0; i--) pending.push(visits[i]);
  }

  while (pending.length) {
    const frame = pending.pop()!;
    if ('leave' in frame) ancestors.delete(frame.leave);
    else {
      try {
        visit(frame);
      } catch {
        issue(frame.path, 'children-shape', 'Could not read the component structure.');
      }
    }
  }
  return issues.sort((a, b) => compare(a.path, b.path) || compare(a.code, b.code));
}
