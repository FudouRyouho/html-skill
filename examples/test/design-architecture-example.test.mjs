// Tests for the permanent example examples/design-architecture (the project's own HTML documentation of the architecture).
// Run: node --test examples/test/design-architecture-example.test.mjs
// - Stale check: the committed document.html must match a fresh generation from its manifest BY HASH AND STRUCTURE, not by rendered bytes (diagram contract): everything outside the inline `<svg>` elements is byte-identical; each figure has the same data-wlg-diagram-hash (source + Mermaid
//   configuration + engine versions + closed colour map); the SVG text labels (in order) and the node/edge counts are identical; geometry numbers are NOT compared
//   (Mermaid measures text with the machine's fonts). A SEPARATE test asserts that two generations on this machine are byte-identical.
//   It needs the pinned engines (WLG_HIGHLIGHT_JS_DIR, WLG_MERMAID_DIR, WLG_MERMAID_BROWSER); without them the test is skipped with a reason, never failed.
// - Browser checks (Edge/Chrome via CHROME_PATH or a standard install path; skipped with a reason otherwise): no horizontal overflow at
//   1440x900 and 390x844, and every href="#..." resolves to an id. Scratch lives in the OS temp directory.
import { test, after } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, mkdtempSync, rmSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { launchBrowser } from "../../packages/generator/test/support/browser-harness.mjs";
import { navigateFile } from "../../packages/generator/test/support/navigate-file.mjs";
import { compareGenerated, splitFigures, structureOf } from "./diagram-structure.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const script = join(repo, "packages", "generator", "cli.mjs");
const manifest = join(repo, "examples", "design-architecture", "artifacts", "json", "page.json");
const documentFile = join(repo, "examples", "design-architecture", "document.html");
const scratch = mkdtempSync(join(tmpdir(), "design-architecture-test-"));
after(() => { rmSync(scratch, { recursive: true, force: true }); });

// ---------- Stale check ----------
const engineEnv = (() => {
  const e = { WLG_HIGHLIGHT_JS_DIR: process.env.WLG_HIGHLIGHT_JS_DIR, WLG_MERMAID_DIR: process.env.WLG_MERMAID_DIR, WLG_MERMAID_BROWSER: process.env.WLG_MERMAID_BROWSER };
  try {
    const v = (dir, p) => JSON.parse(readFileSync(join(dir, "node_modules", p, "package.json"), "utf8")).version;
    const good = v(e.WLG_HIGHLIGHT_JS_DIR, "highlight.js") === "11.12.0" && v(e.WLG_MERMAID_DIR, "@mermaid-js/mermaid-cli") === "12.2.0"
      && v(e.WLG_MERMAID_DIR, "mermaid") === "12.4.1" && existsSync(e.WLG_MERMAID_BROWSER);
    return good ? e : null;
  } catch { return null; }
})();

const engineSkip = { skip: engineEnv ? false : "WLG_HIGHLIGHT_JS_DIR / WLG_MERMAID_DIR / WLG_MERMAID_BROWSER do not point to the pinned engines (highlight.js 11.12.0, mermaid-cli 12.2.0, mermaid 12.4.1, an existing browser)" };
const generateTo = (name) => {
  const out = join(scratch, name);
  const r = spawnSync(process.execPath, [script, manifest, out], { encoding: "utf8", env: { ...process.env, ...engineEnv } });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(r.stdout, "");
  return readFileSync(out, "utf8");
};

test("the committed document.html matches a fresh generation by hash and structure (stale check; geometry is not compared)", engineSkip, () => {
  const problems = compareGenerated(generateTo("document.html"), readFileSync(documentFile, "utf8"));
  assert.deepEqual(problems, [], "document.html is stale: regenerate it (see examples/design-architecture/README.md)");
});

test("two generations on this machine are byte-identical (the structure-based stale check does not relax determinism)", engineSkip, () => {
  assert.equal(generateTo("again-1.html"), generateTo("again-2.html"));
});

