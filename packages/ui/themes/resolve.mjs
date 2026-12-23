import { PALETTES, FINISHES } from './catalog.mjs';

export const THEME_IDS = Object.freeze(PALETTES.map(({ id }) => id));
export const paletteOptions = () => PALETTES.map(({ id, name, scheme }) => ({ id, name, scheme }));

// Fail fast on a bad id (a programmer error: a typo, or a caller that skipped schema validation), matching
// every other "Unknown X" check in this codebase. This is unrelated to the CSS-level fallback below, which
// exists because a data-theme attribute set at runtime by arbitrary script CANNOT be validated at build time.
function palette(id) {
  const selected = PALETTES.find((entry) => entry.id === id);
  if (!selected) throw new Error(`Unknown theme ${JSON.stringify(id)}; valid ids: ${THEME_IDS.join(', ')}`);
  return selected;
}

// FINISHES[0] is the documented default glass finish (Tinted Separation), the same "first catalog entry is
// the default" convention 'graphite-mono' (PALETTES[0].id) already follows for the theme parameter's default.
const DEFAULT_FINISH = FINISHES[0];

function rule(selector, values) {
  return `${selector} {\n${Object.entries(values).map(([key, value]) => `  ${key}: ${value};`).join('\n')}\n}`;
}

const paletteValues = ({ name, scheme, values }) => ({ '--palette-name': JSON.stringify(name), ...values, 'color-scheme': scheme });

/** Resolved, structured fallback values used by the SVG renderer: every key is one of this palette's
 * custom-property names without the leading `--`. Most map to a literal hex colour, but an aliased role
 * a palette declares as an exception (e.g. Polar Navy's --state-edge) maps to a var() reference instead. */
export function themeRoles(id = 'graphite-mono') {
  const { values } = palette(id);
  return Object.fromEntries(Object.entries(values).map(([key, value]) => [key.slice(2), value]));
}

// Matches any data-theme/data-glass value outside the catalog (absent, empty or unknown): an element that
// declares one of those must fall back to the active palette/finish, not inherit a NAMED ancestor's. Only
// meaningful where named [data-theme="x"]/[data-glass="x"] rules exist to compete with (resolveThemeWithVariants):
// resolveTheme's own single-theme output has no named rule for anything to leak from, so it stays plain :root,
// with no textual mention of any id other than the one selected (checked by packages/generator/test/theme-selection.test.mjs and
// packages/ui/dist.test.mjs: a page without the Theme Picker must not mention the other, unused palettes/finishes).
const themeFallback = `[data-theme]${THEME_IDS.map((t) => `:not([data-theme="${t}"])`).join('')}`;
const glassFallback = `[data-glass]${FINISHES.map(({ id: f }) => `:not([data-glass="${f}"])`).join('')}`;
// Aliased roles a palette need not declare itself (the alias rule, docs/decisions.md): reset them so a named
// ancestor's exception never leaks into the unknown-value fallback or a nested scope with no palette of its own.
const resets = { '--state-edge': 'initial', '--action-fill': 'initial', '--action-on': 'initial', '--palette-highlight': 'initial' };
// --syntax-comment is a pure hook (design/theme-model.mjs's PALETTE_NAME comment): no palette ever gives it a
// literal value, and only a named [data-theme="x"] rule may reset it — never :root or the unknown-value fallback.
const namedResets = { ...resets, '--syntax-comment': 'initial' };

/** Add only the initial palette and glass finish to structural CSS. */
export function resolveTheme(css, id = 'graphite-mono') {
  return `${css}\n${rule(':root', paletteValues(palette(id)))}\n${rule(':root', DEFAULT_FINISH.values)}\n`;
}

/** Add the initial palette and the selectable palette/finish variants. */
export function resolveThemeWithVariants(css, id = 'graphite-mono') {
  const initial = resolveTheme(css, id);
  // The unknown-value fallback (see the comment on themeFallback/glassFallback above), kept to the active
  // palette/finish, not merged into :root's own selector so a Picker-less page keeps mentioning only its one theme.
  const fallback = `${rule(themeFallback, { ...resets, ...paletteValues(palette(id)) })}\n${rule(glassFallback, DEFAULT_FINISH.values)}`;
  // Reset optional aliases for each selectable palette so a previously selected
  // palette cannot leave an override on a swatch or the document root.
  const palettes = PALETTES.map((entry) => rule(`[data-theme="${entry.id}"]`, { ...namedResets, ...paletteValues(entry) }));
  const finishes = FINISHES.map((entry) => rule(`[data-glass="${entry.id}"]`, entry.values));
  return `${initial}\n${fallback}\n${[...palettes, ...finishes].join('\n')}\n`;
}
