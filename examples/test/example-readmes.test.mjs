// Keeps each example's README in step with its JSON inputs and its screenshot in place.
// Screenshots are not compared byte by byte, because rendering differs between machines.
// Run: node --test examples/test/example-readmes.test.mjs
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { test } from "node:test";
import { exampleReadme } from "../../packages/generator/example-readmes.mjs";
import { examples } from "./list-examples.mjs";

// This one has a hand-written README.
const HAND_WRITTEN = "design-architecture";

const read = async (name) => (await readFile(new URL(`../${name}/README.md`, import.meta.url), "utf8")).replaceAll("\r\n", "\n");

for (const { name } of examples) {
  if (name !== HAND_WRITTEN) {
    test(name + ": the README matches what its inputs generate", async () => {
      assert.equal(await read(name), await exampleReadme(name), "stale: run node packages/generator/example-readmes.mjs");
    });
  }
  test(name + ": the README shows a committed screenshot", async () => {
    const images = [...(await read(name)).matchAll(/!\[[^\]]*\]\(([^)]+)\)/g)].map((match) => match[1]);
    assert.ok(images.length > 0, "no screenshot");
    for (const image of images) assert.ok(existsSync(new URL(`../${name}/${image}`, import.meta.url)), `missing ${image}`);
  });
}
