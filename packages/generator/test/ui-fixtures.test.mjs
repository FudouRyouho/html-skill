// Transversal contract test: every fixture of every UI library component (packages/ui/components/<name>/<name>.fixtures.json) is valid data for that
// component, checked with the generator's generated validator (packages/generator/validators/<name>.mjs). The boards do not validate fixtures; this test does.
// Run: node --test packages/generator/test/ui-fixtures.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadRegistry } from "../../ui/registry.mts";

const here = fileURLToPath(new URL(".", import.meta.url));
const { names, components, path } = loadRegistry();
const fixtureNames = names.filter((name) => components.get(name).fixtures);
const schema = (name) => components.get(name).contract?.schema;
const readFixtures = (name) => JSON.parse(readFileSync(path(name, components.get(name).fixtures.json), "utf8"));
const validatorFile = (name) => join(here, "..", "validators", `${name}.mjs`);
const loadValidator = async (name) => (await import(pathToFileURL(validatorFile(name)).href)).default;

test("at least the Note, Table and Comparison components ship fixtures", () => {
  assert.ok(fixtureNames.includes("note") && fixtureNames.includes("table") && fixtureNames.includes("comparison"), `components with fixtures: ${fixtureNames.join(", ")}`);
});

for (const name of fixtureNames) {
  test(`${name}: every fixture is {name, data}, names are unique and each data validates against the ${name} schema`, async () => {
    const fixtures = readFixtures(name);
    assert.ok(Array.isArray(fixtures) && fixtures.length > 0, "a non-empty list");
    // Schema-backed fixtures use generated validators; schema-free fixtures are checked for their documented shape.
    const hasSchema = Boolean(schema(name));
    if (hasSchema) assert.ok(existsSync(validatorFile(name)), `a generated validator exists for ${name}`);
    else assert.equal(existsSync(validatorFile(name)), false, `${name} has no schema, so no validator`);
    const validate = hasSchema ? await loadValidator(name) : (d) => Array.isArray(d.entries) && d.entries.every((e) => Number.isInteger(e.level) && typeof e.title === "string" && typeof e.anchor === "string");
    const seen = new Set();
    for (const f of fixtures) {
      // Some fixtures supply renderer-only context (such as highlighted Code).
      assert.deepEqual(Object.keys(f).sort(), f.context === undefined ? ["data", "name"] : ["context", "data", "name"], "only name and data (and an optional context)");
      assert.match(f.name, /^[a-z][a-z0-9-]*$/, `fixture name ${f.name}`);
      assert.ok(!seen.has(f.name), `duplicate fixture name ${f.name}`);
      seen.add(f.name);
      assert.equal(validate(f.data), true, `${name}/${f.name}: ${JSON.stringify(validate.errors)}`);
    }
  });
}

// RULE (D39): a component may ship fixtures without a schema. Such a component has no generated validator either and its fixtures are checked for the shape of their documented data only.
// Only the Page index is in that situation today: its fixtures describe the entries of the index, and its manifest flag belongs to the generator's composition schema, not to the component.
test("a component may ship fixtures without a schema: only page-index does, and it has no validator", () => {
  const withoutSchema = fixtureNames.filter((name) => !schema(name));
  assert.equal(withoutSchema.length, 1, "only one component ships fixtures without a schema");
  assert.equal(existsSync(validatorFile(withoutSchema[0])), false, "no validator for a component without a schema");
  for (const name of fixtureNames.filter(schema)) {
    assert.ok(existsSync(path(name, schema(name))) && existsSync(validatorFile(name)), `${name} has a schema and a validator`);
  }
});

test("page and section schemas do not reference board-only components", () => {
  // Only schema-backed board renderers are checked here, not the index flag or nested contracts.
  const boardOnly = names.filter((name) => {
    const { kind, pageBlock } = components.get(name);
    return kind === "block" && !pageBlock && schema(name);
  });
  for (const name of ["page", "section"]) {
    const text = readFileSync(join(here, "..", "schemas", `${name}.schema.json`), "utf8");
    for (const component of boardOnly) {
      assert.doesNotMatch(text, new RegExp(`\\b${component}\\b`, "i"), `${name} must not reference ${component}`);
    }
  }
});

