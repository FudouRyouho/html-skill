// Generation-time Highlight.js loader. Trusted-install contract: the directory named by WLG_HIGHLIGHT_JS_DIR
// must contain node_modules/highlight.js at exactly PINNED (e.g. installed with
// `npm install highlight.js@11.12.0 --save-exact --ignore-scripts --prefix <dir>`). The install is executed
// (it is code), so only point this at an install you trust. Never loaded for Note-only or plaintext-only pages.
import { createRequire } from "node:module";
import { readFile } from "node:fs/promises";
import { join, resolve } from "node:path";

export const PINNED = "11.12.0";
export const ENV = "WLG_HIGHLIGHT_JS_DIR";

export class ToolError extends Error {}

// Highlight.js's own stylesheet (default.css) is NOT shipped any more: its colours are replaced by the `--syntax-*` tokens through the mapping in packages/ui/components/code/code.css
// (scope `.wlg-code`), and its only non-colour rules (`.hljs-emphasis` italic, `.hljs-strong` bold) live in that mapping too. The pinned install is still checked
// (version, loadable grammar engine), but its stylesheet is not read.

/** @returns {Promise<{version:string, highlight:(language:string, source:string)=>string|null}>} */
export async function loadHighlighter(env = process.env) {
  const dir = env[ENV];
  const hint = `set ${ENV} to a trusted directory containing node_modules/highlight.js@${PINNED}`;
  if (!dir) throw new ToolError(`Highlight.js ${PINNED} is required to highlight this language but ${ENV} is not set; ${hint}, or use language "plaintext"`);
  const pkgDir = join(resolve(dir), "node_modules", "highlight.js");
  let version;
  try {
    version = JSON.parse(await readFile(join(pkgDir, "package.json"), "utf8")).version;
  } catch (e) {
    throw new ToolError(`cannot read Highlight.js in ${ENV}=${dir} (${e.code ?? e.message}); ${hint}`);
  }
  if (version !== PINNED) throw new ToolError(`Highlight.js ${version} found in ${ENV}=${dir}, but exactly ${PINNED} is required; ${hint}`);
  let hljs;
  try {
    hljs = createRequire(join(pkgDir, "package.json"))("./lib/index.js");
  } catch (e) {
    throw new ToolError(`cannot load Highlight.js ${PINNED} from ${ENV}=${dir} (${e.code ?? e.message}); ${hint}`);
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
