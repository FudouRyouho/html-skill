// Canonical design assets that the generator embeds into every page.
//
// Trust boundary: the build reads ONLY the files named in CANONICAL_DESIGN_ASSETS, from ONE directory
// (UI_ASSET_DIR). Everything else under design/ (boards, templates, experiments, artboards, preview chrome,
// selectors, comparison pages, tests, generators) is a visual experiment and is never a build input.
// This module is the only place in packages/generator that knows where the design assets live.
//
//   core.css        the one shared sheet of the UI library (UI_ASSET_DIR = packages/ui): palette + glass-finish tokens (Graphite Mono / Tinted Separation are the defaults), then the
//                   `wlg-` base rules (page, label, glass, button, input, form; the former design/components.css, merged into core.css, K3 / L31)
//
// UI component stylesheets (packages/ui/components/<name>/<name>.css, loadComponentCss) are read on demand, only for the components a page uses (Note, Table, Comparison, Code, Diagram, Modal and Page index so far; a component's client script is read the same way, loadComponentScript).
//
// Relocating the packaged assets later (for example into a skill package): copy those files into new
// directories and change DESIGN_ASSET_DIR / UI_ASSET_DIR below, or pass the directory to loadDesignAssets(). Nothing else changes.
// The page-index component (packages/ui/components/page-index/: page-index.css and page-index.js, loadNavigationAssets) is read only when a
// manifest sets `"index": true`, through the component loaders (same offline checks). It used to be a THIRD explicit allowlist of design/ files. Optional Theme Picker assets (OPTIONAL_PICKER_ASSETS, a SECOND explicit allowlist) are read only when a page manifest sets
// `"themePicker": true`; flagless pages never touch them. They get the same offline checks as the canonical assets
// (CSS: @import, url(, http(s), </style, <!--; JS: </script). The UI registry supplies the picker renderer and component
// assets; the UI theme catalog supplies palette metadata. The picker does not embed design/patterns.css.
// A FOURTH explicit allowlist (OPTIONAL_DIALOG_ASSETS: dialog.js, read from the UI library: packages/ui/dialog.js) is read only when the page has a dialog (a modal component or `themePicker`), with the same
// offline check as the other scripts. Decided: ONE shared dialog script for boards and generator. It reverses the earlier
// choice that the generator embeds no behaviour of the design kit; dialog.js is the single implementation of open, close-with-value, focus return, the scroll
// lock, the one-dialog guard and the dismissal hook. The former design/components.js (removed; it only held slugify) was not an input either: the form behaviour it used to hold differed from the generated page's
// contract (no form submission), so the document modal ships its own small form script (packages/ui/components/modal/modal.js) on top of dialog.js.
// A FIFTH explicit allowlist (OPTIONAL_COPY_ASSETS: copy.js, read from the UI library: packages/ui/components/code/code.js) is read only when the page has a code block. Decided: ONE shared copy
// script for boards and generator (the exact JSON payload stays, read from the block's code-source script). It reverses the generator's stance of embedding no design-kit
// behaviour, for copy only. Same offline check as dialog.js; safe script comments are preserved.
import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { loadRegistry } from "../ui/registry.mts";
import { paletteOptions } from "../ui/themes/resolve.mjs";

const registry = loadRegistry();
const componentScriptPath = ({ name, clientScript }) => posix.join("components", name, clientScript);

export const DESIGN_ASSET_DIR = fileURLToPath(new URL("../../design/", import.meta.url));
/** The UI library directory (packages/ui): the home of core.css, the shared sheet (tokens, then the base rules). */
export const UI_ASSET_DIR = fileURLToPath(new URL("../../packages/ui/", import.meta.url));
/** Explicit allowlist, in embed order. Adding a file here is a deliberate, reviewed decision. */
export const CANONICAL_DESIGN_ASSETS = Object.freeze(["core.css"]);

export class DesignAssetError extends Error {
  constructor(file, message) {
    super(message);
    this.file = file;
  }
}

