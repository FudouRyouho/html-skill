// Tests of the Code module itself: nothing is imported from tools/ or design/.
// Run: node --test packages/ui/components/code/code.test.mjs
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { render, LANGUAGE_LABELS, languageLabel } from './code.mts';
import { CodeSchema } from './code.contract.mts';
import { fixtures as typedFixtures } from './code.fixtures.mts';
import { trustedHtml } from '../../util.mts';
import validate from '../../../generator/validators/code.mjs';

const css = readFileSync(new URL('./code.css', import.meta.url), 'utf8');
const source = readFileSync(new URL('./code.mts', import.meta.url), 'utf8');
const contractSource = readFileSync(new URL('./code.contract.mts', import.meta.url), 'utf8');
const fixtures = JSON.parse(readFileSync(new URL('./code.fixtures.json', import.meta.url), 'utf8'));
const schema = JSON.parse(readFileSync(new URL('./code.schema.json', import.meta.url), 'utf8'));
const fx = (name) => fixtures.find((f) => f.name === name).data;

const block = (id, label, cls, inner, json) => `<div class="wlg-code"><div class="wlg-code__bar"><span class="wlg-label">${label}</span><button type="button" class="wlg-button wlg-code__copy" data-wlg-copy="#${id}" aria-label="Copy ${label}">Copy</button><span class="wlg-label" role="status" data-wlg-copy-status></span></div><pre tabindex="0" role="group" aria-label="${label}"><code id="${id}" class="${cls}">${inner}</code></pre><script type="application/json" class="code-source">${json}</script></div>`;

test('fixtures: names in order, each carries only the schema data of a code block; only the two -highlighted fixtures add a fixture-level context.highlighted', () => {
  assert.deepEqual(fixtures.map((f) => f.name), ['plain-text-single-line', 'shell-long-line', 'json-multi-line', 'typescript', 'typescript-highlighted', 'diff-highlighted']);
  for (const f of fixtures) {
    const highlighted = f.name.endsWith('-highlighted');
    assert.deepEqual(Object.keys(f).sort(), highlighted ? ['context', 'data', 'name'] : ['data', 'name']);
    if (highlighted) {
      assert.deepEqual(Object.keys(f.context), ['highlighted']);
      assert.equal(typeof f.context.highlighted, 'string');
      assert.ok(f.context.highlighted.includes('<span class="hljs-'));
    }
    assert.deepEqual(Object.keys(f.data).sort(), ['language', 'source', 'type']);
    assert.equal(f.data.type, 'code');
  }
});

test('the schema keeps its id and the language rule', () => {
  assert.equal(schema.$id, 'https://html-skill.local/schemas/code.schema.json');
  assert.deepEqual(schema.required, ['type', 'language', 'source']);
});

test('plaintext: exact markup, escaped source, the language-plaintext class, no hljs class', () => {
  assert.equal(render(fx('plain-text-single-line'), { n: 1 }),
    block('wlg-code-1', 'Plain text', 'language-plaintext', 'GET /events?limit=2&amp;cursor=sample_2', '"GET /events?limit=2&cursor=sample_2"'));
  assert.doesNotMatch(render(fx('plain-text-single-line'), { n: 1, highlighted: '<b>x</b>' }), /hljs|<b>/, 'plaintext never uses the highlighted HTML');
});

test('highlighted: the supplied inner HTML is used as is, with the hljs and language classes', () => {
  const h = '<span class="hljs-attr">"a"</span>: <span class="hljs-number">1</span>';
  assert.equal(render({ type: 'code', language: 'json', source: '"a": 1' }, { n: 3, highlighted: h }),
    block('wlg-code-3', 'JSON', 'hljs language-json', h, '"\\"a\\": 1"'));
});

