// Draws the theme sheet of the skill: one tile per theme, each a screenshot of a real generated page.
// Run from the repository root: node packages/generator/theme-sheet.mjs
// Uses the generator's puppeteer and an installed Chrome, Edge or Chromium (WLG_MERMAID_BROWSER chooses one).
import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { PALETTES } from "../ui/themes/catalog.mjs";
import { findSystemBrowser } from "./browser.mjs";
import { generate } from "./pipeline.mjs";

const OUTPUT = fileURLToPath(new URL("../../skills/html-skill/assets/themes.png", import.meta.url));
const TILE = { width: 460, height: 380 };
const TOP = 40; // empty header band left out of every tile
const SHEET_WIDTH = 1400;

const executablePath = process.env.WLG_MERMAID_BROWSER || (await findSystemBrowser()).browser;
if (!executablePath) throw new Error("No Chrome, Edge or Chromium found; set WLG_MERMAID_BROWSER to its absolute path.");

// Loaded by path, like the other engines: the generator statically imports only relative files and node: built-ins.
const { default: puppeteer } = await import(pathToFileURL(createRequire(import.meta.url).resolve("puppeteer")).href);

const dir = await mkdtemp(join(tmpdir(), "theme-sheet-"));
const browser = await puppeteer.launch({ executablePath, headless: true });
try {
  const put = (name, data) => writeFile(join(dir, name), JSON.stringify(data));
  await put("section.json", { type: "section", level: 2, title: "A section", content: [
    { type: "paragraph", text: [{ text: "Body text, with " }, { link: "a-section", text: "a link" }, { text: " in it." }] },
    { ref: "note.json" },
  ] });
  await put("note.json", { type: "note", kind: "tip", label: "Tip", body: "A note on its surface." });

  const page = await browser.newPage();
  await page.setViewport(TILE);
  const tiles = [];
  for (const { id, scheme } of PALETTES) {
    await put("page.json", { title: "Page title", theme: id, components: ["section.json"] });
    await generate(join(dir, "page.json"), join(dir, "page.html"));
    await page.goto(pathToFileURL(join(dir, "page.html")).href, { waitUntil: "load" });
    tiles.push({ id, scheme, image: await page.screenshot({ encoding: "base64", clip: { x: 0, y: TOP, width: TILE.width, height: TILE.height - TOP } }) });
  }

  const group = (scheme, title) => `<h1>${title}</h1><div>${tiles.filter((tile) => tile.scheme === scheme)
    .map((tile) => `<figure><img src="data:image/png;base64,${tile.image}"><figcaption>${tile.id}</figcaption></figure>`).join("")}</div>`;
  await writeFile(join(dir, "sheet.html"), `<!doctype html><meta charset="utf-8"><style>
body { margin: 0; padding: 16px; background: #808080; color: #000; font-family: system-ui, sans-serif; }
h1 { margin: 0 0 12px; font-size: 36px; }
div { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; margin-bottom: 24px; }
figure { margin: 0; background: #fff; }
img { display: block; width: 100%; }
figcaption { padding: 8px 4px; font-size: 30px; font-weight: 700; text-align: center; white-space: nowrap; }
</style>${group("dark", "Dark")}${group("light", "Light")}`);
  await page.setViewport({ width: SHEET_WIDTH, height: 100 });
  await page.goto(pathToFileURL(join(dir, "sheet.html")).href, { waitUntil: "load" });
  await writeFile(OUTPUT, await page.screenshot({ fullPage: true }));
  console.log(`${OUTPUT}: ${(await readFile(OUTPUT)).length} bytes`);
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
