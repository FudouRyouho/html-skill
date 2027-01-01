// Pure UI Theme Picker markup. Theme metadata comes from the UI theme catalog.
//   paletteCard({ id, name, selected? }) -> string
//       Pure. One `<label class="tp-card" data-theme="id">` radio card; its swatches are that palette's real tokens.
//   themePicker(title: string, cards: (scheme: 'dark'|'light') => string, selectedName?: string, lang?: string) -> string
//       Pure. The page header (`.tp-bar`, trigger `#theme-open` carrying `data-wlg-modal-open="theme-dialog"`) followed by the
//       `<dialog id="theme-dialog" data-theme-picker>`; `title` is HTML-escaped and trimmed, and `selectedName` is HTML-escaped;
//       `cards('dark'|'light')` supplies the palette cards, normally `palettes(tokens).filter(scheme).map(paletteCard).join(a newline)`.
//   FINISHES -> readonly string[]   the data-glass values of packages/ui/core.css; the first is the default.
// This module owns the markup; its sibling CSS and client script own presentation and behavior.
// It imports only the fixed texts (labels.mts), reads no file, writes nothing, and has no module-level effects.

import { clientLabels, labelsFor } from '../../labels.mts';

export const FINISHES = Object.freeze(['tinted-separation', 'frosted-diffusion']);   // data-glass values of packages/ui/core.css; the first is the default
// This fallback only titles an id that carries no name (the glass finishes).
const paletteLabel = (id: string) => id.split('-').map(w => (w[0] ?? '').toUpperCase() + w.slice(1)).join(' ');

/** Pure: one theme-picker card. The label carries its own data-theme, so every swatch is that palette's real token. */
export function paletteCard({ id, name, selected = false }: { id: string; name?: string; selected?: boolean }) {
  const sw = ['--surface', '--tint', '--accent', '--palette-mark-1', '--palette-mark-2', '--palette-mark-3'].map(v => `<i style="background:var(${v})"></i>`).join('');
  return `<label class="tp-card" data-theme="${id}"><input type="radio" name="theme" value="${id}"${selected ? ' checked' : ''}><span class="tp-sw" aria-hidden="true">${sw}</span><span class="tp-name"><span class="tp-aa" aria-hidden="true">Aa</span> <span class="tp-label">${escapeHtml(name ?? paletteLabel(id))}</span></span></label>`;
}

const escapeHtml = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const ICON = '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 3a9 9 0 1 0 0 18c1.4 0 2-.9 2-1.8 0-1.2-1-1.6-1-2.7 0-.9.7-1.5 1.6-1.5H17a4 4 0 0 0 4-4c0-4.4-4-8-9-8Z"/><circle cx="7.5" cy="11" r="1"/><circle cx="10" cy="7" r="1"/><circle cx="14.5" cy="7" r="1"/></svg>';
/** Pure: the shared Theme Picker page header and its dialog. `cards(scheme)` returns the palette cards of one scheme. */
export function themePicker(title: string, cards: (scheme: string) => string, selectedName = 'Graphite Mono', lang?: string) {
  const t = labelsFor(lang);
  const client = clientLabels(t, { 'data-tp-same': 'themeApplied', 'data-tp-preview': 'themePreview' });
  const finish = (id: string) => `<label class="tp-finish" data-glass="${id}"><input type="radio" name="glass" value="${id}"${id === FINISHES[0] ? ' checked' : ''}><span class="tp-finish-scene tp-scene"><span class="tp-chip wlg-glass" data-glass-fx>${t.glass}</span></span><span class="tp-label">${paletteLabel(id)}</span></label>`;
  return `<header class="tp-bar wlg-glass" data-glass-fx>
<p class="tp-bar__title">${escapeHtml(title.trim())}</p>
<div class="tp-bar__end">
<p class="tp-status" role="status" data-tp-applied>${escapeHtml(selectedName)} · Tinted Separation</p>
<button type="button" id="theme-open" class="wlg-button wlg-glass tp-trigger" data-glass-fx data-wlg-modal-open="theme-dialog" aria-haspopup="dialog" aria-label="${t.changeTheme}" title="${t.changeTheme}">${ICON}</button>
</div>
</header>
<dialog id="theme-dialog" class="wlg-modal wlg-glass tp-dialog" data-glass-fx data-theme-picker${client} aria-labelledby="theme-dialog-h">
<form method="dialog" class="wlg-modal__close-form"><button class="wlg-modal__close" aria-label="${t.closeDialog}"><span aria-hidden="true">×</span></button></form>
<h2 id="theme-dialog-h" class="tp-title">${t.theme}</h2>
<div class="tp-body">
<fieldset class="tp-fieldset"><legend>${t.palette}</legend>
<p class="tp-group">${t.dark}</p>
<div class="tp-cards">
${cards('dark')}
</div>
<p class="tp-group">${t.light}</p>
<div class="tp-cards">
${cards('light')}
</div>
</fieldset>
<fieldset class="tp-fieldset"><legend>${t.glassFinish}</legend>
<div class="tp-finishes">
${FINISHES.map(finish).join('\n')}
</div>
</fieldset>
</div>
<form method="dialog" class="wlg-modal__actions tp-actions"><p class="tp-note" role="status" data-tp-note></p><button class="wlg-button" value="cancel">${t.cancel}</button><button class="wlg-button wlg-button--primary" value="confirm">${t.confirm}</button></form>
</dialog>`;
}