test('no highlighted supplied for a non-plaintext language: the source is shown as plain escaped text', () => {
  const html = render(fx('typescript'), { n: 2 });
  assert.match(html, /<code id="wlg-code-2" class="hljs language-typescript">export async function load\(url: string, limit = 2\): Promise&lt;string\[\]&gt; \{\n/);
  assert.doesNotMatch(html, /<span class="hljs-/);
  assert.doesNotMatch(html, /undefined/);
});

test('D14: without ctx.highlighted a non-plaintext language prints the ESCAPED source (never "undefined", no error) and the class stays hljs language-<lang>', () => {
  const data = { type: 'code', language: 'html', source: '<b class="x">&</b> \'q\'' };
  const expected = block('wlg-code-1', 'HTML', 'hljs language-html', '&lt;b class=&quot;x&quot;&gt;&amp;&lt;/b&gt; &#39;q&#39;', '"\\u003cb class=\\"x\\">&\\u003c/b> \'q\'"');
  for (const ctx of [{ n: 1 }, { n: 1, highlighted: undefined }]) {
    assert.equal(render(data, ctx), expected);
  }
  assert.doesNotMatch(expected, /undefined/);
});

test('the highlighted fixtures: language and text come from the board 01 fragments, context.highlighted is used as is and the code schema stays closed to it', () => {
  for (const [name, language, label] of [['typescript-highlighted', 'typescript', 'TypeScript'], ['diff-highlighted', 'diff', 'Diff']]) {
    const f = fixtures.find((x) => x.name === name);
    assert.equal(f.data.language, language);
    const html = render(f.data, { n: 1, highlighted: f.context.highlighted });
    assert.ok(html.includes(`<code id="wlg-code-1" class="hljs language-${language}">${f.context.highlighted}</code>`));
    assert.ok(html.includes(`<span class="wlg-label">${label}</span>`));
    assert.ok(f.context.highlighted.length > f.data.source.length, 'it is markup, not the source');
  }
  // The highlighted HTML is NOT part of the schema: data carrying it is not a code block the schema describes.
  assert.equal(schema.properties.highlighted, undefined);
  assert.equal(schema.additionalProperties, false);
  const { data, context } = typedFixtures.find(({ name }) => name === 'typescript-highlighted');
  assert.equal(validate(data), true);
  assert.equal(validate({ ...data, ...context }), false);
  assert.deepEqual(validate.errors.map(({ keyword, params }) => [keyword, params]), [
    ['additionalProperties', { additionalProperty: 'highlighted' }],
  ]);
});

test('ids and the copy target follow ctx.n', () => {
  for (const n of [1, 2, 17]) {
    const html = render(fx('shell-long-line'), { n });
    assert.ok(html.includes(`<code id="wlg-code-${n}" `));
    assert.ok(html.includes(`data-wlg-copy="#wlg-code-${n}"`));
  }
});

test('copy button and accessible names: Copy <label> on the button, the label as the name of the group', () => {
  const html = render(fx('json-multi-line'), { n: 1 });
  assert.ok(html.includes('<button type="button" class="wlg-button wlg-code__copy" data-wlg-copy="#wlg-code-1" aria-label="Copy JSON">Copy</button>'));
  assert.ok(html.includes('<pre tabindex="0" role="group" aria-label="JSON">'));
  assert.ok(html.includes('<span class="wlg-label" role="status" data-wlg-copy-status></span>'));
  assert.doesNotMatch(html, /\bhidden\b/, 'the copy button is hidden by CSS without JavaScript, not by an attribute');
});

test('copy payload: the exact source as JSON in script.code-source, CR LF kept, < and line separators escaped', () => {
  const src = 'a\r\nb</script><!-- \u2028\u2029 "q"';
  const html = render({ type: 'code', language: 'plaintext', source: src }, { n: 1 });
  const m = html.match(/<script type="application\/json" class="code-source">([^]*?)<\/script>/);
  assert.equal(JSON.parse(m[1]), src);
  assert.ok(m[1].includes('\\r\\n') && m[1].includes('\\u003c/script') && m[1].includes('\\u003c!--') && m[1].includes('\\u2028') && m[1].includes('\\u2029'));
  assert.doesNotMatch(m[1], /[<\r\n\u2028\u2029]/);
});

test('escaping: source, the language in the class and the label are never interpreted as HTML', () => {
  const html = render({ type: 'code', language: 'x"><i>', source: '<script>&"\'</script>' }, { n: 1 });
  assert.ok(html.includes('hljs language-x&quot;&gt;&lt;i&gt;'));
  assert.ok(html.includes('<span class="wlg-label">X&quot;&gt;&lt;i&gt;</span>'));
  assert.ok(html.includes('&lt;script&gt;&amp;&quot;&#39;&lt;/script&gt;</code>'));
  assert.doesNotMatch(html, /<i>/);
});

test('the label map: exactly the decided words, frozen, and render shows the label of every language in the map', () => {
  const expected = {
    bash: 'Shell', sh: 'Shell', shell: 'Shell', json: 'JSON', ts: 'TypeScript', typescript: 'TypeScript', js: 'JavaScript', javascript: 'JavaScript',
    html: 'HTML', css: 'CSS', md: 'Markdown', markdown: 'Markdown', diff: 'Diff', plaintext: 'Plain text', yaml: 'YAML', yml: 'YAML', xml: 'XML',
    python: 'Python', py: 'Python', http: 'HTTP', sql: 'SQL',
  };
  assert.deepEqual({ ...LANGUAGE_LABELS }, expected, 'a new word is a reviewed change');
  assert.ok(Object.isFrozen(LANGUAGE_LABELS));
  for (const [key, label] of Object.entries(expected)) {
    assert.equal(languageLabel(key), label, key);
    const html = render({ type: 'code', language: key, source: 'x' }, { n: 1 });
    assert.ok(html.includes(`<span class="wlg-label">${label}</span>`), key);
    assert.ok(html.includes(`aria-label="Copy ${label}"`) && html.includes(`<pre tabindex="0" role="group" aria-label="${label}">`), key);
  }
});

test('unknown language: the key as authored with its first letter capitalised; lookup is case-insensitive and ignores inherited properties', () => {
  assert.equal(languageLabel('rust'), 'Rust');
  assert.equal(languageLabel('go'), 'Go');
  assert.equal(languageLabel('c++'), 'C++');
  assert.equal(languageLabel('objectivec'), 'Objectivec');
  assert.equal(languageLabel('Rust'), 'Rust');
  assert.equal(languageLabel('JSON'), 'JSON');
  assert.equal(languageLabel('Bash'), 'Shell');
  assert.equal(languageLabel('constructor'), 'Constructor');
  assert.equal(languageLabel('__proto__'), '__proto__');
  assert.equal(languageLabel('toString'), 'ToString');
  assert.ok(render({ type: 'code', language: 'rust', source: 'fn main() {}' }, { n: 1 }).includes('<span class="wlg-label">Rust</span>'));
});

test('renderer and contract have only their declared dependencies', () => {
  const checkImports = (text, expected) => {
    const code = text.replace(/^\s*\/\/.*$/gm, '');
    const imports = [...code.matchAll(/^\s*import\s+([^'"\n]+?)\s+from\s+['"]([^'"]+)['"]/gm)];
    assert.equal([...code.matchAll(/^\s*import\b/gm)].length, imports.length);
    assert.deepEqual(imports.map(([, bindings, spec]) => [bindings, spec]), expected);
    assert.doesNotMatch(code, /\bimport\s*\(|\brequire\s*\(|node:|readFileSync|\bfetch\s*\(|tools\/|design\//);
  };
  checkImports(source, [
    ['{ clientLabels, labelsFor }', '../../labels.mts'],
    ['{ escape, jsonForScript }', '../../util.mts'],
    ['type { TrustedHtml }', '../../util.mts'],
    ['type { Code }', './code.contract.mts'],
  ]);
  checkImports(contractSource, [
    ['{ Type }', '@sinclair/typebox'],
    ['type { Static }', '@sinclair/typebox'],
  ]);
});

test('the committed schema equals the schema derived from the TypeBox contract', () => {
  assert.deepEqual(schema, JSON.parse(JSON.stringify(CodeSchema)));
});

test('the committed fixtures equal the typed fixtures, including highlight context', () => {
  assert.deepEqual(fixtures, typedFixtures);
});

test('fixture and hostile code placements keep their copy target and source', () => {
  const source = '</script><!--\u2028\u2029\r\n"\'&';
  const inputs = [...typedFixtures, ...['plaintext', 'constructor', 'x"><i>'].map((language) => ({
    name: language, data: { type: 'code', language, source },
  }))];
  for (const { name, data, context } of inputs) for (const n of [1, 2]) {
    const highlighted = context?.highlighted ?? trustedHtml('<span>highlight</span>');
    for (const ctx of [{ n }, { n, highlighted }]) {
      const html = render(data, ctx);
      assert.ok(html.includes(`data-wlg-copy="#wlg-code-${n}"`) && html.includes(`<code id="wlg-code-${n}"`), name);
      const match = html.match(/<code [^>]*>([\s\S]*?)<\/code><\/pre><script type="application\/json" class="code-source">([\s\S]*?)<\/script>/);
      assert.ok(match, `${name}: code and copy payload`);
      const [, inner, payload] = match;
      assert.equal(JSON.parse(payload), data.source, name);
      if (data.language !== 'plaintext' && 'highlighted' in ctx) assert.equal(inner, highlighted, name);
      else if (data.source === source) assert.equal(inner, '&lt;/script&gt;&lt;!--\u2028\u2029\r\n&quot;&#39;&amp;', name);
    }
  }
});

test('empty and hostile keys are returned as text by languageLabel', () => {
  assert.equal(languageLabel(''), '');
  assert.equal(languageLabel('x"><i>'), 'X"><i>');
});

test('code.css holds the Code rules once, scoped to .wlg-code, and nothing that loads or breaks out', () => {
  for (const sel of ['.wlg-code', '.wlg-code pre', '.wlg-code pre code', '.wlg-code__bar', '.wlg-code__copy', '.wlg-code__bar > .wlg-label:first-child', 'html:not(.wlg-js) .wlg-code__copy']) {
    assert.ok(css.split(`\n${sel} {`).length >= 2, sel);
  }
  assert.equal(css.split('\n.wlg-code pre {').length, 2);
  for (const cls of ['comment', 'keyword', 'string', 'number', 'title', 'type', 'attr', 'name', 'addition', 'deletion', 'emphasis']) assert.ok(css.includes(`.hljs-${cls}`), cls);
  for (const t of ['comment', 'keyword', 'string', 'number', 'function', 'type', 'property', 'tag', 'diff-add', 'diff-del']) assert.ok(css.includes(`var(--syntax-${t}`), t);
  assert.doesNotMatch(css, /<\/style|<!--/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /@import|url\s*\(|https?:\/\/|#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  assert.doesNotMatch(css.replace(/\/\*[\s\S]*?\*\//g, ''), /\.wlg-tabs|\.wlg-steps/, 'the rules of other components do not live here');
  assert.match(css.slice(0, css.indexOf('*/')), /\.wlg-label.*\.wlg-button.*core\.css[\s\S]*\.wlg-steps[\s\S]*patterns\.css[\s\S]*\.wlg-tabs__panel \.wlg-code[\s\S]*tabs\.css/, 'the header states the dependencies (D17)');
});
