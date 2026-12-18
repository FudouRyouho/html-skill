// The generation engines the engine-gated tests use. Same resolution as the generator: an explicit WLG_* override wins, otherwise the generator's own
// install (its node_modules) and the system browser. The tests still verify the pinned versions before they run and skip with a reason when absent.
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { findSystemBrowser } from "../../browser.mjs";

const OWN_DIR = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
export const HIGHLIGHT_DIR = process.env.WLG_HIGHLIGHT_JS_DIR || OWN_DIR;
export const MERMAID_DIR = process.env.WLG_MERMAID_DIR || OWN_DIR;
export const MERMAID_BROWSER = process.env.WLG_MERMAID_BROWSER || (await findSystemBrowser()).browser;
