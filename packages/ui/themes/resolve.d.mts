/** Every palette id in the catalog, in contract order. */
export const THEME_IDS: readonly string[];

/** One { id, name, scheme } entry per palette, in contract order. */
export function paletteOptions(): { id: string; name: string; scheme: string }[];

/** Resolved, structured fallback values used by the SVG renderer: custom-property names (without the leading `--`) to hex colour. */
export function themeRoles(id?: string): Record<string, string>;

/** Add only the initial palette and glass finish to structural CSS. */
export function resolveTheme(css: string, id?: string): string;

/** Add the initial palette and the selectable palette/finish variants. */
export function resolveThemeWithVariants(css: string, id?: string): string;
