import assert from "node:assert/strict";
import { readFile, mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { buildTree, compositionIssues, compositionPlacement, sourceProvenance, translateSourceIssue } from "../composition.mjs";
import { generate } from "../pipeline.mjs";
import { compareDocumentValidation } from "../composition.mjs";
import * as composition from "../composition.mjs";
import { checkSections } from "../sections.mjs";

const note = { type: "note", label: "Note", body: "Careful." };
const form = (label) => ({ type: "form", field: { label } });
const modal = (title, body) => ({ type: "modal", title, triggerLabel: "Open", children: { body: [body] } });
const section = (content) => ({ type: "section", title: "Intro", level: 2, content });
const ref = (ref, component) => ({ ref, component });
const freeze = (value) => {
  if (value && typeof value === "object") {
    Object.values(value).forEach(freeze);
    Object.freeze(value);
  }
  return value;
};

test("resolved components become an inline tree without mutating the loaded data", () => {
  const input = freeze({
    page: { title: "Sample", lang: "es", themePicker: false, index: true, components: ["s.json", "top.json"] },
    components: [section([
      ref("n.json", note),
      { type: "paragraph", text: [{ code: "x" }] },
      ref("inner.json", modal("Inner", form("Inner field"))),
      { type: "list", ordered: false, items: ["Item"] },
    ]), modal("Top", form("Top field"))],
    files: ["n.json", "inner.json", "top.json"],
  });
  const tree = buildTree(input);
  assert.deepEqual(tree, {
    type: "document", title: "Sample", lang: "es", themePicker: false, index: true,
    children: { content: [
      { type: "section", title: "Intro", level: 2, children: { content: [
        { type: "note", label: "Note", body: "Careful." },
        { type: "paragraph", text: [{ code: "x" }] },
        { type: "modal", title: "Inner", triggerLabel: "Open",
          children: { body: [{ type: "form", field: { label: "Inner field" } }] } },
        { type: "list", ordered: false, items: ["Item"] },
      ] } },
      { type: "modal", title: "Top", triggerLabel: "Open",
        children: { body: [{ type: "form", field: { label: "Top field" } }] } },
    ] },
  });
  assert.deepEqual(compositionIssues(tree), []);
});

test("source provenance maps expanded nodes and translates issues without mutation", () => {
  const blocks = [ref("same.json", note), { type: "paragraph", text: "x" },
    { type: "list", items: ["x"] }, ...Array.from({ length: 7 }, () => ({ type: "paragraph", text: "x" })), ref("same.json", note)];
  const input = freeze({ components: [note, section(blocks), note],
    files: ["top.json", "same.json", "same.json", "same.json"],
    sectionEntries: [{ section: null, file: "section.json" }] });
  const map = sourceProvenance(input);
  const check = (path, file, pointer) => assert.deepEqual(translateSourceIssue(map, { path, message: "problem" }), { file, pointer, message: "problem" });
  for (const suffix of ["/rows/1", "/recommended"]) {
    check(`/children/content/0${suffix}`, "top.json", suffix);
    check(`/children/content/1/children/content/0${suffix}`, "same.json", suffix);
    check(`/children/content/1/children/content/10${suffix}`, "same.json", suffix);
  }
  check("/children/content/1/level", "section.json", "/level");
  check("/children/content/1/children/content/1/text/0", "section.json", "/content/1/text/0");
  check("/children/content/1/children/content/2/items/0", "section.json", "/content/2/items/0");
  check("/children/content/2/rows/0", "same.json", "/rows/0");
  assert.equal(translateSourceIssue(map, { path: "/children/content/20/rows", message: "x" }), undefined);
  assert.equal(translateSourceIssue(map, { path: "/unknown", message: "x" }), undefined);
  assert.deepEqual(buildTree({ page: { title: "x" }, components: [note] }).children.content, [note]);
});

test("document validation provenance rejects missing source files", () => {
  const table = { type: 'table', caption: 'T', columns: ['A', 'B'], rows: [['short']] };
  assert.throws(() => compareDocumentValidation({ page: {}, components: [table], files: [], sectionEntries: [] }), /Missing source provenance.*children\/content\/0\/rows\/0/);
});

test("document validation provenance", () => {
  const link = [{ text: "missing", link: "missing" }];
  const table = { type: "table", caption: "Table", columns: ["A", "B"], rows: [[link]] };
  const comparison = { type: "comparison", caption: "Compare", columns: ["A", "B"], rows: [["a", "b"]], recommended: 2 };
  const s = { ...section([{ type: "paragraph", text: link }, { type: "list", items: [link] },
    ref("table.json", table), ref("table.json", table), ref("compare.json", comparison)]), level: 3 };
  const input = freeze({ page: { title: "Page" }, components: [table, s],
    files: ["top.json", "table.json", "table.json", "compare.json"], sectionEntries: [{ section: s, file: "section.json" }] });
  const before = JSON.stringify(input);
  const issues = compareDocumentValidation(input);
  assert.deepEqual(issues[0], checkSections(input.sectionEntries, [{ table, file: "top.json" }, { table, file: "table.json" }, { table: comparison, file: "compare.json" }]));
  assert.deepEqual(issues.map(({ file, pointer }) => [file, pointer]), [
    ["section.json", "/level"], ["top.json", "/rows/0"], ["table.json", "/rows/0"],
    ["table.json", "/rows/0"], ["compare.json", "/recommended"],
    ["section.json", "/content/0/text/0/link"], ["section.json", "/content/1/items/0/0/link"],
    ["top.json", "/rows/0/0/0/link"], ["table.json", "/rows/0/0/0/link"], ["table.json", "/rows/0/0/0/link"],
  ]);
  assert.equal(JSON.stringify(input), before);
  assert.equal(translateSourceIssue(sourceProvenance(input), { path: "/children/content/20/rows", message: "x" }), undefined);
});

test("document merge matches legacy precedence and provenance", () => {
  const link = [{ text: "missing", link: "missing" }];
  const good = () => ({ type: "table", caption: "T", columns: ["A", "B"], rows: [["a", "b"]] });
  const badRow = { ...good(), rows: [["a"]] };
  const badCaption = { ...good(), caption: "`" };
  const badLink = { ...good(), rows: [[link, "b"]] };
  const sections = Array.from({ length: 12 }, (_, i) => ({ ...section([{ type: "paragraph", text: "ok" }]), title: `Section ${i}` }));
  const check = (components) => {
    const entries = [], tables = [], files = [];
    for (const [i, c] of components.entries()) {
      if (c.type === "section") {
        entries.push({ section: c, file: `s${i}.json` });
        for (const b of c.content) if ("ref" in b) { files.push(b.ref); if (["table", "comparison"].includes(b.component.type)) tables.push({ table: b.component, file: b.ref }); }
      } else { files.push(`t${i}.json`); if (["table", "comparison"].includes(c.type)) tables.push({ table: c, file: `t${i}.json` }); }
    }
    const input = freeze({ page: {}, components, files, sectionEntries: entries });
    assert.deepEqual(composition.mergedDocumentProblem(input), checkSections(entries, tables));
  };
  check(sections);
  check([...sections, badRow, badCaption]);
  check([...sections, badCaption, badRow]);
  check([{ ...sections[0], level: 3 }, badRow, badCaption]);
  check([{ ...sections[0], content: [{ type: "paragraph", text: link }] }, badLink]);
  check([sections[0], badLink]);
  check([{ ...sections[0], content: [ref("same.json", badRow), ref("same.json", badRow)] }]);
  check([...sections, { ...good(), columns: [] }]);
  check([...sections, { ...good(), rows: [] }]);
  check([...sections, { ...good(), columns: ["`", "B"] }]);
  check([...sections, { ...good(), type: "comparison", recommended: 2 }]);
  assert.throws(() => composition.mergedDocumentProblem({ page: {}, components: [badRow], files: [], sectionEntries: [] }), /Missing source provenance/);
});

// The component schemas currently permit empty columns and rows; if a schema gate
// tightens, those cases remain diagnostic precheck tests rather than runtime claims.
// recommended=0 is schema-invalid, so the lower boundary exercised here is 1.
test("document merge differential matrix", async (t) => {
  const table = (changes = {}) => ({ type: "table", caption: "T", columns: ["A", "B"], rows: [["a", "b"]], ...changes });
  const compare = (changes = {}) => table({ type: "comparison", ...changes });
  const missing = [{ text: "Missing", link: "missing" }];
  const paragraph = { type: "paragraph", text: missing };
  const list = { type: "list", ordered: false, items: [missing] };
  const s = (level = 2, content = [{ type: "paragraph", text: "ok" }]) => ({ ...section(content), level });
  const row = table({ rows: [["a"]] });
  const caption = table({ caption: "`" });
  const header = table({ columns: ["A", "`"] });
  const cases = [
    ["valid", [s(), table()], null],
    ["first heading", [s(3)], "/level"],
    ["heading jump", [s(), s(4)], "/level"],
    ["competing headings and table", [s(3), s(4), caption], "/level"],
    ["literal caption and header with invalid width", [table({ caption: "`", columns: ["`", "B"], rows: [["a"]] })], "/rows/0"],
    ["literal header with invalid width", [table({ columns: ["A", "`"], rows: [["a"]] })], "/rows/0"],
    ["empty columns before width", [table({ columns: [] })], "/columns"],
    ["empty rows before recommendation", [compare({ rows: [], recommended: 2 })], "/rows"],
    ["short width", [row], "/rows/0"],
    ["long width", [table({ rows: [["a", "b", "c"]] })], "/rows/0"],
    ["later width", [table({ rows: [["a", "b"], ["a"]] })], "/rows/1"],
    ["recommendation minimum valid", [compare({ recommended: 1 })], null],
    ["recommendation upper valid", [compare({ columns: ["A", "B", "C"], rows: [["a", "b", "c"]], recommended: 2 })], null],
    ["recommendation upper invalid", [compare({ recommended: 2 })], "/recommended"],
    ["recommendation single column", [compare({ columns: ["A"], rows: [["a"]], recommended: 1 })], "/recommended"],
    ["width before recommendation", [compare({ rows: [["a"]], recommended: 2 })], "/rows/0"],
    ["width then caption", [row, caption], "/rows/0"],
    ["literal caption then width", [caption, row], "/rows/0"],
    ["literal header then width", [header, row], "/rows/0"],
    ["width then header", [row, header], "/rows/0"],
    ["paragraph link", [s(2, [paragraph])], "/content/0/text/0/link"],
    ["list link", [s(2, [list])], "/content/0/items/0/0/link"],
    ["table link", [table({ rows: [[missing, "b"]] })], "/rows/0/0/0/link"],
    ["comparison link", [compare({ rows: [["a", missing]] })], "/rows/0/1/0/link"],
    ["section link before table link", [table({ rows: [[missing, "b"]] }), s(2, [list])], "/content/0/items/0/0/link"],
    ["section link with literal table caption", [s(2, [paragraph]), caption], "/content/0/text/0/link"],
    ["duplicate references", [s(2, [ref("same.json", row), ref("same.json", row)])], "/rows/0"],
    ["high indices", [s(2, [...Array.from({ length: 12 }, () => ({ type: "paragraph", text: "ok" })), list])], "/content/12/items/0/0/link"],
    ["high table index", [...Array.from({ length: 12 }, () => table()), row], "/rows/0"],
  ];
  for (const [name, components, pointer] of cases) await t.test(name, () => {
    const entries = [], tables = [], files = [];
    for (const [i, c] of components.entries()) {
      if (c.type === "section") {
        entries.push({ section: c, file: `section-${i}.json` });
        for (const b of c.content) if ("ref" in b) {
          files.push(b.ref);
          if (["table", "comparison"].includes(b.component.type)) tables.push({ table: b.component, file: b.ref });
        }
      } else {
        const file = `component-${i}.json`;
        files.push(file);
        if (["table", "comparison"].includes(c.type)) tables.push({ table: c, file });
      }
    }
    const input = freeze({ page: {}, components, files, sectionEntries: entries });
    const before = JSON.stringify(input);
    const expected = checkSections(entries, tables);
    assert.equal(expected?.pointer ?? null, pointer);
    assert.deepEqual(composition.mergedDocumentProblem(input), expected);
    assert.equal(JSON.stringify(input), before);
  });
});

test("early placement agrees with tree placement for the four legacy guards", () => {
  for (const [parent, slot, child] of [
    ["document", "content", "form"], ["section", "content", "form"],
    ["section", "content", "section"], ["modal", "body", "note"],
  ]) assert.equal(compositionPlacement(parent, slot, child), "rejected");
  assert.equal(compositionPlacement("modal", "body", "form"), "accepted");
  assert.equal(compositionPlacement("document", "content", "missing"), "unknown");
});

// The existing CLI fixtures exercise the same invalid cases before the tree gate is reached.
for (const [name, component, files, issue] of [
  ["top-level Form", form("Field"), ["block.json"],
    '/children/content/0: "form" (form-content) is not accepted in document.content; accepted: container, block, overlay.'],
  ["section referencing a Form", section([ref("f.json", form("Field"))]), ["f.json"],
    '/children/content/0/children/content/0: "form" (form-content) is not accepted in section.content; accepted: block, overlay.'],
  ["section referencing a section", section([ref("inner.json", section([{ type: "paragraph", text: "Inner text" }]))]), ["inner.json"],
    '/children/content/0/children/content/0: "section" (container) is not accepted in section.content; accepted: block, overlay.'],
  ["Modal with a non-Form body", modal("Wrong", note), ["block.json"],
    '/children/content/0/children/body/0: "note" (block) is not accepted in modal.body; accepted: form-content.'],
]) {
  test(`both composition models reject: ${name}`, () => {
    const tree = buildTree({ page: { title: "Sample", components: ["block.json"] }, components: [component], files });
    assert.ok(compositionIssues(tree).includes(issue));
  });
}