/** Returns the canonical stylesheet text (LF line endings), one block per allowlisted file, in order. */
export function loadDesignAssets(uiDir = UI_ASSET_DIR) {
  return CANONICAL_DESIGN_ASSETS.map((name) => {
    const file = join(uiDir, name);
    let text;
    try {
      text = readFileSync(file, "utf8");
    } catch (e) {
      throw new DesignAssetError(file, `cannot read canonical design asset (${e.code ?? e.message})`);
    }
    text = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
    // The page must stay offline and the <style> block must not be closable from inside an asset.
    const bad = text.match(/<\/style|<!--/i) ?? text.replace(/\/\*[^]*?\*\//g, "").match(/@import|url\s*\(|https?:\/\//i);
    if (bad) throw new DesignAssetError(file, `canonical design asset contains ${JSON.stringify(bad[0])}, which would load or break out of the embedded stylesheet`);
    return { name, css: text };
  });
}

/**
 * The stylesheet of one UI library component, read only when needed. The optional path is relative to its component folder and defaults to <name>.css.
 * Same offline and safety checks as the canonical assets (</style, <!--, @import, url(, http).
 */
export function loadComponentCss(name, uiDir = UI_ASSET_DIR, css = `${name}.css`) {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new DesignAssetError(name, `invalid UI component name ${JSON.stringify(name)}`);
  if (!css || /^(?:[\\/]|[a-z]:)/i.test(css) || css.split(/[\\/]/).includes("..")) {
    throw new DesignAssetError(css, `UI component stylesheet must be a path relative to the component folder: ${JSON.stringify(css)}`);
  }
  const file = join(uiDir, "components", name, css);
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new DesignAssetError(file, `cannot read UI component stylesheet (${e.code ?? e.message})`);
  }
  text = text.replace(/\r\n?/g, "\n").replace(/\n+$/, "");
  const bad = text.match(/<\/style|<!--/i) ?? text.replace(/\/\*[^]*?\*\//g, "").match(/@import|url\s*\(|https?:\/\//i);
  if (bad) throw new DesignAssetError(file, `UI component stylesheet contains ${JSON.stringify(bad[0])}, which would load or break out of the embedded stylesheet`);
  return text;
}

/** Reads the manifest's client script with the offline check, LF line endings, and its embedding policy. */
export function loadComponentScript(name, uiDir = UI_ASSET_DIR, label = "UI component script") {
  if (!/^[a-z][a-z0-9-]*$/.test(name)) throw new DesignAssetError(name, `invalid UI component name ${JSON.stringify(name)}`);
  const component = registry.components.get(name);
  if (!component?.clientScript) {
    throw new DesignAssetError(join(uiDir, "components", name, `${name}.js`), `cannot read ${label} (ENOENT)`);
  }
  const asset = readAsset(uiDir, componentScriptPath(component), label);
  const text = checkedScript(asset, label);
  if (component.clientScriptEmbed === "module") {
    // An ES module is embedded as written; the host then calls its init function with the document. The text must really export it.
    if (!text.includes(`export function ${component.clientInit}(`)) {
      throw new DesignAssetError(asset.file, `${label} does not export the function ${JSON.stringify(component.clientInit)}`);
    }
    return `${text}\n${component.clientInit}(document);`;
  }
  return component.clientScriptEmbed === "strip-leading-comments" ? requireStrippedScript(text, asset.file) : text;
}

/** The Modal client script (the form behaviour of the document modal), emitted only for pages that have a modal, after the shared dialog script. */
export const loadModalScript = (uiDir = UI_ASSET_DIR) => loadComponentScript("modal", uiDir);

/** Second allowlist, in embed order (CSS before JS). Used only when the manifest sets `themePicker: true`. */
// Page-block dependencies (such as Modal) are assembled by the normal page renderer.
const pickerComponents = [
  ...registry.components.get("theme-picker").uses.filter((name) => !registry.components.get(name).pageBlock),
  "theme-picker",
];
export const OPTIONAL_PICKER_ASSETS = Object.freeze([
  ...pickerComponents.map((name) => registry.components.get(name).css.replace(/^\.\//, "")),
  ...pickerComponents.map((name) => registry.components.get(name).clientScript.replace(/^\.\//, "")),
]);

function readAsset(dir, name, label = "optional design asset") {
  const file = join(dir, name);
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch (e) {
    throw new DesignAssetError(file, `cannot read ${label} (${e.code ?? e.message})`);
  }
  return { file, text: text.replace(/\r\n?/g, "\n").replace(/\n+$/, "") };
}

function checkedScript({ file, text }, label = "optional design asset") {
  const bad = text.match(/<\/script/i);
  if (bad) throw new DesignAssetError(file, `${label} contains ${JSON.stringify(bad[0])}, which would break out of the embedded script`);
  return text;
}

/** Reads one optional allowlist (CSS before JS as listed) and applies the offline checks. Used by the picker allowlist. */
function loadOptional(names, dir, fileOf = (name) => name) {
  const css = [];
  const js = [];
  for (const name of names) {
    const { file, text } = readAsset(dir, fileOf(name));
    if (name.endsWith(".css")) {
      const bad = text.match(/<\/style|<!--/i) ?? text.replace(/\/\*[^]*?\*\//g, "").match(/@import|url\s*\(|https?:\/\//i);
      if (bad) throw new DesignAssetError(file, `optional design asset contains ${JSON.stringify(bad[0])}, which would load or break out of the embedded stylesheet`);
      css.push({ name, css: text });
    } else {
      js.push({ name, js: checkedScript({ file, text }) });
    }
  }
  return { css, js };
}

/**
 * Used only when the manifest sets `index: true`: the Page index component (packages/ui/components/page-index/) through the component loaders, so the same offline checks apply (CSS: </style, <!--, @import, url(, http; JS: </script).
 * @returns {{css:string, js:string}} the stylesheet and the client script, LF, no trailing newline. The markup is the ui module's render(), called by render.mjs over the entries of page-index.mjs.
 */
export function loadNavigationAssets(uiDir = UI_ASSET_DIR) {
  const { name, css } = registry.components.get("page-index");
  return { css: loadComponentCss(name, uiDir, css), js: loadComponentScript(name, uiDir) };
}

/** Compatibility lookup for the shared-script allowlists; Code's path comes from its component manifest. */
export const UI_SCRIPT_FILES = Object.freeze({ "dialog.js": "dialog.js", "copy.js": componentScriptPath(registry.components.get("code")) });
const fromScriptTable = (...names) => Object.freeze(names.filter((name) => Object.hasOwn(UI_SCRIPT_FILES, name)));
const uiScriptFile = (name) => UI_SCRIPT_FILES[name];

/**
 * Fourth explicit allowlist, used only when the page has a dialog (a modal component or the Theme Picker): the shared dialog script. It is a file of the UI library
 * (packages/ui/dialog.js, client script shared by several components, so it lives in the ui root); the allowlist keeps its embed name, which is also its page marker.
 */
export const OPTIONAL_DIALOG_ASSETS = fromScriptTable("dialog.js");

/**
 * Removes the leading comment block(s) of a script (its documented contract) and nothing else. Deliberately not a JavaScript tokenizer: only comments that
 * come BEFORE the first token are removed (whitespace, block comments and `//` lines), where no string, template or regex literal can exist yet, so the
 * strip cannot touch code. Comments inside the code stay as they are. Returns null when it cannot be applied safely: no leading comment, an unterminated
 * block comment, or nothing but comments.
 */
export function stripLeadingComments(text) {
  let i = 0;
  let stripped = false;
  for (;;) {
    while (i < text.length && /\s/.test(text[i])) i++;
    if (text.startsWith("/*", i)) {
      const end = text.indexOf("*/", i + 2);
      if (end < 0) return null;
      i = end + 2;
    } else if (text.startsWith("//", i)) {
      const end = text.indexOf("\n", i);
      i = end < 0 ? text.length : end + 1;
    } else break;
    stripped = true;
  }
  const rest = text.slice(i);
  return stripped && rest.length > 0 ? rest : null;
}

/** Fifth explicit allowlist, used only when the page has a code block: the shared copy script. It is the client script of the Code component (packages/ui/components/code/code.js); the allowlist keeps its embed name, which is also its page marker. */
export const OPTIONAL_COPY_ASSETS = fromScriptTable("copy.js");

function requireStrippedScript(text, file) {
  const js = stripLeadingComments(text);
  if (js === null) throw new DesignAssetError(file, "cannot strip the contract comment: expected a leading comment block followed by code");
  return js;
}

/**
 * @returns {{css:{name,css}[], js:{name,js}[]}} normalized scripts with the same safety check as other optional assets (JS: no `</script`, including in comments).
 */
export function loadDialogAssets(dir = UI_ASSET_DIR) {
  return loadOptional(OPTIONAL_DIALOG_ASSETS, dir, uiScriptFile);
}

/** Compatibility loader for the pipeline: the manifest controls the Code script, but its legacy lookup key and diagnostics stay the same. */
export function loadCopyAssets(dir = UI_ASSET_DIR) {
  return { css: [], js: OPTIONAL_COPY_ASSETS.map((name) => ({ name, js: loadComponentScript("code", dir, "optional design asset") })) };
}

/**
 * Loads the Theme Picker assets. @returns {Promise<{css:{name,css}[], js:{name,js}[], markup:(title:string, theme?:string, lang?:string)=>string}>}
 * `markup(title, theme, lang)` is the picker header + dialog for that page title, with its fixed texts in the page language.
 */
export async function loadPickerAssets(uiDir = UI_ASSET_DIR) {
  const manifests = pickerComponents.map((name) => registry.components.get(name));
  const css = manifests.map(({ name, css }) => ({ name: css.replace(/^\.\//, ""), css: loadComponentCss(name, uiDir, css) }));
  const js = manifests.map(({ name, clientScript }) => ({ name: clientScript.replace(/^\.\//, ""), js: loadComponentScript(name, uiDir) }));
  const picker = registry.components.get("theme-picker");
  const pickerModule = join(uiDir, "components", picker.name, picker.renderer);
  let mod;
  try {
    mod = await import(pathToFileURL(pickerModule).href);
  } catch (e) {
    throw new DesignAssetError(pickerModule, `cannot load the Theme Picker markup module (${e.code ?? e.message})`);
  }
  const palettes = paletteOptions();
  return { css, js, markup: (title, theme = "graphite-mono", lang = undefined) => {
    const selected = palettes.find((p) => p.id === theme);
    if (!selected) throw new Error(`Unknown picker theme ${JSON.stringify(theme)}`);
    const cards = (scheme) => palettes.filter((p) => p.scheme === scheme)
      .map((p) => mod.paletteCard({ ...p, selected: p.id === theme })).join("\n");
    return mod.themePicker(title, cards, selected.name, lang);
  } };
}
