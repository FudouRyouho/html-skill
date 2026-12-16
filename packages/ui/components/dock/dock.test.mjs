// Tests of the Dock stylesheet: the glass page index (.wlg-index) and its --dock variant. Design-only component: no renderer, schema or fixtures;
// the current-link behaviour (IntersectionObserver) lives in dock.js, tested in design/components.behavior.test.mjs. Nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/dock/dock.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const read = (rel) => readFileSync(new URL(rel, import.meta.url), 'utf8').replace(/\r\n/g, '\n');
const css = read('./dock.css');
const code = css.replace(/\/\*[^]*?\*\//g, '');
// The base rules (the former design/components.css) now follow the tokens in packages/ui/core.css (K3): the part of core.css from its first comment on.
const core = read('../../core.css');
const components = core.slice(core.indexOf('Wireframe Liquid Glass components — canonical source.'));
const patterns = read('../../../../design/patterns.css');

test('dock.css holds the .wlg-index rules (shell, label, links, hover and current state) and the --dock variant, once each', () => {
  for (const sel of ['.wlg-index {', '.wlg-index .wlg-label {', '.wlg-index a {', '.wlg-index a:hover, .wlg-index a[aria-current="location"] {', '.wlg-index a[aria-current="location"] { font-weight: 700; }',
    '.wlg-index--dock {', '.wlg-index--dock a {'])
    assert.equal(css.split('\n').filter((l) => l.startsWith(sel)).length, 1, sel);
});

test('links keep the 44px target; the current link is aria-current="location", never "true"; the dock is a pill with pill links', () => {
  assert.match(code, /\.wlg-index a \{[^}]*min-height: var\(--target\)/);
  assert.ok(!css.includes('aria-current="true"'));
  assert.ok(css.includes('.wlg-index--dock { border-radius: var(--radius-pill); }'));
  assert.ok(css.includes('.wlg-index--dock a { border-radius: var(--radius-pill); }'));
  assert.match(code, /\.wlg-index a:hover, \.wlg-index a\[aria-current="location"\] \{ background: var\(--tint\); color: var\(--accent-on-tint, var\(--accent\)\); \}/);
});

test('dock.css is offline, cannot end an inline style block and has no colour literal', () => {
  assert.doesNotMatch(code, /@import|url\s*\(|https?:\/\//i);
  assert.doesNotMatch(css, /<\/style|<!--/i);
  assert.doesNotMatch(code, /#[0-9a-f]{3,8}\b|\b(?:rgb|rgba|hsl|hsla|oklch|oklab|lab|lch|color-mix)\(/i);
});

test('the .wlg-index rules are gone from the base rules of core.css (formerly design/components.css) and design/patterns.css (single copy)', () => {
  assert.doesNotMatch(components + patterns, /wlg-index/);
});
