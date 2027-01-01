// Tests of the Modal module itself (and of the Form schema that travels next to it): nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/modal/modal.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render } from './modal.mts';
import { ModalSchema } from './modal.contract.mts';
import { fixtures as typedFixtures } from './modal.fixtures.mts';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8');
const css = read('./modal.css');
const js = read('./modal.js');
const source = read('./modal.mts');
const contractSource = read('./modal.contract.mts');
const fixtures = JSON.parse(read('./modal.fixtures.json'));
const schema = JSON.parse(read('./modal.schema.json'));
const formSchema = JSON.parse(read('../form/form.schema.json'));

const FORM = { type: 'form', field: { label: 'Display name' } };
const MODAL = { type: 'modal', title: 'Try a display name', triggerLabel: 'Open example', children: { body: [FORM] } };

test('inline Form is the sole renderer input', () => {
  const data = { type: 'modal', title: 'Try a display name', triggerLabel: 'Open example', children: { body: [FORM] } };
  assert.equal(render(data, { n: 1 }), markup('modal-1', 'Try a display name', 'Open example', 'Display name'));
});

const markup = (p, title, trigger, label) => `<section class="modal-host"><button type="button" class="wlg-button" data-wlg-modal-open="${p}-dialog" aria-haspopup="dialog">${trigger}</button><p class="modal-result" id="${p}-result" role="status" aria-live="polite"></p><dialog class="modal-dialog wlg-glass wlg-modal" id="${p}-dialog" data-glass-fx aria-labelledby="${p}-title"><form method="dialog" class="wlg-modal__close-form"><button class="wlg-modal__close" aria-label="Close dialog"><span aria-hidden="true">×</span></button></form><h2 class="modal-title" id="${p}-title">${title}</h2><form class="modal-form" id="${p}-form" novalidate><label class="modal-label" for="${p}-field">${label}</label><input class="modal-input wlg-input" id="${p}-field" type="text" required aria-describedby="${p}-error" autocomplete="off"><p class="modal-error" id="${p}-error" role="alert" hidden></p><div class="modal-actions wlg-modal__actions"><button type="button" class="modal-cancel wlg-button" data-wlg-modal-cancel>Cancel</button><button type="button" class="modal-confirm wlg-button wlg-button--primary">Confirm</button></div></form></dialog></section>`;

test('fixtures: a list of {name, data} with an inline Form', () => {
  assert.deepEqual(fixtures.map(f => f.name), ['display-name']);
  for (const f of fixtures) {
    assert.deepEqual(Object.keys(f).sort(), ['data', 'name']);
    assert.deepEqual(Object.keys(f.data).sort(), ['children', 'title', 'triggerLabel', 'type']);
    assert.equal(f.data.type, 'modal');
    assert.deepEqual(f.data.children.body, [FORM]);
  }
});

test('every fixture renders with its placement number', () => {
  fixtures.forEach((f, i) => {
    const html = render(f.data, { n: i + 1 });
    assert.ok(html.startsWith('<section class="modal-host">') && html.endsWith('</section>'));
    assert.ok(html.includes(`>${f.data.children.body[0].field.label}</label>`));
  });
});

test('the schemas keep their ids and required fields (the Form is valid only as a Modal body and has no renderer)', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/modal.schema.json');
  assert.deepEqual(schema.required, ['type', 'title', 'triggerLabel', 'children']);
  assert.equal(formSchema.$id, 'https://html-skill.local/schemas/form.schema.json');
  assert.deepEqual(formSchema.required, ['type', 'field']);
});

test('exact markup of one placement', () => {
  assert.equal(render(MODAL, { n: 1 }), markup('modal-1', 'Try a display name', 'Open example', 'Display name'));
});