test("Modal fixtures: each nested Form validates against the Form schema", async () => {
  const fixtures = readFixtures("modal");
  const dependencies = components.get("modal").uses.filter((name) => components.get(name).kind === "contract-only");
  assert.equal(dependencies.length, 1, "Modal has one Form contract");
  const [form] = dependencies;
  const validateForm = await loadValidator(form);
  for (const f of fixtures) {
    assert.equal(f.context, undefined);
    assert.equal(f.data.children.body.length, 1);
    assert.equal(validateForm(f.data.children.body[0]), true, `modal/${f.name}: ${JSON.stringify(validateForm.errors)}`);
  }
});

test("Table fixtures: plain, row-headers (rowHeaders true), extensions (dividers/zebra/stickyFirstColumn all true), spanned (a { span, cell } body cell), code-runs", () => {
  const fixtures = readFixtures("table");
  assert.deepEqual(fixtures.map((f) => f.name), ["plain", "row-headers", "extensions", "spanned", "code-runs"]);
  assert.equal(fixtures[1].data.rowHeaders, true);
  const extensions = fixtures[2].data;
  assert.deepEqual([extensions.dividers, extensions.zebra, extensions.stickyFirstColumn], [true, true, true]);
  const spanned = fixtures[3].data;
  assert.deepEqual(spanned.rows[1][1], { span: 2, cell: "Nightly, every day" });
});

test("Note fixtures keep the agreed order: note, tip, important, warning, caution", () => {
  const fixtures = readFixtures("note");
  assert.deepEqual(fixtures.map((f) => f.name), ["note", "tip", "important", "warning", "caution"]);
});

test("Comparison fixtures: three-options (3 options by 4 criteria), two-options and two-options-no-recommendation, rectangular, recommended (when present) inside the columns; the schema is closed", async () => {
  const fixtures = readFixtures("comparison");
  assert.deepEqual(fixtures.map((f) => f.name), ["three-options", "two-options", "two-options-no-recommendation"]);
  const [three, two, none] = fixtures.map((f) => f.data);
  assert.deepEqual([three.columns.length - 1, three.rows.length], [3, 4]);
  assert.equal(two.columns.length - 1, 2);
  for (const d of [three, two]) assert.ok(Number.isInteger(d.recommended) && d.recommended >= 1 && d.recommended < d.columns.length);
  for (const d of [three, two, none]) for (const r of d.rows) assert.equal(r.length, d.columns.length);
  // The third fixture pins the optional `recommended`: two options, the same criteria style, and no recommended field at all.
  assert.equal(none.columns.length - 1, 2);
  assert.equal("recommended" in none, false, "no recommended field");
  const validate = await loadValidator("comparison");
  assert.equal(validate(none), true, JSON.stringify(validate.errors));
  for (const bad of [{ ...three, recommended: 0 }, { ...three, recommended: 1.5 }, { ...three, rowHeaders: true }, { ...three, type: "table" }]) assert.equal(validate(bad), false, JSON.stringify(bad).slice(0, 80));
  const { recommended, ...without } = three;
  assert.equal(validate(without), true, "recommended is optional");
});

test("Code fixtures: only the -highlighted fixtures carry a context, exactly { highlighted: string }; a page can never supply it because the Code schema rejects it", async () => {
  const fixtures = readFixtures("code");
  const validate = await loadValidator("code");
  assert.deepEqual(fixtures.filter((f) => f.context !== undefined).map((f) => f.name), ["typescript-highlighted", "diff-highlighted"]);
  for (const f of fixtures.filter((x) => x.context !== undefined)) {
    assert.deepEqual(Object.keys(f.context), ["highlighted"]);
    assert.equal(typeof f.context.highlighted, "string");
    assert.equal(validate({ ...f.data, highlighted: f.context.highlighted }), false, `${f.name}: highlighted is not a field of the code schema`);
  }
});
