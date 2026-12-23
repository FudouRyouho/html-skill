// Keeps every published example in step with the generator: it must generate from its inputs and match its committed document.
// Diagram geometry depends on the machine fonts, so SVGs are compared by structure (diagram-structure.mjs).
// Run: node --test examples/test/examples-sync.test.mjs
import assert from "node:assert/strict";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { generate } from "../../packages/generator/pipeline.mjs";
import { compareGenerated } from "./diagram-structure.mjs";
import { examples } from "./list-examples.mjs";

test("there are published examples", () => assert.ok(examples.length > 0));

for (const { name } of examples) {
  const dir = new URL("../" + name + "/", import.meta.url);
  test(name + ": the committed document matches what its inputs generate", async (t) => {
    const scratch = await mkdtemp(join(tmpdir(), "examples-sync-"));
    t.after(() => rm(scratch, { recursive: true, force: true }));
    const output = join(scratch, "document.html");
    await generate(fileURLToPath(new URL("artifacts/json/page.json", dir)), output);
    const committed = await readFile(new URL("document.html", dir), "utf8");
    assert.deepEqual(compareGenerated(await readFile(output, "utf8"), committed), []);
  });
}
