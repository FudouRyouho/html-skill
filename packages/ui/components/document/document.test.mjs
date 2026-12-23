import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { renderPage, escapeHtml } from '../../../generator/render.mjs';
import { render } from './document.mts';

 test('prepared shell exactly matches generator output', () => {
  for (const page of [{ title: 'A & <B>', lang: 'en' }, { title: 'Otra', lang: 'es' }]) {
    const lang = escapeHtml(page.lang), title = escapeHtml(page.title);
    const css = readFileSync(new URL('./document.css', import.meta.url), 'utf8').replace(/\r\n?/g, '\n').replace(/\n+$/, '');
    // Frozen byte-for-byte shell of the original generator for empty pages.
    const expected = `<!doctype html>\n<html lang="${lang}">\n<head>\n<meta charset="utf-8">\n<meta name="viewport" content="width=device-width, initial-scale=1">\n<title>${title}</title>\n<style>\n\n/* ui component: document.css */\n${css}\n</style>\n</head>\n<body class="wlg-page">\n<main>\n<header class="hero"><h1>${title}</h1></header>\n<div class="wlg-shell"><div class="wlg-shell__grid">\n<div class="wlg-shell__slot"></div>\n<div class="wlg-shell__body">\n\n</div></div></div>\n</main>\n</body>\n</html>\n`;
    assert.equal(render({ lang, title, designCss: '', css: `/* ui component: document.css */\n${css}`, pickerMarkup: '', body: '', scripts: [] }), expected);
    assert.equal(renderPage(page, [], undefined, undefined, []), expected);
  }
});

test('hero header omits the description paragraph when absent and includes it when present', () => {
  const base = { lang: 'en', title: 'T', designCss: '', css: '', pickerMarkup: '', body: '', scripts: [] };
  const withoutDescription = render(base);
  assert.ok(withoutDescription.includes('<header class="hero"><h1>T</h1></header>'));
  assert.ok(!withoutDescription.includes('<p>'));
  const withDescription = render({ ...base, description: 'A subtitle &amp; more' });
  assert.ok(withDescription.includes('<header class="hero"><h1>T</h1>\n<p>A subtitle &amp; more</p></header>'));
});

test('root validates raw CSS and script contents and preserves valid script bytes', () => {
  const base = { lang: 'en', title: 'T', designCss: 'a{}', css: 'b{}', pickerMarkup: '', body: '<script type="application/json">{}</script>', scripts: [{ content: 'one();', banner: false }, { content: 'two();', banner: 'ui: example.js' }] };
  const html = render(base);
  assert.ok(html.includes('<style>\na{}\nb{}\n</style>'));
  assert.ok(html.includes('<script type="application/json">{}</script>'));
  assert.ok(html.includes('\n<script>\none();\n</script>\n<script>\n/* ui: example.js */\ntwo();\n</script>'));
  for (const field of ['designCss', 'css']) {
    assert.throws(() => render({ ...base, [field]: 'x</StYlE extra' }), { message: `${field} contains </style` });
  }
  assert.throws(() => render({ ...base, scripts: [{ content: 'x</ScRiPt extra', banner: false }] }), { message: 'scripts[0].content contains </script' });
  assert.throws(() => render({ ...base, scripts: [{ content: '', banner: 'x</ScRiPt extra' }] }), { message: 'scripts[0].banner contains </script' });
  assert.throws(() => render({ ...base, scripts: [{ content: '', banner: false }, { content: 'ok();', banner: '*/alert(1);//' }] }), { message: 'scripts[1].banner contains */' });
  assert.ok(render({ ...base, scripts: [{ content: 'ok();', banner: '' }] }).includes('\n<script>\n/*  */\nok();\n</script>'));
});

test('a module script is emitted as type="module" and still validated; classic scripts keep their bytes', () => {
  const base = { lang: 'en', title: 'T', designCss: '', css: '', pickerMarkup: '', body: '', scripts: [] };
  const html = render({ ...base, scripts: [{ content: 'one();', banner: false }, { content: 'export function go() {}\ngo(document);', banner: 'ui: m.mjs', type: 'module' }] });
  assert.ok(html.includes('\n<script>\none();\n</script>\n<script type="module">\n/* ui: m.mjs */\nexport function go() {}\ngo(document);\n</script>'));
  assert.throws(() => render({ ...base, scripts: [{ content: 'x</ScRiPt extra', banner: false, type: 'module' }] }), { message: 'scripts[0].content contains </script' });
  assert.ok(!render({ ...base, scripts: [{ content: 'a();', banner: false }] }).includes('type='));
});
