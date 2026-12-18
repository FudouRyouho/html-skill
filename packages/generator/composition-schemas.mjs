// Build-time wire-format fragments. File references are host data, not UI nodes.
import { catalogOf } from '../ui/registry.mts';
import { placement } from '../ui/tree.mts';
import { THEME_IDS } from '../ui/themes/resolve.mjs';

const list = (names) => names.length < 2 ? (names[0] ?? 'no supported component') : `${names.slice(0, -1).join(', ')} or ${names.at(-1)}`;

export function compositionSchemas(registry, catalog = catalogOf(registry)) {
  const accepted = (parent, name) => placement(catalog, parent, 'content', name) === 'accepted';
  const targets = (parent) => {
    const candidates = [...registry.components.values()].filter((m) => m.pageBlock && accepted(parent, m.name)).map((m) => m.pageBlock.type);
    if (accepted(parent, 'section')) candidates.push('section');
    return [...new Set(candidates)].sort();
  };
  const cardinality = (name) => {
    const slot = catalog.get(name)?.slots.content;
    return { ...(slot?.min === undefined ? {} : { minItems: slot.min }), ...(slot?.max === undefined ? {} : { maxItems: slot.max }) };
  };
  const page = {
    '$schema': 'http://json-schema.org/draft-07/schema#',
    '$id': 'https://html-skill.local/schemas/page.schema.json',
    title: 'Page manifest',
    description: 'Provisional first-slice manifest: page metadata and ordered local references to component definitions.',
    type: 'object', additionalProperties: false, required: ['title', 'components'],
    properties: {
      title: { type: 'string', minLength: 1 },
      description: { description: 'Optional hero subtitle shown under the page title.', type: 'string', minLength: 1 },
      lang: { description: 'BCP 47-like language tag. Defaults to "en" when omitted.', type: 'string', pattern: '^[A-Za-z]{2,3}(-[A-Za-z0-9]{2,8})*$' },
      theme: { description: 'Optional named palette; defaults to graphite-mono.', type: 'string', enum: [...THEME_IDS] },
      themePicker: { description: 'Optional. When true the page embeds the Theme Picker (a header with a theme dialog: palette and glass finish, preview, Confirm/Cancel). Defaults to false; when absent or false the output is unchanged.', type: 'boolean' },
      index: { description: 'Optional, PROVISIONAL (its schema is an open question). When true the page embeds an index derived from its level 2 and 3 sections; it needs at least one. Defaults to false; when absent or false the output is unchanged.', type: 'boolean' },
      components: { description: `Ordered references, relative to the manifest's directory, using '/' separators, to a ${list(targets('document'))}.`, type: 'array', ...cardinality('document'), items: { type: 'string', minLength: 1 } },
    },
  };
  const paragraph = { type: 'object', additionalProperties: false, required: ['type', 'text'], properties: { type: { const: 'paragraph' }, text: { '$ref': '#/definitions/text' } } };
  const listBlock = { type: 'object', additionalProperties: false, required: ['type', 'ordered', 'items'], properties: { type: { const: 'list' }, ordered: { type: 'boolean' }, items: { type: 'array', minItems: 1, items: { '$ref': '#/definitions/text' } } } };
  const reference = { type: 'object', additionalProperties: false, required: ['ref'], properties: { ref: { description: `Local path, relative to the manifest's directory, to a ${list(targets('section'))}.`, type: 'string', minLength: 1 } } };
  const section = {
    '$schema': 'http://json-schema.org/draft-07/schema#', '$id': 'https://html-skill.local/schemas/section.schema.json', title: 'Section component',
    description: `PROVISIONAL. A flat, titled section of a document: a heading (level 2-4) and an ordered, non-empty content array of small typed blocks (paragraph, list) or a local reference to a ${list(targets('section'))}. Plain text only, never HTML. Sections do not nest and have no size cap on purpose (open questions, see docs/generation.md). Shape only: heading order, reference targets and link targets are checked as composition.`,
    type: 'object', additionalProperties: false, required: ['type', 'title', 'level', 'content'],
    properties: {
      type: { const: 'section' },
      title: { description: 'Plain text, single line; the heading text. Its anchor is derived by the slug rule.', type: 'string', minLength: 1, pattern: '^[^\\u0000-\\u001f\\u007f\\u2028\\u2029]*[^\\s\\u0000-\\u001f\\u007f\\u2028\\u2029][^\\u0000-\\u001f\\u007f\\u2028\\u2029]*$' },
      level: { description: 'Heading level 2 to 4 (the page title is level 1).', type: 'integer', minimum: 2, maximum: 4 },
      content: { description: 'Ordered blocks, at least one, no maximum.', type: 'array', ...cardinality('section'), items: { '$ref': '#/definitions/block' } },
    },
    definitions: {
      plain: { description: 'A string with at least one non-whitespace character; whitespace-only text is empty text.', type: 'string', pattern: '\\S' },
      text: { description: 'Plain text: a string, or an array of closed runs. Never interpreted as HTML.', oneOf: [{ '$ref': '#/definitions/plain' }, { type: 'array', minItems: 1, items: { '$ref': '#/definitions/run' } }] },
      run: { oneOf: [
        { type: 'object', additionalProperties: false, required: ['text'], properties: { text: { '$ref': '#/definitions/plain' } } },
        { type: 'object', additionalProperties: false, required: ['code'], properties: { code: { '$ref': '#/definitions/plain' } } },
        { type: 'object', additionalProperties: false, required: ['link', 'text'], properties: { link: { description: "The anchor of a section of the same document (no '#').", type: 'string', minLength: 1 }, text: { '$ref': '#/definitions/plain' } } },
      ] },
      block: { oneOf: [...(accepted('section', 'paragraph') ? [paragraph] : []), ...(accepted('section', 'list') ? [listBlock] : []), reference] },
    },
  };
  const plainLine = '^[^\\u0000-\\u001f\\u007f\\u2028\\u2029]*[^\\s\\u0000-\\u001f\\u007f\\u2028\\u2029][^\\u0000-\\u001f\\u007f\\u2028\\u2029]*$';
  const modalRef = {
    '$schema': 'http://json-schema.org/draft-07/schema#', '$id': 'https://html-skill.local/schemas/modal-ref.schema.json', title: 'Modal reference file',
    description: 'A native dialog opened by a button, with one named body slot that references a local Form definition. Plain text only; see docs/modal-form.md.',
    additionalProperties: false, type: 'object', required: ['type', 'title', 'triggerLabel', 'body'],
    properties: {
      type: { const: 'modal' },
      title: { minLength: 1, maxLength: 200, pattern: plainLine, description: "Plain text, single line; the dialog's accessible name and heading.", type: 'string' },
      triggerLabel: { minLength: 1, maxLength: 200, pattern: plainLine, description: "Plain text, single line; the opener button's label.", type: 'string' },
      body: { description: "The single content slot: one reference, relative to the manifest's directory, to a Form definition.", additionalProperties: false, type: 'object', required: ['ref'], properties: { ref: { minLength: 1, type: 'string' } } },
    },
  };
  const tabsRef = {
    '$schema': 'http://json-schema.org/draft-07/schema#', '$id': 'https://html-skill.local/schemas/tabs-ref.schema.json', title: 'Tabs reference file',
    description: 'Two to four labelled panels; each panel holds an ordered, non-empty list of references to local components (note, code, diagram, table or comparison). Plain text labels only; see docs/generation.md.',
    additionalProperties: false, type: 'object', required: ['type', 'label', 'panels'],
    properties: {
      type: { const: 'tabs' },
      label: { description: 'Plain text, single line; the accessible name of the tab list.', type: 'string', minLength: 1, maxLength: 200, pattern: plainLine },
      panels: {
        description: 'Two to four panels, in tab order. The first is initially selected.', type: 'array', minItems: 2, maxItems: 4,
        items: {
          additionalProperties: false, type: 'object', required: ['label', 'content'],
          properties: {
            label: { description: "Plain text, single line; the tab's visible label.", type: 'string', minLength: 1, maxLength: 200, pattern: plainLine },
            content: {
              description: "Ordered references, relative to the manifest's directory, to the components shown in this panel.", type: 'array', minItems: 1,
              items: { additionalProperties: false, type: 'object', required: ['ref'], properties: { ref: { type: 'string', minLength: 1 } } },
            },
          },
        },
      },
    },
  };
  return { page, section, 'modal-ref': modalRef, 'tabs-ref': tabsRef };
}
