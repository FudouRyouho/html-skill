// Tests of the shared UI helper (util.mts): pure, no imports, exact outputs.
// Run: node --test packages/ui/util.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import * as util from './util.mts';

const { escape, jsonForScript } = util;

const source = readFileSync(new URL('./util.mts', import.meta.url), 'utf8');

test('util.mts has no imports, no file access, no network and no dependency on tools/ or design/', () => {
  const code = source.replace(/^\s*\/\/.*$/gm, '').replace(/\/\*\*[\s\S]*?\*\//g, '');
  assert.doesNotMatch(code, /\bimport\b|\brequire\(|node:|readFileSync|\bfetch\(|tools\/|design\//);
  assert.deepEqual(Object.keys(util).sort(), ['escape', 'jsonForScript', 'trustedHtml']);
});

test('trustedHtml is the explicit constructor of TrustedHtml: it returns the same string at runtime (the brand exists only in the type)', () => {
  assert.equal(util.trustedHtml('<b>x</b>'), '<b>x</b>');
  assert.match(source, /export type TrustedHtml = string & \{ readonly __trustedHtml: unique symbol \}/);
});

test('escape: exact output for " < > & and the apostrophe, every occurrence, & first (no double escaping of its own output)', () => {
  assert.equal(escape('"'), '&quot;');
  assert.equal(escape('<'), '&lt;');
  assert.equal(escape('>'), '&gt;');
  assert.equal(escape('&'), '&amp;');
  assert.equal(escape("'"), '&#39;');
  assert.equal(escape(`<a href="x" title='y'>&amp;</a>`), '&lt;a href=&quot;x&quot; title=&#39;y&#39;&gt;&amp;amp;&lt;/a&gt;');
  assert.equal(escape('plain text é → 1'), 'plain text é → 1');
});

test('escape converts with String(): numbers, null and undefined never throw', () => {
  assert.equal(escape(12), '12');
  assert.equal(escape(null), 'null');
  assert.equal(escape(undefined), 'undefined');
  assert.equal(escape(''), '');
});

test('jsonForScript: JSON text with < escaped (guards </script and <!--) and U+2028/U+2029 escaped', () => {
  assert.equal(jsonForScript('a</script>b'), '"a\\u003c/script>b"');
  assert.equal(jsonForScript('<!-- x'), '"\\u003c!-- x"');
  assert.equal(jsonForScript('\u2028\u2029'), '"\\u2028\\u2029"');
  assert.equal(jsonForScript({ a: ['<', 1] }), '{"a":["\\u003c",1]}');
  assert.equal(jsonForScript('line1\r\nline2\0'), '"line1\\r\\nline2\\u0000"');
  assert.equal(jsonForScript('"q"'), '"\\"q\\""');
  assert.equal(JSON.parse(jsonForScript('a</script>\u2028')), 'a</script>\u2028', 'the escapes are valid JSON and round-trip');
});
