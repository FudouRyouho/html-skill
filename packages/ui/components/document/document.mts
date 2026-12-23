// HTML text and attributes must be escaped by the caller; markup is trusted.
// CSS and individual script contents are rejected if they contain a matching
// inline closing-tag prefix (case-insensitively). This is not sanitization or
// CSS/JS semantic validation. Script banners are trusted, but checked too.
export function checkInline(value: string, kind: 'style' | 'script', name: string): void {
  if (new RegExp(`</${kind}`, 'i').test(value)) throw new Error(`${name} contains </${kind}`);
}

export interface PreparedScript {
  content: string;
  banner: string | false;
  /** `module` emits `<script type="module">`; omitted means a classic script. */
  type?: 'module';
}
export interface PreparedDocument {
  lang: string;
  title: string;
  /** Optional hero subtitle shown under the title. Already HTML-escaped by the caller, same convention as `title`. */
  description?: string;
  designCss: string;
  css: string;
  pickerMarkup: string;
  body: string;
  /** Page index markup for the first zone of the shell; the zone stays reserved without it. */
  index?: string;
  scripts: PreparedScript[];
}

export function render({ lang, title, description, designCss, css, pickerMarkup, body, index, scripts }: PreparedDocument): string {
  checkInline(designCss, 'style', 'designCss');
  checkInline(css, 'style', 'css');
  const scriptHtml = scripts.map(({ content, banner, type }, i) => {
    checkInline(content, 'script', `scripts[${i}].content`);
    if (banner !== false) {
      checkInline(banner, 'script', `scripts[${i}].banner`);
      if (banner.includes('*/')) throw new Error(`scripts[${i}].banner contains */`);
    }
    return `\n<script${type === 'module' ? ' type="module"' : ''}>\n${banner === false ? '' : `/* ${banner} */\n`}${content}\n</script>`;
  }).join('');
  // The page index classes are added only when there is an index to style.
  const indexed = (names: string) => (index === undefined ? '' : names);
  return `<!doctype html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${title}</title>
<style>
${designCss}
${css}
</style>
</head>
<body class="wlg-page">
${pickerMarkup}<main>
<header class="hero"><h1>${title}</h1>${description ? `\n<p>${description}</p>` : ''}</header>
<div class="${indexed('wlg-pn-root ')}wlg-shell"><div class="${indexed('wlg-pn-layout ')}wlg-shell__grid">
${index ?? '<div class="wlg-shell__slot"></div>'}
<div class="${indexed('wlg-pn-body ')}wlg-shell__body">
${body}
</div></div></div>
</main>${scriptHtml}
</body>
</html>
`;
}
