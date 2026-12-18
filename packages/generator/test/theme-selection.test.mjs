// Public CLI theme-resolution contracts. Run: node --test packages/generator/test/theme-selection.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { resolveTheme, THEME_IDS, paletteOptions } from "../../ui/themes/resolve.mjs";
import { loadDesignAssets } from "../design-assets.mjs";
import { defaultPalette } from "../svg-inline.mjs";
import { MERMAID_DIR, MERMAID_BROWSER } from "./support/engines.mjs";

const repo = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..", "..");
const cli = join(repo, "packages", "generator", "cli.mjs");

function fixture(t) {
  const root = mkdtempSync(join(tmpdir(), "theme-selection-test-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const json = join(root, "artifacts", "json");
  mkdirSync(join(json, "notes"), { recursive: true });
  writeFileSync(join(json, "notes", "tip.json"), JSON.stringify({ type: "note", kind: "tip", label: "Tip", body: "Theme selection fixture" }));
  return { json, root };
}

function generate(f, options, name) {
  const manifest = join(f.json, `${name}.json`);
  const out = join(f.root, `${name}.html`);
  writeFileSync(manifest, JSON.stringify({ title: "Theme fixture", components: ["notes/tip.json"], ...options }));
  const env = { ...process.env };
  for (const key of ["WLG_HIGHLIGHT_JS_DIR", "WLG_MERMAID_DIR", "WLG_MERMAID_BROWSER"]) delete env[key];
  const result = spawnSync(process.execPath, [cli, manifest, out], { encoding: "utf8", env });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
  return readFileSync(out, "utf8");
}

function checkOutput(html, palette) {
  assert.match(html, /Theme selection fixture/);
  assert.match(html, /--space-1\s*:\s*4px\s*;/);
  assert.match(html, /--radius-outer\s*:\s*24px\s*;/);
  assert.match(html, /--optic-blur\s*:/);
  assert.doesNotMatch(html, /data-theme-picker|theme-dialog|tp-bar/);
  // Ignore explanatory comments: check emitted declarations, not historical selector spelling.
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
  const names = [...css.matchAll(/--palette-name\s*:\s*["']([^"']+)["']\s*;/g)].map((m) => m[1]);
  assert.deepEqual(names, [palette.name], "only the active palette is emitted");
  assert.doesNotMatch(css, /\[data-glass=["']frosted-diffusion["']\]/, "unused glass variants are not emitted without Picker");
  for (const [role, value] of Object.entries(palette.roles)) {
    const declarations = [...css.matchAll(new RegExp(`--${role}\\s*:\\s*([^;]+);`, "g"))].map((m) => m[1].trim().toLowerCase());
    assert.deepEqual(declarations, [value], `only the active ${role} value is emitted`);
  }
}

// Values are sampled from the canonical Graphite Mono and Violet Haven roles in packages/ui/core.css.
const graphite = { name: "Graphite Mono", roles: { paper: "#121212", ink: "#f2f2f2", accent: "#e8e8e8", code: "#0b0b0b" } };
const violet = { name: "Violet Haven", roles: { paper: "#171825", ink: "#f5f0ff", accent: "#cfb5ff", code: "#10121e" } };

test("absent theme emits only Graphite Mono without Picker", (t) => {
  const f = fixture(t);
  const html = generate(f, {}, "absent");
  assert.equal(generate(f, { themePicker: false }, "picker-off"), html, "explicit false preserves flagless output");
  checkOutput(html, graphite);
});

test("selected Violet Haven replaces the default without Picker", (t) => {
  const f = fixture(t);
  checkOutput(generate(f, { theme: "violet-haven" }, "selected"), violet);
});

function checkPickerOutput(html, palette) {
  assert.match(html, /Theme selection fixture/);
  assert.match(html, /data-theme-picker/);
  assert.match(html, /<dialog\b[^>]*id=["']theme-dialog["']/);
  for (const id of THEME_IDS) {
    assert.match(html, new RegExp(`<input\\b[^>]*name=["']theme["'][^>]*value=["']${id}["']`), `picker offers ${id}`);
  }
  const css = [...html.matchAll(/<style\b[^>]*>([\s\S]*?)<\/style>/gi)]
    .map((m) => m[1].replace(/\/\*[\s\S]*?\*\//g, "")).join("\n");
  // Do not consume the preceding closing brace: consecutive root rules must both match.
  const rootRules = [...css.matchAll(/(?:^|(?<=}))\s*:root\s*\{([^}]*)\}/g)].map((m) => m[1]);
  const active = rootRules.find((rule) => new RegExp(`--palette-name\\s*:\\s*["']${palette.name}["']`).test(rule));
  assert.ok(active, `root palette is ${palette.name}`);
  for (const [role, value] of Object.entries(palette.roles)) {
    assert.match(active, new RegExp(`--${role}\\s*:\\s*${value}\\s*;`, "i"));
  }
  assert.match(css, /\[data-glass=["']frosted-diffusion["']\]/, "Picker includes the alternative glass finish");
  const names = (text) => [...text.matchAll(/--palette-name\s*:\s*["']([^"']+)["']\s*;/g)].map((m) => m[1]);
  const emitted = new Set(names(css));
  const canonical = paletteOptions();
  assert.equal(canonical.length, THEME_IDS.length);
  for (const { name } of canonical) assert.ok(emitted.has(name), `variant ${name} has CSS`);
  assert.doesNotMatch(html, /<link\b|<img\b|<iframe\b|<script\b[^>]*\bsrc\s*=/i);
  assert.doesNotMatch(css, /@import|url\s*\(|https?:\/\//i);
}

test("absent theme with Picker emits base and palette variants offline", (t) => {
  const f = fixture(t);
  checkPickerOutput(generate(f, { themePicker: true }, "picker-base"), graphite);
});

test("selected theme with Picker replaces base and initially identifies Violet Haven", (t) => {
  const f = fixture(t);
  const html = generate(f, { theme: "violet-haven", themePicker: true }, "picker-selected");
  checkPickerOutput(html, violet);
  assert.match(html, /data-tp-applied[^>]*>\s*Violet Haven\b/i, "initial Picker status reflects the selected theme");
});

test("invalid theme is rejected without changing output", (t) => {
  const f = fixture(t);
  for (const [i, theme] of ["../core.css", "unknown", "", 42, null].entries()) {
    const manifest = join(f.json, `invalid-${i}.json`);
    const out = join(f.root, `invalid-${i}.html`);
    writeFileSync(manifest, JSON.stringify({ title: "Theme fixture", components: ["notes/tip.json"], theme }));
    writeFileSync(out, "unchanged");
    const result = spawnSync(process.execPath, [cli, manifest, out], { encoding: "utf8" });
    assert.equal(result.status, 1);
    assert.equal(result.stdout, "");
    assert.match(result.stderr, /error \[schema\].*\/theme/s);
    assert.equal(readFileSync(out, "utf8"), "unchanged");
  }
});

test("selected theme reaches real diagram SVG fallbacks in a standalone page", (t) => {
  const engine = MERMAID_DIR;
  const browser = MERMAID_BROWSER;
  try {
    const version = (name) => JSON.parse(readFileSync(join(engine, "node_modules", name, "package.json"), "utf8")).version;
    if (version("@mermaid-js/mermaid-cli") !== "12.2.0" || version("mermaid") !== "12.4.1" || !existsSync(browser)) throw new Error("engine unavailable");
  } catch {
    t.skip("WLG_MERMAID_DIR/WLG_MERMAID_BROWSER do not point to the pinned Mermaid engine and a browser");
    return;
  }
  const f = fixture(t);
  writeFileSync(join(f.json, "diagram.json"), JSON.stringify({
    type: "diagram", title: "Flow", textAlternative: "Start then finish.",
    source: "flowchart TD\n  A[Start] --> B[Finish]\n",
  }));
  const manifest = join(f.json, "diagram-page.json");
  const out = join(f.root, "diagram.html");
  writeFileSync(manifest, JSON.stringify({ title: "Diagram theme", components: ["diagram.json"], theme: "violet-haven" }));
  const result = spawnSync(process.execPath, [cli, manifest, out], { encoding: "utf8", env: process.env });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stdout, "");
  assert.equal(result.stderr, "");
  const html = readFileSync(out, "utf8");
  const svg = html.match(/<svg id="wlg-diagram-1"[^]*?<\/svg>/)?.[0];
  assert.ok(svg, "diagram is embedded as inline SVG");
  const expected = { paper: "#171825", surface: "#222436", ink: "#f5f0ff", "edge-strong": "#847f94", tint: "#343049", code: "#10121e" };
  const fallbacks = [...svg.matchAll(/var\(--([a-z-]+),\s*(#[0-9a-f]{6})\)/gi)];
  assert.ok(fallbacks.some((m) => m[1] === "ink"));
  assert.ok(fallbacks.some((m) => m[1] === "surface"));
  for (const [, role, value] of fallbacks) assert.equal(value.toLowerCase(), expected[role], `selected fallback for ${role}`);
  assert.doesNotMatch(html, /<script\b|<link\b|<img\b|\s(?:src|href)=["'](?:https?:|\/\/)/i, "no external assets or runtime script");
});

test("every allowed theme resolves and selected diagram fallback roles follow it", () => {
  const css = loadDesignAssets().find((a) => a.name === "core.css").css;
  for (const id of THEME_IDS) assert.match(resolveTheme(css, id), /--palette-name\s*:/);
  const fallback = defaultPalette(resolveTheme(css, "violet-haven"));
  assert.equal(fallback.paper, violet.roles.paper);
  assert.equal(fallback.ink, violet.roles.ink);
  assert.equal(fallback.code, violet.roles.code);
});
