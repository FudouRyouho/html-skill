// Shared helpers of the UI library renderers (TypeScript, erasable syntax only; no runtime imports, no fs, nothing from tools/ or design/). Imported by the component renderers as "../../util.mts".
// The generator keeps its own escapeHtml and jsonForScript; these two are the renderers' single copy.

/** Author-written HTML that a renderer inserts as given. Only trustedHtml() constructs it; JSON parsed from a page is a plain string and does not type-check as TrustedHtml. */
export type TrustedHtml = string & { readonly __trustedHtml: unique symbol };

/** The one explicit constructor of TrustedHtml: every call site is an audit point (grep `trustedHtml(`). */
export const trustedHtml = (s: string): TrustedHtml => s as TrustedHtml;

/** HTML text/attribute escape: & < > " ' become &amp; &lt; &gt; &quot; &#39;. Any value is converted with String() first. */
export const escape = (s: unknown): string => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c as "&" | "<" | ">" | '"' | "'"]);

/** JSON for a <script type="application/json"> body. JSON.stringify keeps CR/LF/NUL/lone surrogates as escapes; `<` also guards </script and <!--; U+2028/U+2029 are escaped. */
export const jsonForScript = (value: unknown): string => JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
