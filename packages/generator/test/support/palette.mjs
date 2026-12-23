// Palette facts for tests, read from the UI theme catalog (the same data core.css is built from): the 16 theme ids, a role's colour in a theme and contrast maths.
import { THEME_IDS, themeRoles } from "../../../ui/themes/resolve.mjs";

export const THEMES = THEME_IDS;
/** A palette role (without the leading --) as the hex string the catalog declares. */
export const roleOf = (theme, name) => themeRoles(theme)[name];
export const rgbOf = (hex) => { const m = /^#([0-9a-f]{6})$/i.exec(hex.trim()); if (!m) throw new Error(`not a plain hex colour: ${hex}`); return [0, 2, 4].map((i) => parseInt(m[1].slice(i, i + 2), 16)); };
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
const lum = (c) => 0.2126 * lin(c[0]) + 0.7152 * lin(c[1]) + 0.0722 * lin(c[2]);
export const ratio = (a, b) => { const x = lum(a), y = lum(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
