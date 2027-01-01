// One version for the whole repository (docs/versioning.md): the root package.json is the source, every other copy must match it.
// Run: node --test packages/generator/test/version.test.mjs
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const read = (path) => readFile(new URL("../../../" + path, import.meta.url), "utf8");
const json = async (path) => JSON.parse(await read(path));
const { version } = await json("package.json");

test("the root package.json holds a X.Y.Z version", () => assert.match(version ?? "", /^\d+\.\d+\.\d+$/));

for (const dir of ["packages/ui/", "packages/generator/"]) {
  test(dir + "package.json has the repository version", async () => assert.equal((await json(dir + "package.json")).version, version));
}

for (const dir of ["", "packages/ui/", "packages/generator/"]) {
  test(dir + "package-lock.json has the repository version", async () => {
    const lock = await json(dir + "package-lock.json");
    assert.deepEqual([lock.version, lock.packages[""].version], [version, version]);
  });
}

test("the skill has the repository version", async () => {
  const skill = await read("skills/html-skill/SKILL.md");
  assert.equal(/^ {2}version: "(.+)"$/m.exec(skill)?.[1], version);
});

test("the newest changelog entry is the repository version", async () => {
  const changelog = await read("CHANGELOG.md");
  assert.equal(/^## v(\d+\.\d+\.\d+)/m.exec(changelog)?.[1], version);
});
