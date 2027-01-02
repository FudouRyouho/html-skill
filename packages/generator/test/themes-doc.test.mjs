// The Themes table of the skill repeats the catalog, and the installed skill cannot read the catalog.
// Run: node --test packages/generator/test/themes-doc.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { PALETTES } from "../../ui/themes/catalog.mjs";
import { generate } from "../pipeline.mjs";

const doc = await readFile(new URL("../../../skills/html-skill/references/components.md", import.meta.url), "utf8");
const table = doc.split(/^## Themes\r?$/m)[1]?.split(/^## /m)[0] ?? "";
const rows = [...table.matchAll(/^\| `([^`]+)`( \(default\))? \| (dark|light) \|/gm)].map(([, id, mark, scheme]) => ({ id, scheme, isDefault: Boolean(mark) }));

test("the Themes table has exactly the ids and schemes of the catalog", () => {
  const pairs = (list) => list.map(({ id, scheme }) => `${id} ${scheme}`).sort();
  assert.deepEqual(pairs(rows), pairs(PALETTES));
});

test("the row marked default is the generator's default theme", async (t) => {
  const dir = await mkdtemp(join(tmpdir(), "themes-doc-test-"));
  t.after(() => rm(dir, { recursive: true, force: true }));
  await writeFile(join(dir, "note.json"), JSON.stringify({ type: "note", label: "Note", body: "Default theme" }));
  await writeFile(join(dir, "page.json"), JSON.stringify({ title: "Default theme", components: ["note.json"] }));
  await generate(join(dir, "page.json"), join(dir, "page.html"));
  const name = /--palette-name:\s*"([^"]+)"/.exec(await readFile(join(dir, "page.html"), "utf8"))?.[1];
  const actual = PALETTES.find((palette) => palette.name === name)?.id;
  assert.ok(actual, `the page names a catalog palette, got ${name}`);
  assert.deepEqual(rows.filter((row) => row.isDefault).map((row) => row.id), [actual]);
});