test('ids follow ctx.n (dialog, title, form, field, error, result) and the trigger points at the dialog', () => {
  for (const n of [1, 2, 17]) {
    const html = render(MODAL, { n });
    for (const id of ['dialog', 'title', 'form', 'field', 'error', 'result']) assert.ok(html.includes(`id="modal-${n}-${id}"`), `modal-${n}-${id}`);
    assert.ok(html.includes(`data-wlg-modal-open="modal-${n}-dialog"`));
    assert.ok(html.includes(`aria-labelledby="modal-${n}-title"`));
    assert.ok(html.includes(`for="modal-${n}-field"`));
    assert.ok(html.includes(`aria-describedby="modal-${n}-error"`), 'the description is on the input, not on the dialog');
    assert.equal(html.match(/id="/g).length, 6, 'no other ids');
  }
  const a = render(MODAL, { n: 1 }), b = render(MODAL, { n: 2 });
  assert.deepEqual(a.match(/id="[^"]+"/g).filter((x) => b.includes(x)), [], 'two placements of the same definitions share no id');
});

test('title, trigger label and field label are escaped, never interpreted as HTML', () => {
  const html = render({ ...MODAL, title: '<b>"T"</b> & \'t\'', triggerLabel: '<i>go</i> & "x"', children: { body: [{ type: 'form', field: { label: '<u>L</u> & \'l\'' } }] } }, { n: 1 });
  assert.equal(html, markup('modal-1', '&lt;b&gt;&quot;T&quot;&lt;/b&gt; &amp; &#39;t&#39;', '&lt;i&gt;go&lt;/i&gt; &amp; &quot;x&quot;', '&lt;u&gt;L&lt;/u&gt; &amp; &#39;l&#39;'));
  assert.doesNotMatch(html, /<b>|<i>|<u>/);
});

test('the former body reference is not part of the output', () => {
  assert.ok(!render(MODAL, { n: 1 }).includes('forms/display-name.json'));
});

test('the dialog follows the shared dialog contract: close icon, glass hook, no scrim click closing, Cancel hook, decided texts', () => {
  const html = render(MODAL, { n: 1 });
  assert.ok(html.includes('<form method="dialog" class="wlg-modal__close-form"><button class="wlg-modal__close" aria-label="Close dialog">'));
  assert.ok(html.includes('data-glass-fx'));
  assert.ok(html.includes('<button type="button" class="modal-cancel wlg-button" data-wlg-modal-cancel>Cancel</button>'));
  assert.ok(html.includes('<button type="button" class="modal-confirm wlg-button wlg-button--primary">Confirm</button>'));
  assert.ok(html.includes('<p class="modal-error" id="modal-1-error" role="alert" hidden></p>'), 'the error text is set by the script, never in the markup');
  assert.ok(js.includes('"Enter a value to continue."'));
  assert.ok(js.includes('"Confirmed:")+" "+v'));
  assert.doesNotMatch(js + html, /Confirmed locally|Nothing was sent|Enter a name to continue/);
});

test('modal.css holds the .wlg-modal rules and the .modal-* hooks, and is offline', () => {
  for (const sel of ['.wlg-modal {', '.wlg-modal:modal {', '.wlg-modal::backdrop {', '.wlg-modal > :first-child {', '.wlg-modal > h2:first-of-type {', '.wlg-modal__close-form {', '.wlg-modal__close {', '.wlg-modal__close:hover {', '.wlg-modal__actions {', 'html:not(.wlg-js) [data-wlg-modal-open] {',
    '.modal-host{', '.modal-result{', '.modal-result:empty{', '.modal-title{', '.modal-label{', '.modal-input[aria-invalid="true"]{', '.modal-error{']) assert.ok(css.includes(sel), sel);
  assert.equal(css.split('.wlg-modal {').length, 2, 'one copy of the base rule');
  const code = css.replace(/\/\*[^]*?\*\//g, '');
  assert.doesNotMatch(code, /@import|url\s*\(|https?:\/\//i);
  assert.doesNotMatch(css, /<\/style|<!--/i);
});

test('modal.js: one self-contained script, no network API, no storage, nothing that can close the script block', () => {
  // A leading comment block (for example the `// @ts-check` line of the client typing) is allowed; the code itself is one IIFE.
  assert.ok(js.replace(/^(?:\/\/[^\n]*\n|\/\*[\s\S]*?\*\/\s*)*/, '').startsWith('(function(){') && js.trimEnd().endsWith('})();'));
  assert.doesNotMatch(js, /<\/script/i);
  assert.doesNotMatch(js, /\b(fetch|XMLHttpRequest|WebSocket|EventSource|sendBeacon|localStorage|sessionStorage|indexedDB|import|require|eval)\b|new Function|https?:\/\//);
  assert.ok(js.includes('querySelectorAll(".modal-host")'));
  assert.ok(js.includes('WLGDialog.close(dlg,"confirm")'), 'closing goes through the shared dialog script');
  assert.ok(js.includes('wlg-dialog-open') && js.includes('preventScroll:true'));
});

function checkImports(source, expected) {
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  const imports = [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map(m => [Boolean(m[1]), m[2]]);
  assert.deepEqual(imports, expected);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\s*\(|node:|readFileSync|\bfetch\s*\(|tools\/|design\//);
}

test('renderer imports only util and labels at runtime and Modal as a type', () => {
  checkImports(source, [[false, '../../labels.mts'], [false, '../../util.mts'], [true, './modal.contract.mts']]);
});

test('contract reuses Form schema', () => {
  checkImports(contractSource, [[false, '@sinclair/typebox'], [true, '@sinclair/typebox'], [false, '../form/form.contract.mts']]);
});

test('committed schema equals the derived contract', () => {
  assert.deepEqual(schema, JSON.parse(JSON.stringify(ModalSchema)));
});

test('committed fixtures equal the typed fixtures', () => {
  assert.deepEqual(fixtures, typedFixtures);
});

test('every fixture names its title by placement at n=1 and n=2', () => {
  for (const f of fixtures) for (const n of [1, 2]) {
    const ctx = { n };
    assert.ok(render(f.data, ctx).includes(`aria-labelledby="modal-${n}-title"`), f.name);
  }
});

test('hostile title, trigger label and form label are escaped', () => {
  const hostile = `<script>alert("x & y")</script> < > ' "`;
  const escaped = '&lt;script&gt;alert(&quot;x &amp; y&quot;)&lt;/script&gt; &lt; &gt; &#39; &quot;';
  const data = { ...MODAL, title: hostile, triggerLabel: hostile, children: { body: [{ ...FORM, field: { label: hostile } }] } };
  const ctx = { n: 2 };
  const actual = render(data, ctx);
  assert.equal(actual, markup('modal-2', escaped, escaped, escaped));
});

test('missing children throws a TypeError', () => {
  assert.throws(() => render({ ...MODAL, children: undefined }, { n: 1 }), TypeError);
});
