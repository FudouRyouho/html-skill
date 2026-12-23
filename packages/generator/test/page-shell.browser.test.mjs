// The page layout shell belongs to the document: the same zones with or without a page index, and a centre column whose width never depends on its content.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { browser, fileUrl, launch, load } from "./support/browser-page.mjs";

const cli = fileURLToPath(new URL("../cli.mjs", import.meta.url));
const skip = browser ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
let base, session;
const out = {};

function generate(name, manifest, source) {
  const files = {
    "page.json": { title: "A page title long enough to wrap in a narrow column", components: ["s.json"], ...manifest },
    "s.json": { type: "section", title: "Alpha", level: 2, content: [{ type: "paragraph", text: "Body text." }, { ref: "c.json" }] },
    "c.json": { type: "code", language: "plaintext", source },
  };
  const dir = join(base, name);
  spawnSync(process.execPath, ["-e", "require('fs').mkdirSync(process.argv[1],{recursive:true})", dir]);
  for (const [file, value] of Object.entries(files)) writeFileSync(join(dir, file), JSON.stringify(value));
  const output = join(dir, "document.html");
  const r = spawnSync(process.execPath, [cli, join(dir, "page.json"), output], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  return output;
}

before(async () => {
  base = mkdtempSync(join(tmpdir(), "page-shell-"));
  const long = "word ".repeat(80);
  out.plain = generate("plain", {}, "short");
  out.plainLong = generate("plain-long", {}, long);
  out.indexed = generate("indexed", { index: true }, "short");
  out.indexedLong = generate("indexed-long", { index: true }, long);
  if (browser) session = await launch();
});
after(async () => { await session?.cleanup(); rmSync(base, { recursive: true, force: true }); });

const measure = async (file, width) => {
  await load(session, fileUrl(file), { width });
  return session.evaluate(`(() => { const box = (s) => { const r = document.querySelector(s).getBoundingClientRect(); return { left: Math.round(r.left), width: Math.round(r.width) }; };
    return { hero: box(".hero"), body: box(".wlg-shell__body"), view: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth }; })()`);
};

for (const width of [1920, 1440, 1280, 1024, 800, 390]) {
  test(`${width}px: the same hero and centre column with or without an index, whatever the content`, skip, async () => {
    const results = {};
    for (const [name, file] of Object.entries(out)) results[name] = await measure(file, width);
    for (const [name, r] of Object.entries(results)) {
      assert.deepEqual(r.hero, results.plain.hero, `${name}: hero`);
      if (width >= 800) assert.deepEqual(r.body, results.plain.body, `${name}: centre column`);
      else assert.equal(r.body.width, results.plain.body.width, `${name}: centre column width`);
      assert.ok(r.scroll <= r.view, `${name}: horizontal overflow ${r.scroll} > ${r.view}`);
    }
  });
}

test("1440px matches the Document page board: a gutter-wide hero and a 3fr centre column after the index zone", skip, async () => {
  const r = await measure(out.plain, 1440);
  assert.equal(r.hero.left, 40);
  assert.equal(r.hero.width, r.view - 80);
  assert.equal(r.body.left, 344);
  assert.ok(Math.abs(r.body.width - (r.view - 80 - 288 - 32) * 0.75) <= 1, `centre ${r.body.width}`);
});
