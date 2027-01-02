// Generation-time Highlight.js loader. Highlight.js is exact-pinned and loaded from the committed vendor/ build (build-vendor.mjs), so nothing has to be installed.
// Its version is still verified at run time. WLG_HIGHLIGHT_JS_DIR is an OPTIONAL override: a directory containing node_modules/highlight.js at exactly
// PINNED, used by sandboxed layouts and by tests. The install is executed (it is code), so only point the override at an install you trust.
// Never loaded for Note-only or plaintext-only pages.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PINNED = "11.12.0";
export const ENV = "WLG_HIGHLIGHT_JS_DIR";
const VENDOR = fileURLToPath(new URL("vendor", import.meta.url));

export class ToolError extends Error {}

// Highlight.js's own stylesheet (default.css) is NOT shipped any more: its colours are replaced by the `--syntax-*` tokens through the mapping in packages/ui/components/code/code.css
// (scope `.wlg-code`), and its only non-colour rules (`.hljs-emphasis` italic, `.hljs-strong` bold) live in that mapping too. The pinned install is still checked
// (version, loadable grammar engine), but its stylesheet is not read.

/** @returns {Promise<{version:string, highlight:(language:string, source:string)=>string|null}>} */
export async function loadHighlighter(env = process.env) {
  const override = env[ENV];
  const where = override ? `${ENV}=${override}` : `the generator's vendor/ directory (${VENDOR})`;
  const hint = override
    ? `set ${ENV} to a trusted directory containing node_modules/highlight.js@${PINNED}, unset it to use the vendored copy, or use language "plaintext"`
    : `restore vendor/ from the release, or use language "plaintext"`;
  const pkgDir = override && join(resolve(override), "node_modules", "highlight.js");
  let version;
  try {
    version = override
      ? JSON.parse(await readFile(join(pkgDir, "package.json"), "utf8")).version
      : JSON.parse(await readFile(join(VENDOR, "versions.json"), "utf8"))["highlight.js"];
  } catch (e) {
    throw new ToolError(`cannot read Highlight.js in ${where} (${e.code ?? e.message}); ${hint}`);
  }
  if (version !== PINNED) throw new ToolError(`Highlight.js ${version} found in ${where}, but exactly ${PINNED} is required; ${hint}`);
  let hljs;
  try {
    hljs = override ? createRequire(join(pkgDir, "package.json"))("./lib/index.js") : createRequire(import.meta.url)(join(VENDOR, "highlight.cjs"));
  } catch (e) {
    throw new ToolError(`cannot load Highlight.js ${PINNED} from ${where} (${e.code ?? e.message}); ${hint}`);
  }
  return {
    version: PINNED,
    /** Returns highlighted HTML (Highlight.js escapes the source), or null when the language is unsupported. */
    highlight(language, source) {
      if (!hljs.getLanguage(language)) return null;
      return hljs.highlight(source, { language, ignoreIllegals: true }).value;
    },
  };
}
