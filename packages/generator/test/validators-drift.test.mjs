// The committed schemas and Ajv standalone validators must match what build-validators.mjs derives from the contracts.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const generator = join(dirname(fileURLToPath(import.meta.url)), "..");
const check = (dir) => spawnSync(process.execPath, [join(dir, "generator", "build-validators.mjs"), generator, "--check"], { encoding: "utf8" });

test("the committed schemas and validators are in sync with the contracts", () => {
  const result = check(join(generator, ".."));
  assert.equal(result.status, 0, result.stderr);
});

test("a hand-edited schema is reported as drift and nothing is written", () => {
  const scratch = mkdtempSync(join(tmpdir(), "wlg-drift-"));
  try {
    // A scratch copy of packages/ (without installed dependencies); Ajv still comes from the real generator install.
    cpSync(join(generator, ".."), scratch, { recursive: true, filter: (src) => !/[\\/](node_modules|dist|test)([\\/]|$)/.test(src) });
    const file = join(scratch, "generator", "schemas", "modal-ref.schema.json");
    const edited = readFileSync(file, "utf8").replace('"maxLength": 200', '"maxLength": 201');
    writeFileSync(file, edited);
    const result = check(scratch);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /drift between contracts, schemas and validators/);
    assert.match(result.stderr, /schemas\/modal-ref\.schema\.json/);
    assert.equal(readFileSync(file, "utf8"), edited, "--check never rewrites the file");
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
});
