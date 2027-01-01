// Fixed texts by page language. Run: node --test packages/ui/labels.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { clientLabels, labelsFor } from "./labels.mts";
import { render as code } from "./components/code/code.mts";
import { render as diagram } from "./components/diagram/diagram.mts";
import { render as modal } from "./components/modal/modal.mts";
import { render as pageIndex } from "./components/page-index/page-index.mts";
import { themePicker } from "./components/theme-picker/theme-picker.mts";

const sources = {
  code: (lang) => code({ type: "code", language: "plaintext", source: "x" }, { n: 1, lang }),
  diagram: (lang) => diagram({ title: "T", textAlternative: "a" }, { n: 1, svg: "<svg></svg>", hash: "h", digest: "d", lang }),
  modal: (lang) => modal({ type: "modal", title: "T", triggerLabel: "Open", children: { body: [{ type: "form", field: { label: "F" } }] } }, { n: 1, lang }),
  pageIndex: (lang) => pageIndex({ entries: [{ level: 2, title: "A", anchor: "a" }] }, { lang }),
  themePicker: (lang) => themePicker("T", () => "", "Graphite Mono", lang),
};

test("every language table has the same keys, no empty text and no character that needs HTML escaping", () => {
  const en = labelsFor("en"), es = labelsFor("es");
  assert.deepEqual(Object.keys(es), Object.keys(en));
  for (const table of [en, es]) for (const [key, text] of Object.entries(table)) assert.match(text, /^[^&<>"']+$/, key);
  for (const key of Object.keys(en)) assert.notEqual(es[key], en[key], key);
});

test("the primary subtag decides, in any case; a missing or unknown language is English", () => {
  for (const lang of ["es", "es-AR", "ES-419"]) assert.equal(labelsFor(lang), labelsFor("es"), lang);
  for (const lang of [undefined, "en-GB", "fr", "est", "constructor"]) assert.equal(labelsFor(lang), labelsFor("en"), String(lang));
});

test("client texts are attributes only when they differ from English", () => {
  assert.equal(clientLabels(labelsFor("en"), { "data-a": "copied" }), "");
  assert.equal(clientLabels(labelsFor("es"), { "data-a": "copied" }), ' data-a="Copiado"');
});

for (const [name, render] of Object.entries(sources)) {
  test(`${name}: without a language the markup is the English one`, () => {
    assert.equal(render(undefined), render("en"));
  });
  test(`${name}: a Spanish page has no English label left`, () => {
    const html = render("es"), en = labelsFor("en");
    // Visible text and accessible names only; class names and ids may hold English words.
    const spoken = [...html.matchAll(/>([^<>]+)</g), ...html.matchAll(/(?:aria-label|title)="([^"]*)"/g)].map((m) => m[1]);
    for (const [key, text] of Object.entries(en)) assert.ok(!spoken.some((s) => s === text || s.startsWith(`${text} `)), `${key}: ${text}`);
  });
}

test("Spanish: the exact labels of each component", () => {
  const has = (html, ...parts) => { for (const p of parts) assert.ok(html.includes(p), p); };
  has(sources.pageIndex("es"), 'aria-label="En esta página"', "<summary>Índice</summary>", ">En esta página</p>");
  has(sources.diagram("es"), ">Alternativa en texto</p>");
  has(sources.code("es"), 'aria-label="Copiar Texto sin formato"', ">Copiar</button>", 'data-wlg-copied="Copiado"', "data-wlg-copy-failed=");
  has(sources.modal("es"), 'aria-label="Cerrar diálogo"', ">Cancelar</button>", ">Confirmar</button>", "data-wlg-required=", 'data-wlg-confirmed="Confirmado:"');
  has(sources.themePicker("es"), 'aria-label="Cambiar tema" title="Cambiar tema"', ">Tema</h2>", "<legend>Paleta</legend>", ">Oscuro</p>", ">Claro</p>", "data-tp-same=", "data-tp-preview=");
});
