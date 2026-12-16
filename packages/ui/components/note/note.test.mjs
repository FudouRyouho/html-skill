// Tests of the Note module itself: nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/note/note.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, NOTE_ICONS } from './note.mts';
import { NoteSchema } from './note.contract.mts';
import { fixtures as typedFixtures } from './note.fixtures.mts';

const KINDS = ['note', 'tip', 'important', 'warning', 'caution'];
const css = readFileSync(new URL('./note.css', import.meta.url), 'utf8');
const source = readFileSync(new URL('./note.mts', import.meta.url), 'utf8');
const contractSource = readFileSync(new URL('./note.contract.mts', import.meta.url), 'utf8');
const schemaJson = JSON.parse(readFileSync(new URL('./note.schema.json', import.meta.url), 'utf8'));
const fixtures = JSON.parse(readFileSync(new URL('./note.fixtures.json', import.meta.url), 'utf8'));

test('markup structure per kind: aside, label with icon and text, body', () => {
  for (const kind of KINDS) {
    const html = render({ kind, label: 'L', body: 'B' });
    assert.equal(html, `<aside class="note wlg-note" data-kind="${kind}"><p class="note-label wlg-label"><svg class="note-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${NOTE_ICONS[kind]}</svg><span>L</span></p><p class="note-body">B</p></aside>`);
  }
});

test('an icon exists per kind, they are all different and carry no colour', () => {
  assert.deepEqual(Object.keys(NOTE_ICONS), KINDS);
  assert.equal(new Set(Object.values(NOTE_ICONS)).size, 5);
  for (const icon of Object.values(NOTE_ICONS)) assert.doesNotMatch(icon, /#[0-9a-f]{3,8}\b|fill|stroke|style|rgb\(|hsl\(/i);
});

test('an absent kind is the note kind', () => {
  assert.equal(render({ label: 'L', body: 'B' }), render({ kind: 'note', label: 'L', body: 'B' }));
  assert.match(render({ label: 'L', body: 'B' }), /data-kind="note"/);
});

test('label and body are escaped, never interpreted as HTML', () => {
  const html = render({ label: '<b>&"\'', body: '<script>x</script> & "q" \'s\'' });
  assert.ok(html.includes('<span>&lt;b&gt;&amp;&quot;&#39;</span>'));
  assert.ok(html.includes('<p class="note-body">&lt;script&gt;x&lt;/script&gt; &amp; &quot;q&quot; &#39;s&#39;</p>'));
  assert.doesNotMatch(html, /<b>|<script>/);
});

test('the module imports at runtime only the relative ../../util.mts (plus the type-only ./note.contract.mts): no typebox, no node: modules, no fs, no network, nothing from tools/ or design/', () => {
  const code = source.replace(/^\s*\/\/.*$/gm, '');
  const imports = [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map((m) => [Boolean(m[1]), m[2]]);
  assert.deepEqual(imports, [[false, '../../util.mts'], [true, './note.contract.mts']]);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|typebox|readFileSync|\bfetch\(|tools\/|design\//);
});

test('note.contract.mts imports only @sinclair/typebox (its Static import is type-only)', () => {
  const code = contractSource.replace(/^\s*\/\/.*$/gm, '');
  const imports = [...code.matchAll(/^\s*import\s+(type\s+)?[^'"]*['"]([^'"]+)['"]/gm)].map((m) => [Boolean(m[1]), m[2]]);
  assert.deepEqual(imports, [[false, '@sinclair/typebox'], [true, '@sinclair/typebox']]);
  assert.doesNotMatch(code, /\bimport\s*\(|\brequire\(|node:|readFileSync|\bfetch\(|tools\/|design\//);
});

test('contract: the committed note.schema.json equals the schema derived now from note.contract.mts', () => {
  assert.deepEqual(schemaJson, JSON.parse(JSON.stringify(NoteSchema)));
  assert.equal(schemaJson.$id, 'https://html-skill.local/schemas/note.schema.json');
  assert.equal(schemaJson.additionalProperties, false);
  assert.deepEqual(schemaJson.required, ['type', 'label', 'body']);
  assert.deepEqual(schemaJson.properties.kind.enum, KINDS);
});

test('fixtures: note.fixtures.json equals the exports of note.fixtures.mts', () => {
  assert.deepEqual(fixtures, JSON.parse(JSON.stringify(typedFixtures)));
});

test('no inline colour literals in the markup or in the stylesheet', () => {
  for (const f of fixtures) assert.doesNotMatch(render(f.data), /#[0-9a-f]{3,8}\b|rgb\(|hsl\(|style=/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
});

test('note.css holds the scoped rules, once, and nothing that loads or breaks out', () => {
  for (const sel of ['.wlg-note', '.wlg-note > .note-label', '.wlg-note .note-icon', '.wlg-note > .note-body']) assert.equal(css.split(`\n${sel} {`).length, 2, sel);
  assert.match(css, /stroke: currentColor/);
  assert.doesNotMatch(css, /<\/style|<!--/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /@import|url\s*\(|https?:\/\//i);
  assert.doesNotMatch(css, /data-kind/, 'no per-kind rule');
});

test('fixtures: names in order, each renders its own kind', () => {
  assert.deepEqual(fixtures.map((f) => f.name), KINDS);
  for (const f of fixtures) assert.match(render(f.data), new RegExp(`data-kind="${f.name}"`));
});
