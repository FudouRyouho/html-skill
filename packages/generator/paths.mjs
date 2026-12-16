// Reference path guards. Pure syntax check first (no filesystem), then canonical confinement.
import { realpath, stat } from "node:fs/promises";
import { isAbsolute, join, relative, sep } from "node:path";

/** Returns a problem description, or null if `ref` is a well-formed relative POSIX path to a .json file. */
export function checkReferenceSyntax(ref) {
  if (typeof ref !== "string" || ref.length === 0) return "reference must be a non-empty string";
  if (/[\u0000-\u001f\u007f]/.test(ref)) return "reference contains control characters";
  if (ref.includes("\\")) return "reference must use '/' separators, not '\'";
  if (ref.includes(":")) return "reference must not contain ':' (URL, drive letter or stream)";
  if (ref.startsWith("/")) return "reference must be relative, not absolute";
  if (ref.endsWith("/")) return "reference must name a file, not a directory";
  for (const seg of ref.split("/")) {
    if (seg === "") return "reference contains an empty path segment";
    if (seg === "." || seg === "..") return `reference contains a '${seg}' segment`;
    if (/[. ]$/.test(seg)) return "reference segments must not end with '.' or space";
  }
  if (!ref.endsWith(".json")) return "reference must end with '.json'";
  return null;
}

/**
 * Resolves `ref` under `rootReal` (already canonical) and verifies the canonical target stays inside it.
 * Returns { ok:true, real } or { ok:false, message, missing? }.
 */
export async function resolveConfined(rootReal, ref) {
  const candidate = join(rootReal, ...ref.split("/"));
  let real;
  try {
    real = await realpath(candidate);
  } catch (e) {
    if (e.code === "ENOENT" || e.code === "ENOTDIR") return { ok: false, message: "referenced file does not exist" };
    return { ok: false, message: `cannot resolve reference (${e.code ?? e.message})` };
  }
  const rel = relative(rootReal, real);
  if (rel === "" || rel === ".." || rel.startsWith(".." + sep) || isAbsolute(rel)) {
    return { ok: false, message: "reference resolves outside the manifest's artifact directory" };
  }
  let st;
  try { st = await stat(real); } catch (e) { return { ok: false, message: `cannot stat reference (${e.code})` }; }
  if (!st.isFile()) return { ok: false, message: "reference is not a regular file" };
  return { ok: true, real };
}