test("the committed document carries three inline diagrams with a hash each, and the stale comparison really compares: a changed label, count, hash or outside byte is reported, a changed coordinate is not", () => {
  const committed = readFileSync(documentFile, "utf8");
  const { figures, outside } = splitFigures(committed);
  assert.equal(figures.length, 3);
  assert.ok(figures.every((f) => /^[0-9a-f]{64}$/.test(f.hash)), "every figure has data-wlg-diagram-hash");
  assert.ok(!/<img\b|data:image/.test(committed), "no image diagrams");
  assert.ok(structureOf(figures[0].svg).labels.length >= 5, "labels are read from the SVG");
  assert.deepEqual(compareGenerated(committed, committed), []);
  const svg0 = figures[0].svg;
  const mutate = (fn) => committed.replace(svg0, fn(svg0));
  assert.deepEqual(compareGenerated(mutate((s) => s.replace(/viewBox="0 0 [\d.]+ [\d.]+"/, 'viewBox="0 0 1 1"').replace(/ d="M[^"]*"/, ' d="M0,0L1,1"').replace(/<rect x="[-\d.]+"/, '<rect x="123"')), committed), [], "geometry only: not stale");
  assert.match(compareGenerated(mutate((s) => s.replace(/(<tspan[^>]*class="text-inner-tspan"[^>]*>)[^<]+(<\/tspan>)/, "$1Something else$2")), committed).join("\n"), /text labels differ/);
  assert.match(compareGenerated(mutate((s) => s.replace('<g class="node default"', '<g class="edgeLabel"')), committed).join("\n"), /node\/edge counts differ/);
  assert.match(compareGenerated(committed.replace(figures[0].hash, "0".repeat(64)), committed).join("\n"), /hash differs/);
  assert.match(compareGenerated(committed.replace("<h1", "<h1 data-x=\"1\""), committed).join("\n"), /outside its SVGs/);
  assert.match(compareGenerated(committed.replace(/<figure class="wlg-figure"[^]*?<\/figure>/, ""), committed).join("\n"), /diagrams generated/);
  assert.ok(outside.length > 1000);
});

// ---------- Browser ----------
const browserPath = [process.env.CHROME_PATH,
  "C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe", "C:/Program Files/Microsoft/Edge/Application/msedge.exe",
  "C:/Program Files/Google/Chrome/Application/chrome.exe", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/microsoft-edge"]
  .find((p) => p && existsSync(p));
const browserSkip = browserPath ? {} : { skip: "no Edge/Chrome found (set CHROME_PATH)" };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

for (const [w, h] of [[1440, 900], [390, 844]]) {
  test(`browser ${w}x${h}: no horizontal overflow and every in-page href resolves to an id`, browserSkip, async (t) => {
    const b = await launchBrowser({ browserPath });
    t.after(async () => { const r = await b.cleanup(); if (!r.childExited) t.diagnostic("browser child did not exit; profile kept: " + b.profile); });
    await b.send("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: 1, mobile: false });
    await b.send("Page.enable");
    await navigateFile(b, documentFile);
    await sleep(500);
    const m = JSON.parse(await b.evaluate(`JSON.stringify({
      scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth, bodyScrollWidth: document.body.scrollWidth,
      links: [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')),
      missing: [...document.querySelectorAll('a[href^="#"]')].map((a) => a.getAttribute('href')).filter((href) => !document.getElementById(decodeURIComponent(href.slice(1)))),
      sections: document.querySelectorAll('section.doc-section').length,
      diagrams: document.querySelectorAll('figure.wlg-figure svg[role="img"]').length, images: document.images.length })`));
    assert.ok(m.scrollWidth <= m.clientWidth, `document scrolls horizontally at ${w}px: scrollWidth ${m.scrollWidth} > clientWidth ${m.clientWidth}`);
    assert.ok(m.bodyScrollWidth <= m.clientWidth, `body is wider than the viewport at ${w}px: ${m.bodyScrollWidth} > ${m.clientWidth}`);
    assert.ok(m.sections >= 10, "the document has its sections");
    assert.ok(m.diagrams >= 3, "the diagrams are embedded inline");
    assert.equal(m.images, 0, "and not as images");
    assert.ok(m.links.length > m.sections, "the index and the inline links are present");
    assert.deepEqual(m.missing, [], "every href=\"#...\" resolves to an id in the page");
  });
}
