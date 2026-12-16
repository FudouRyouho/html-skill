const categories = ['root', 'container', 'block', 'inline', 'overlay', 'form-content'] as const;
const contentKinds = ['blocks', 'inline', 'text', 'trusted-html'] as const;
const hostServices = ['highlight', 'diagram-svg', 'inline-runs'] as const;

export type Category = typeof categories[number];
export type SlotDecl = {
  /** Accepted child node categories; empty for non-node content. */
  accepts: readonly Category[];
  content: typeof contentKinds[number];
  /** Defaults to zero. */
  min?: number;
  /** Omit for no upper bound. */
  max?: number;
  maxDepth?: number;
  note?: string;
};

export type ComponentManifest = {
  name: string;
  kind: 'block' | 'ui-only' | 'contract-only';
  pageBlock: false | { type: string; /** Omit placement context for renderers that consume none. */ context?: 'none' };
  category?: Category;
  slots?: Readonly<Record<string, SlotDecl>>;
  renderer?: string;
  css?: string;
  /** Sort key for the stylesheet in a generated page; the generator owns glue entries with keys of its own. */
  cssOrder?: number;
  clientScript?: string;
  /** Sort key for the client script in a generated page; omitted for scripts the generator does not emit. */
  jsOrder?: number;
  /** The generator embeds the source verbatim unless this opts in to stripping its leading comments, or to `module`: an ES module embedded in a
   *  `<script type="module">` followed by a call of the function named by `clientInit` with the document. */
  clientScriptEmbed?: 'strip-leading-comments' | 'verbatim' | 'module';
  /** Name of the exported function called with `document` after a `module` script is embedded. Required for, and only valid with, `module`. */
  clientInit?: string;
  /** Label for the generated script's banner comment; false or omitted means no banner. */
  banner?: string | false;
  contract?: { module: string; export: string; schema?: string | false };
  fixtures?: { module: string; export: string; json: string };
  uses?: readonly string[];
  /** Host services supplied by the generator when rendering a page block. */
  needs?: readonly (typeof hostServices)[number][];
};

export function defineManifest(m: ComponentManifest): ComponentManifest {
  return m;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  if (!value || typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  return prototype === Object.prototype || prototype === null;
}

function checkSlots(slots: unknown, problems: string[]): void {
  if (!isRecord(slots)) {
    problems.push('slots must be a record');
    return;
  }
  for (const name of Reflect.ownKeys(slots)) {
    if (typeof name !== 'string' || name.length === 0) {
      problems.push('slot names must be non-empty strings');
      continue;
    }
    const label = `slot ${JSON.stringify(name)}`;
    const slot = slots[name];
    if (!isRecord(slot)) {
      problems.push(`${label} must be an object`);
      continue;
    }
    const { accepts, content, min, max } = slot;
    const validContent = contentKinds.some((kind) => kind === content);
    if (!validContent) problems.push(`${label} content must be blocks, inline, text or trusted-html`);
    if (!Array.isArray(accepts) || !Array.from(accepts).every((value) => categories.some((category) => category === value))) {
      problems.push(`${label} accepts must be an array of valid categories`);
    } else if (content === 'blocks' && !accepts.length) {
      problems.push(`${label} blocks content requires non-empty accepts`);
    } else if (validContent && content !== 'blocks' && accepts.length) {
      problems.push(`${label} ${content} content requires empty accepts`);
    }
    const isBound = (value: unknown): value is number => typeof value === 'number' && Number.isInteger(value) && value >= 0;
    if (min !== undefined && !isBound(min)) problems.push(`${label} min must be a non-negative integer`);
    if (max !== undefined && !isBound(max)) problems.push(`${label} max must be a non-negative integer`);
    if (isBound(min) && isBound(max) && min > max) problems.push(`${label} min must be less than or equal to max`);
  }
}

/** Check one manifest with an injected filesystem predicate; the registry checks dependencies. */
export function checkManifest(m: ComponentManifest, dir: string, exists: (path: string) => boolean): string[] {
  const problems: string[] = [];
  const folder = dir.replace(/[\\/]+$/, '').split(/[\\/]/).at(-1);
  if (m.name !== folder) problems.push(`manifest name ${JSON.stringify(m.name)} does not match the folder name`);
  if (m.kind === 'block' && (!m.renderer || !m.contract)) problems.push('kind block requires a renderer and a contract');
  if (m.pageBlock && (m.kind !== 'block' || !m.renderer || !m.contract?.schema)) {
    problems.push('pageBlock requires kind block, a renderer and a contract schema file');
  }
  if (m.kind === 'contract-only' && (m.renderer !== undefined || m.pageBlock !== false)) {
    problems.push('kind contract-only cannot have a renderer or pageBlock');
  }

  if (m.needs !== undefined) {
    if (!Array.isArray(m.needs)) {
      problems.push('needs must be an array of recognized host services');
    } else {
      if (!Array.from(m.needs).every((value) => hostServices.some((service) => service === value))) {
        problems.push('needs must contain only recognized host services');
      }
      if (new Set(m.needs).size !== m.needs.length) problems.push('needs must not contain duplicates');
    }
  }

  if (m.clientScriptEmbed !== undefined && !['strip-leading-comments', 'verbatim', 'module'].includes(m.clientScriptEmbed)) {
    problems.push(`clientScriptEmbed must be one of strip-leading-comments, verbatim, module`);
  }
  if (m.clientScriptEmbed === 'module') {
    if (!m.clientScript?.endsWith('.mjs')) problems.push('clientScriptEmbed module requires a clientScript that is an .mjs file');
    if (typeof m.clientInit !== 'string' || !/^[A-Za-z_$][A-Za-z0-9_$]*$/.test(m.clientInit)) {
      problems.push('clientScriptEmbed module requires clientInit, the name of an exported function');
    }
  } else if (m.clientInit !== undefined) {
    problems.push('clientInit is only valid with clientScriptEmbed module');
  }

  if (m.category !== undefined && !categories.includes(m.category)) {
    problems.push(`category must be one of ${categories.join(', ')}`);
  }
  if (m.pageBlock && m.category !== 'block' && m.category !== 'overlay') {
    problems.push('pageBlock requires category block or overlay');
  }
  if (m.slots !== undefined) {
    if (m.category === undefined) problems.push('slots require a category');
    checkSlots(m.slots, problems);
  }

  const paths = {
    renderer: m.renderer,
    css: m.css,
    clientScript: m.clientScript,
    'contract.module': m.contract?.module,
    'contract.schema': m.contract?.schema,
    'fixtures.module': m.fixtures?.module,
    'fixtures.json': m.fixtures?.json,
  };
  for (const [field, rel] of Object.entries(paths)) {
    if (rel === undefined || rel === false) continue;
    if (!rel || /^(?:[\\/]|[a-z]:)/i.test(rel) || rel.split(/[\\/]/).includes('..')) {
      problems.push(`${field} must be a path relative to the component folder: ${JSON.stringify(rel)}`);
    } else if (!exists(`${dir}/${rel}`)) {
      problems.push(`${field} references missing file ${rel}`);
    }
  }
  return problems;
}
