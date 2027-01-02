// Renders one Mermaid file to SVG with the vendored engines. mermaid.mjs runs it as a child process with the arguments it would give the Mermaid CLI:
// -i <source> -o <svg> -c <mermaid config> -p <browser launch config> [-I <svg id>]
import { readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import puppeteer from "./vendor/puppeteer-core.mjs";

const { values } = parseArgs({ options: { i: { type: "string", short: "i" }, o: { type: "string", short: "o" }, c: { type: "string", short: "c" }, p: { type: "string", short: "p" }, I: { type: "string", short: "I" }, q: { type: "boolean", short: "q" } } });
const json = async (path) => JSON.parse(await readFile(path, "utf8"));
const source = await readFile(values.i, "utf8");

let browser;
try {
  browser = await puppeteer.launch(await json(values.p));
  const page = await browser.newPage();
  await page.setViewport({ width: 800, height: 600, deviceScaleFactor: 1 });
  await page.setContent('<!doctype html><html><body style="background: white"><div id="container"></div></body></html>');
  await page.addScriptTag({ path: fileURLToPath(new URL("vendor/mermaid.min.js", import.meta.url)) });
  const svg = await page.evaluate(async (definition, config, id) => {
    const container = document.getElementById("container");
    window.mermaid.initialize({ startOnLoad: false, ...config });
    const rendered = await window.mermaid.render(id, definition, container);
    container.innerHTML = rendered.svg;
    const element = container.getElementsByTagName("svg")[0];
    element.style.backgroundColor = "white";
    return new XMLSerializer().serializeToString(element);
  }, source, await json(values.c), values.I ?? "my-svg");
  await writeFile(values.o, svg, "utf8");
} catch (error) {
  // Only the message: mermaid.mjs quotes the start of this output to the person who wrote the diagram.
  console.error(error.message);
  process.exitCode = 1;
} finally {
  await browser?.close();
}
