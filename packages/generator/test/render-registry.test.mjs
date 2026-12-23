import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { basename } from "node:path";
import { loadNavigationAssets, loadPickerAssets } from "../design-assets.mjs";
import { renderPage, createPageBlockContexts } from "../render.mjs";
import { runs, renderSection } from "../sections.mjs";
import * as sectionModule from "../sections.mjs";
import { auditInlineSvg } from "../svg-audit-inline.mjs";
import { diagramHash, svgDigest } from "../svg-inline.mjs";
import { loadRegistry } from "../../ui/registry.mts";

test('renderPage rejects unsafe externally supplied assets before invoking picker markup', () => {
  const page = { title: 'T' };
  const picker = () => ({ css: [], js: [], markup: () => { throw new Error('markup called'); } });
  const cases = [
    [ [[{ name: 'x', css: '</STYLE' }]], 'design[0].css contains </style' ],
    [ [[], { ...picker(), css: [{ name: 'x', css: '</STYLE' }] }], 'picker.css[0].css contains </style' ],
    [ [[], { ...picker(), js: [{ name: 'x', js: '</SCRIPT' }] }], 'picker.js[0].js contains </script' ],
    [ [[], undefined, { css: '</STYLE', js: '' }], 'navigation.css contains </style' ],
    [ [[], undefined, { css: '', js: '</SCRIPT' }], 'navigation.js contains </script' ],
    [ [[], undefined, undefined, { css: [{ css: '</STYLE' }] }], 'dialog.css[0].css contains </style' ],
    [ [[], undefined, undefined, { js: [{ js: '</SCRIPT' }] }], 'dialog.js[0].js contains </script' ],
    [ [[], undefined, undefined, undefined, { css: [{ css: '</STYLE' }] }], 'copy.css[0].css contains </style' ],
    [ [[], undefined, undefined, undefined, { js: [{ js: '</SCRIPT' }] }], 'copy.js[0].js contains </script' ],
  ];
  for (const [args, message] of cases) assert.throws(() => renderPage(page, [], undefined, undefined, ...args), { message });
});

