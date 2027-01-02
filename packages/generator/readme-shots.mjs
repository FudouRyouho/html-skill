// Draws the screenshots of the root README in docs/images, each from a committed example generated with a chosen theme.
// Run from the repository root: node packages/generator/readme-shots.mjs
// Uses the generator's puppeteer and an installed Chrome, Edge or Chromium (WLG_MERMAID_BROWSER chooses one).
import { cp, mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { findSystemBrowser } from "./browser.mjs";
import { generate } from "./pipeline.mjs";

const EXAMPLES = fileURLToPath(new URL("../../examples/", import.meta.url));
const OUTPUT = fileURLToPath(new URL("../../docs/images/", import.meta.url));
const PAGE = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 800 };
const CARD = { width: 640, height: 300 };

// The architecture page is generated once (its diagrams are slow) and recoloured with its own picker; of the other examples only the live instance is drawn.
// `target` draws one component alone, centred in the card; without it the shot is the top of the page.
const SHOTS = [
  { name: "page-dark", example: "design-architecture", theme: "dusk-horizon", viewport: PAGE },
  { name: "page-light", example: "design-architecture", theme: "polar-navy", viewport: PAGE },
  { name: "phone", example: "design-architecture", theme: "violet-haven", viewport: PHONE },
  { name: "theme-picker", example: "design-architecture", theme: "violet-haven", viewport: PAGE, click: "#theme-open" },
  { name: "diagram", example: "design-architecture", theme: "glacial-cyan", viewport: CARD, target: ".wlg-figure__art", index: 2 },
  { name: "code", example: "design-architecture", theme: "ember-copper", viewport: CARD, target: ".wlg-code", index: 1 },
  { name: "comparison", example: "comparison", theme: "mint-meadow", viewport: CARD, target: ".doc-table-wrap" },
  { name: "tabs", example: "tabs", theme: "petrol-brass", viewport: CARD, target: ".wlg-tabs" },
  { name: "note", example: "note", theme: "rose-cream", viewport: CARD, target: ".wlg-note" },
  { name: "modal", example: "modal", theme: "peach-orchid-night", viewport: CARD, click: "[data-wlg-modal-open]" },
];

const executablePath = process.env.WLG_MERMAID_BROWSER || (await findSystemBrowser()).browser;
if (!executablePath) throw new Error("No Chrome, Edge or Chromium found; set WLG_MERMAID_BROWSER to its absolute path.");

// Loaded by path, like the other engines: the generator statically imports only relative files and node: built-ins.
const { default: puppeteer } = await import(pathToFileURL(createRequire(import.meta.url).resolve("puppeteer")).href);

const dir = await mkdtemp(join(tmpdir(), "readme-shots-"));

const build = async (example, fields) => {
  const input = join(dir, example);
  await cp(join(EXAMPLES, example, "artifacts", "json"), input, { recursive: true });
  const manifest = JSON.parse(await readFile(join(input, "page.json"), "utf8"));
  await writeFile(join(input, "page.json"), JSON.stringify({ ...manifest, ...fields }));
  await generate(join(input, "page.json"), join(dir, `${example}.html`));
};

// Chooses the theme in the page's own picker, as a reader does.
const chooseTheme = async (page, theme) => {
  await page.evaluate((id) => {
    const dialog = document.querySelector("dialog[data-theme-picker]");
    document.querySelector("#theme-open").click();
    dialog.querySelector(`input[value="${id}"]`).click();
    dialog.querySelector('button[value="confirm"]').click();
    if (dialog.open || document.documentElement.dataset.theme !== id) throw new Error(`The picker did not apply ${id}`);
  }, theme);
  await new Promise((done) => setTimeout(done, 100)); // the dialog gives the focus back to its button
  await page.evaluate(() => document.activeElement.blur());
};

const browser = await puppeteer.launch({ executablePath, headless: true });
try {
  await mkdir(OUTPUT, { recursive: true });
  await build("design-architecture", {});
  for (const { name, example, theme, viewport, target, index = 0, click } of SHOTS) {
    const recoloured = example === "design-architecture";
    if (!recoloured) await build(example, { theme, components: ["live.json"] });

    const page = await browser.newPage();
    await page.emulateMediaFeatures([{ name: "prefers-reduced-motion", value: "reduce" }]);
    await page.setViewport({ ...viewport, deviceScaleFactor: 2 });
    await page.goto(pathToFileURL(join(dir, `${example}.html`)).href, { waitUntil: "load" });
    if (recoloured) await chooseTheme(page, theme);
    if (click) {
      await page.evaluate((selector) => document.querySelector(selector).click(), click);
      await new Promise((done) => setTimeout(done, 500)); // the dialog settles
    }
    if (target) {
      await page.evaluate((selector, position) => {
        const element = document.querySelectorAll(selector)[position];
        if (!element) throw new Error(`No ${selector} at ${position}`);
        document.body.style.visibility = "hidden";
        document.body.style.paddingBlock = "100vh"; // room to centre it on a short page
        element.style.visibility = "visible";
        element.scrollIntoView({ block: "center", behavior: "instant" });
      }, target, index);
    }
    await page.screenshot({ path: join(OUTPUT, `${name}.png`) });
    await page.close();
    console.log(`${name}: ${(await readFile(join(OUTPUT, `${name}.png`))).length} bytes`);
  }
} finally {
  await browser.close();
  await rm(dir, { recursive: true, force: true });
}
