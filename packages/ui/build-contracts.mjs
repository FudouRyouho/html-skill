// Development script (Node 24, no flags): derives the committed JSON artefacts of every UI component from its TypeScript sources.
//   node packages/ui/build-contracts.mjs [name ...]      (npm run build:contracts; with names, only those components are derived)
// For each packages/ui/components/<name>/ that has <name>.contract.mts it writes <name>.schema.json (the schema exported by the contract: the one export that carries a string $id)
// and, when <name>.fixtures.mts exists, <name>.fixtures.json (its `fixtures` export). Components are found by directory scan; output is JSON.stringify with 2 spaces and a trailing
// newline, and a file is rewritten only when its text changes, so a second run changes nothing.
// A contract may opt out of the schema file with `export const emitSchema = false` (the component keeps a typed contract but has no schema file or validator, like the Page index).
import { readdirSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), 'components');
const text = (value) => JSON.stringify(value, null, 2) + '\n';

function write(file, content) {
  if (existsSync(file) && readFileSync(file, 'utf8') === content) return false;
  writeFileSync(file, content);
  return true;
}

const only = process.argv.slice(2);
let changed = 0;
for (const entry of readdirSync(root, { withFileTypes: true }).filter((e) => e.isDirectory()).sort((a, b) => a.name.localeCompare(b.name))) {
  const name = entry.name;
  if (only.length > 0 && !only.includes(name)) continue;
  const dir = join(root, name);
  const contract = join(dir, `${name}.contract.mts`);
  if (!existsSync(contract)) continue;
  const contractModule = await import(pathToFileURL(contract).href);
  const schemas = Object.values(contractModule).filter((v) => v && typeof v === 'object' && typeof v.$id === 'string');
  if (schemas.length !== 1) throw new Error(`${name}.contract.mts must export exactly one schema with a $id (found ${schemas.length})`);
  const outputs = contractModule.emitSchema === false ? [] : [[join(dir, `${name}.schema.json`), text(schemas[0])]];
  const fixtureSource = join(dir, `${name}.fixtures.mts`);
  if (existsSync(fixtureSource)) {
    const { fixtures } = await import(pathToFileURL(fixtureSource).href);
    if (!Array.isArray(fixtures)) throw new Error(`${name}.fixtures.mts must export an array named fixtures`);
    outputs.push([join(dir, `${name}.fixtures.json`), text(fixtures)]);
  }
  for (const [file, content] of outputs) {
    const wrote = write(file, content);
    changed += wrote ? 1 : 0;
    console.log(`${wrote ? 'wrote    ' : 'unchanged'} ${name}/${file.slice(dir.length + 1)}`);
  }
}
console.log(`${changed} file(s) written`);