test('plaintext page preserves synthetic assets and flag-specific output in all four combinations', () => {
  const code = { type: 'code', language: 'plaintext', source: 'a < b & c' };
  const design = [{ name: 'base.css', css: '/* base bytes */\n.x { color: red; }' }];
  const picker = { css: [{ name: 'picker.css', css: '.picker { color: blue; }' }], js: [{ name: 'picker.js', js: 'pickerStart();' }], markup: () => '<div id="synthetic-picker">Picker</div>' };
  const navigation = { css: '.synthetic-nav { color: green; }', js: 'navStart();' };
  const dialog = { css: [], js: [{ name: 'dialog.js', js: 'dialogStart();' }] };
  const copy = { css: [], js: [{ name: 'copy.js', js: 'copyStart();' }] };
  for (const index of [false, true]) for (const themePicker of [false, true]) {
    const page = renderPage({ title: 'T & U', index, themePicker }, [code], undefined, undefined,
      design, themePicker ? picker : undefined, index ? navigation : undefined, dialog, copy);
    assert.ok(page.startsWith('<!doctype html>\n<html lang="en">'));
    assert.ok(page.endsWith('\n</body>\n</html>\n'));
    assert.ok(page.includes('/* ui: base.css */\n/* base bytes */\n.x { color: red; }'));
    assert.ok(page.includes('<h1>T &amp; U</h1>'));
    assert.ok(page.includes('<code id="wlg-code-1" class="language-plaintext">a &lt; b &amp; c</code>'));
    assert.ok(page.includes('\ncopyStart();\n'));
    for (const text of ['.synthetic-nav { color: green; }', 'navStart();', 'data-wlg-pagenav']) assert.equal(page.includes(text), index, text);
    for (const text of ['.picker { color: blue; }', 'pickerStart();', 'id="synthetic-picker"', 'dialogStart();']) assert.equal(page.includes(text), themePicker, text);
    assert.doesNotMatch(page, /<(?:script|link)\b[^>]*(?:src|href)=["']https?:/i);
  }
});

const registry = loadRegistry();
const requireEsm = createRequire(import.meta.url);
const source = readFileSync(new URL("../render.mjs", import.meta.url), "utf8");
const fixturesFor = ({ name, fixtures }) => JSON.parse(readFileSync(registry.path(name, fixtures.json), "utf8"));
const rendererFor = ({ name, renderer }) => requireEsm(registry.path(name, renderer)).render;

test("render.mjs imports no component renderer statically", () => {
  const imports = [...source.matchAll(/^\s*import\s+(?:[^"'();]+?\s+from\s+)?["']([^"']+)["']/gm)];
  assert.ok(imports.length > 0);
  for (const [, specifier] of imports) {
    assert.match(specifier, /^(?:\.{1,2}\/|node:)/);
    assert.doesNotMatch(specifier, /(?:^|\/)components\//);
  }
});

test("context factory follows manifests, services and placement indexes exactly", () => {
  const calls = [];
  const adapters = {
    highlight: (i) => { calls.push(['highlight', i]); return { highlighted: undefined }; },
    'diagram-svg': (i) => { calls.push(['diagram-svg', i]); return { svg: 'svg', hash: 'hash', digest: 'digest' }; },
    'inline-runs': (i) => { calls.push(['inline-runs', i]); return { runs }; },
  };
  const contexts = createPageBlockContexts(registry.components.values(), adapters);
  assert.equal(contexts.get('note')(1, 0), undefined);
  assert.deepEqual(contexts.get('modal')(2, 1), { n: 2 });
  assert.deepEqual(contexts.get('code')(3, 2), { n: 3, highlighted: undefined });
  assert.deepEqual(contexts.get('diagram')(4, 3), { n: 4, svg: 'svg', hash: 'hash', digest: 'digest' });
  assert.deepEqual(contexts.get('table')(5, 4), { n: 5, runs });
  assert.deepEqual(contexts.get('comparison')(6, 5), { n: 6, runs });
  assert.deepEqual(calls, [['highlight', 2], ['diagram-svg', 3], ['inline-runs', 4], ['inline-runs', 5]]);
});

test('context factory rejects duplicate types and unavailable services', () => {
  const block = (type, needs = []) => ({ name: type, pageBlock: { type }, needs });
  assert.throws(() => createPageBlockContexts([block('x'), block('x')], {}), /duplicate.*x/i);
  assert.throws(() => createPageBlockContexts([block('x', ['unknown'])], {}), /service.*unknown/i);
  assert.throws(() => createPageBlockContexts([block('x', ['highlight'])], { highlight: undefined }), /service.*highlight/i);
});

test('section wrapper preserves rendered children and empty blocks exactly', () => {
  const { renderSectionParts } = sectionModule;
  const section = { type: 'section', level: 2, title: 'A & B', content: [{ type: 'paragraph', text: '' }, { ref: 'x', component: {} }] };
  let calls = 0;
  const old = renderSection(section, 'a-b', { renderRef: () => { calls++; return '<b>ref</b>'; } });
  assert.equal(calls, 1);
  assert.equal(renderSectionParts(section, 'a-b', ['<p class="doc-p"></p>', '<b>ref</b>']), old);
  assert.equal(renderSectionParts(section, 'a-b', []), '<section class="doc-section" aria-labelledby="a-b"><h2 id="a-b">A &amp; B</h2>\n\n</section>');
});

test('generator selects the public tree traversal', () => {
  assert.match(source, /renderTree\s*\(/);
});

test('section references share leaf indexes with standalone blocks', () => {
  const { components, expected, html, diagrams } = allPageBlocks();
  const section = { type: 'section', level: 2, title: 'Section', content: components.slice(1, 3).map(component => ({ ref: 'fixture', component })) };
  const page = renderPage({ title: 'Indexes' }, [components[0], section, ...components.slice(3)], { html }, diagrams, []);
  for (const markup of expected) assert.ok(page.includes(markup));
});

function allPageBlocks() {
  const components = [], expected = [], html = [], diagrams = [];
  for (const component of registry.components.values()) {
    if (!component.pageBlock) continue;
    const { type } = component.pageBlock;
    const fixtures = fixturesFor(component);
    // Tabs is rendered with plain Note panels: its UI fixture holds highlighted Code, and its children take the placement numbers after it
    // (tabs sorts last among page blocks, so nothing else shifts).
    const tabsNote = (label) => ({ type: "tab-panel", label, children: { content: [{ type: "note", kind: "note", label, body: `${label} body` }] } });
    const tabsData = { type: "tabs", label: "Tabs parity", children: { panel: [tabsNote("One"), tabsNote("Two")] } };
    const fixture = type === "code" ? fixtures.find(f => f.context?.highlighted !== undefined) : type === "tabs" ? { data: tabsData } : fixtures[0];
    assert.ok(fixture, `${type} needs a render fixture`);
    assert.equal(fixture.data.type, type);
    const i = components.push(fixture.data) - 1;
    const n = i + 1;
    let ctx;
    switch (type) {
      case "code":
        html[i] = fixture.context.highlighted;
        ctx = { n, highlighted: html[i] };
        break;
      case "diagram": {
        const rootId = `wlg-diagram-${n}`, captionId = `diagram-${n}-caption`;
        const svg = `<svg id="${rootId}" viewBox="0 0 10 10" width="10" role="img" aria-labelledby="${captionId}"><path d="M0 0"/></svg>`;
        const fallbacks = {};
        assert.equal(auditInlineSvg(svg, { rootId, captionId, fallbacks }), null);
        const hash = diagramHash({ source: fixture.data.source, config: {}, versions: {}, fallbacks });
        diagrams[i] = { svg, hash, digest: svgDigest(svg) };
        ctx = { n, ...diagrams[i] };
        break;
      }
      case "modal":
        ctx = { n };
        break;
      case "comparison":
      case "table":
        ctx = { n, runs };
        break;
      case "note":
        break;
      case "tabs": {
        const renderNote = rendererFor(registry.components.get("note"));
        ctx = { n, renderChild: (node) => renderNote(node) };
        break;
      }
      default:
        assert.fail(`missing parity probe for ${type}`);
    }
    expected.push(rendererFor(component)(fixture.data, ctx));
  }
  return { components, expected, html, diagrams };
}

test('renderPage preserves ordered placements and duplicate-title anchors with section refs', () => {
  const { components, expected, html, diagrams } = allPageBlocks();
  const first = { type: 'section', level: 2, title: 'Repeat', content: [{ type: 'paragraph', text: 'Start' }, { ref: 'x', component: components[1] }] };
  const second = { type: 'section', level: 2, title: 'Repeat', content: [{ ref: 'y', component: components[2] }] };
  const page = renderPage({ title: 'Mixed' }, [components[0], first, second, ...components.slice(3)], { html }, diagrams, []);
  const ordered = [expected[0], 'id="repeat"', '<p class="doc-p">Start</p>', expected[1], 'id="repeat-2"', expected[2], ...expected.slice(3)];
  let position = -1;
  for (const part of ordered) {
    const next = page.indexOf(part, position + 1);
    assert.ok(next > position, part.slice(0, 80));
    position = next;
  }
  for (const markup of expected) assert.equal(page.split(markup).length - 1, 1);
});

test("renderPage emits each registered page block exactly as its UI renderer does", () => {
  const { components, expected, html, diagrams } = allPageBlocks();
  const page = renderPage({ title: "Registry parity" }, components, { html }, diagrams, []);
  assert.equal(page.match(/<div class="wlg-shell__body">\n([\s\S]*?)\n<\/div><\/div><\/div>\n<\/main>/)?.[1], expected.join("\n"));
});

test("generated component stylesheets have finite, unique CSS order keys", () => {
  const needed = new Set(["document", "page-index", ...[...registry.components.values()].filter(m => m.pageBlock).map(m => m.name)]);
  for (const name of needed) {
    for (const dependency of registry.components.get(name).uses ?? []) needed.add(dependency);
  }
  const keys = new Set();
  for (const { name, css, cssOrder } of registry.components.values()) {
    if (!needed.has(name) || !css) {
      assert.equal(cssOrder, undefined, `${name} does not contribute CSS to generated pages`);
      continue;
    }
    assert.ok(Number.isFinite(cssOrder), `${name} needs a finite cssOrder`);
    assert.ok(!keys.has(cssOrder), `${name} repeats CSS order key ${cssOrder}`);
    keys.add(cssOrder);
  }
});

test("renderPage emits component stylesheet banners once in manifest CSS order", async () => {
  const { components, html, diagrams } = allPageBlocks();
  const flags = { title: "CSS order", index: true, themePicker: true };
  const section = { type: "section", level: 2, title: "Overview", content: [] };
  const page = renderPage(flags, [section, ...components], { html }, diagrams, undefined,
    await loadPickerAssets(), loadNavigationAssets());
  const style = page.match(/<style>\n([\s\S]*?)\n<\/style>/)?.[1];
  assert.ok(style);
  const actual = [...style.matchAll(/^\/\* ui component: (.+) \*\/$/gm)].map(([, file]) => file);
  const expected = [...registry.components.values()]
    .filter(m => m.css && m.cssOrder !== undefined)
    .sort((a, b) => a.cssOrder - b.cssOrder)
    .map(m => basename(m.css));
  assert.deepEqual(actual, expected);
});

const dialogJsOrder = 20;
const pickerJsOrder = 100;

function emittedComponents() {
  const needed = new Set([...registry.components.values()].filter(m => m.pageBlock).map(m => m.name));
  needed.add("page-index");
  for (const name of needed) {
    for (const dependency of registry.components.get(name).uses ?? []) needed.add(dependency);
  }
  return [...needed].map(name => registry.components.get(name)).filter(m => m.clientScript);
}

test("generator-emitted component scripts have finite, unique JS order keys distinct from the glue keys", () => {
  const emitted = new Set(emittedComponents());
  const keys = new Set([dialogJsOrder, pickerJsOrder]);
  for (const component of registry.components.values()) {
    const { name, jsOrder } = component;
    if (!emitted.has(component)) {
      assert.equal(jsOrder, undefined, `${name} does not contribute JavaScript to generated pages`);
      continue;
    }
    assert.ok(Number.isFinite(jsOrder), `${name} needs a finite jsOrder`);
    assert.ok(!keys.has(jsOrder), `${name} repeats JS order key ${jsOrder}`);
    keys.add(jsOrder);
  }
  for (const name of ["dock"]) {
    assert.ok(registry.components.get(name).clientScript);
    assert.equal(registry.components.get(name).jsOrder, undefined);
  }
  assert.ok(registry.components.get("tabs").clientScript);
  assert.ok(Number.isFinite(registry.components.get("tabs").jsOrder), "tabs is a page block and ships its script");
});

const jsFile = (path) => readFileSync(path, "utf8").replace(/\r\n?/g, "\n").replace(/\n+$/, "");
const withoutHeader = (text) => text.replace(/^(?:\s*(?:\/\/[^\n]*|\/\*[^]*?\*\/))*\s*/, "");
const scriptBlock = (banner, js, type) => `\n<script${type ? ` type="${type}"` : ""}>\n${banner ? `/* ${banner} */\n` : ""}${js}\n</script>`;
const scriptsAfterMain = (page) => page.split("</main>")[1].split("\n</body>")[0];

test("renderPage emits complete client scripts in manifest and glue key order", async () => {
  const { components, html, diagrams } = allPageBlocks();
  const section = { type: "section", level: 2, title: "Overview", content: [] };
  const flags = { title: "JS order", index: true, themePicker: true };
  const picker = await loadPickerAssets();
  const result = renderPage(flags, [section, ...components], { html }, diagrams, [], picker, loadNavigationAssets());
  const entries = emittedComponents().map(({ name, clientScript, clientScriptEmbed, clientInit, banner, jsOrder }) => {
    const text = jsFile(registry.path(name, clientScript));
    // A module script is embedded as written, then its init function is called with the document.
    if (clientScriptEmbed === "module") return [jsOrder, scriptBlock(banner, `${text}\n${clientInit}(document);`, "module")];
    return [jsOrder, scriptBlock(banner, clientScriptEmbed === "strip-leading-comments" ? withoutHeader(text) : text)];
  });
  const dialog = jsFile(new URL("../../ui/dialog.js", import.meta.url));
  entries.push([dialogJsOrder, scriptBlock("ui: dialog.js", dialog)]);
  entries.push([pickerJsOrder, picker.js.map(({ name, js }) => scriptBlock(`design asset: ${name}`, js)).join("")]);
  assert.equal(scriptsAfterMain(result), entries.sort(([a], [b]) => a - b).map(([, block]) => block).join(""));
});

test("renderPage emits the named page-index renderer's markup in the indexed layout", () => {
  const component = registry.components.get("page-index");
  assert.equal(component.pageBlock, false);
  const [{ data }] = fixturesFor(component);
  const sections = data.entries.map(({ level, title }) => ({ type: "section", level, title, content: [] }));
  const page = renderPage({ title: "Registry parity", index: true }, sections, undefined, undefined, [], undefined, { css: "", js: "" });
  const indexMarkup = page.match(/<div class="wlg-pn-layout wlg-shell__grid">\n([\s\S]*?)\n<div class="wlg-pn-body wlg-shell__body">/)?.[1];
  assert.equal(indexMarkup, rendererFor(component)(data));
});
