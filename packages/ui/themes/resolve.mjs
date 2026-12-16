import { PALETTES, FINISHES } from './catalog.mjs';

export const THEME_IDS = Object.freeze(PALETTES.map(({ id }) => id));
export const paletteOptions = () => PALETTES.map(({ id, name, scheme }) => ({ id, name, scheme }));

function palette(id) {
  const selected = PALETTES.find((entry) => entry.id === id);
  if (!selected) throw new Error(`Unknown theme ${JSON.stringify(id)}`);
  return selected;
}

function rule(selector, values) {
  return `${selector} {\n${Object.entries(values).map(([key, value]) => `  ${key}: ${value};`).join('\n')}\n}`;
}

const paletteValues = ({ name, scheme, values }) => ({ '--palette-name': JSON.stringify(name), ...values, 'color-scheme': scheme });

/** Resolved, structured fallback values used by the SVG renderer. */
export function themeRoles(id = 'graphite-mono') {
  const { values } = palette(id);
  return Object.fromEntries(Object.entries(values).filter(([key]) => key.startsWith('--')).map(([key, value]) => [key.slice(2), value]));
}

// Matches :root, plus any data-theme/data-glass value outside the catalog (absent, empty or unknown):
// an element that declares one of those must fall back to the default palette/finish, not inherit an ancestor's.
const themeFallback = `:root, [data-theme]${THEME_IDS.map((t) => `:not([data-theme="${t}"])`).join('')}`;
const glassFallback = `:root, [data-glass]${FINISHES.map(({ id: f }) => `:not([data-glass="${f}"])`).join('')}`;
// Aliased roles a palette need not declare itself (the alias rule, docs/decisions.md): reset them so a named
// ancestor's exception never leaks into :root or into a nested scope with no palette of its own.
const resets = { '--state-edge': 'initial', '--action-fill': 'initial', '--action-on': 'initial', '--palette-highlight': 'initial' };
// --syntax-comment is a pure hook (design/theme-model.mjs's PALETTE_NAME comment): no palette ever gives it a
// literal value, and only a named [data-theme="x"] rule may reset it — never :root or the unknown-value fallback.
const namedResets = { ...resets, '--syntax-comment': 'initial' };

/** Add only the initial palette and glass finish to structural CSS. */
export function resolveTheme(css, id = 'graphite-mono') {
  return `${css}\n${rule(themeFallback, { ...resets, ...paletteValues(palette(id)) })}\n${rule(glassFallback, FINISHES[0].values)}\n`;
}

/** Add the initial palette and the selectable palette/finish variants. */
export function resolveThemeWithVariants(css, id = 'graphite-mono') {
  const initial = resolveTheme(css, id);
  // Reset optional aliases for each selectable palette so a previously selected
  // palette cannot leave an override on a swatch or the document root.
  const palettes = PALETTES.map((entry) => rule(`[data-theme="${entry.id}"]`, { ...namedResets, ...paletteValues(entry) }));
  const finishes = FINISHES.map((entry) => rule(`[data-glass="${entry.id}"]`, entry.values));
  return `${initial}\n${[...palettes, ...finishes].join('\n')}\n`;
}
