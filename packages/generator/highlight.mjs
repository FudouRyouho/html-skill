// Generation-time Highlight.js loader. Highlight.js is a direct, exact-pinned dependency of this package (package.json + lockfile, install scripts off), loaded from the
// generator's own node_modules. Its version is still verified at run time. WLG_HIGHLIGHT_JS_DIR is an OPTIONAL override: a directory containing node_modules/highlight.js at exactly
// PINNED, used by sandboxed layouts and by tests. The install is executed (it is code), so only point the override at an install you trust.
// Never loaded for Note-only or plaintext-only pages.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

export const PINNED = "11.12.0";
export const ENV = "WLG_HIGHLIGHT_JS_DIR";
const OWN_DIR = fileURLToPath(new URL(".", import.meta.url));

export class ToolError extends Error {}

// Highlight.js's own stylesheet (default.css) is NOT shipped any more: its colours are replaced by the `--syntax-*` tokens through the mapping in packages/ui/components/code/code.css
// (scope `.wlg-code`), and its only non-colour rules (`.hljs-emphasis` italic, `.hljs-strong` bold) live in that mapping too. The pinned install is still checked
// (version, loadable grammar engine), but its stylesheet is not read.

/** @returns {Promise<{version:string, highlight:(language:string, source:string)=>string|null}>} */
export async function loadHighlighter(env = process.env) {
  const override = env[ENV];
  const dir = override || OWN_DIR;
  const where = override ? `${ENV}=${dir}` : `the generator's own install (${dir})`;
  const hint = override
    ? `set ${ENV} to a trusted directory containing node_modules/highlight.js@${PINNED}, unset it to use the generator's own install, or use language "plaintext"`
    : `run "npm install" in ${dir} (highlight.js@${PINNED} is a dependency of the generator), or use language "plaintext"`;
  const pkgDir = join(resolve(dir), "node_modules", "highlight.js");
  let version;
  try {
    version = JSON.parse(await readFile(join(pkgDir, "package.json"), "utf8")).version;
  } catch (e) {
    throw new ToolError(`cannot read Highlight.js in ${where} (${e.code ?? e.message}); ${hint}`);
  }
  if (version !== PINNED) throw new ToolError(`Highlight.js ${version} found in ${where}, but exactly ${PINNED} is required; ${hint}`);
  let hljs;
  try {
    hljs = createRequire(join(pkgDir, "package.json"))("./lib/index.js");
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
