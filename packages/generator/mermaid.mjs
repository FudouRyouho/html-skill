// Generation-time Mermaid rendering. Loaded lazily, only when a page contains a Diagram.
//
// Trust contract (see docs/architecture.md): the tool is executed as code. mermaid (exactly 12.4.1) and puppeteer-core are exact-pinned and loaded from the
// committed vendor/ build (build-vendor.mjs), drawn by render-diagram.mjs, which matches Mermaid CLI 12.2.0. The Mermaid version is still verified at run time.
//   WLG_MERMAID_DIR      OPTIONAL override: a directory containing node_modules/@mermaid-js/mermaid-cli and node_modules/mermaid at those exact versions
//                        (sandboxed layouts, tests); only point it at installs you trust
//   WLG_MERMAID_BROWSER  OPTIONAL override: absolute path to a Chromium-family executable. Without it the system browser is found among fixed absolute install locations (browser.mjs)
// Nothing is downloaded, nothing is installed, and no PATH lookup happens. The CLI runs as a child process with an
// argument array (no shell), a fixed static configuration, a scratch directory under the OS temp directory,
// a time limit and an output size limit. The scratch directory is always removed.
import { spawn } from "node:child_process";
import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { isAbsolute, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { findSystemBrowser } from "./browser.mjs";
import { THEME_VARIABLES } from "./svg-inline.mjs";

export const PINNED_CLI = "12.2.0";
export const PINNED_MERMAID = "12.4.1";
export const ENV_DIR = "WLG_MERMAID_DIR";
export const ENV_BROWSER = "WLG_MERMAID_BROWSER";
const VENDOR = fileURLToPath(new URL("vendor", import.meta.url));
const OWN_RENDERER = fileURLToPath(new URL("render-diagram.mjs", import.meta.url));
export const TIMEOUT_MS = 60_000;
export const MAX_SVG_BYTES = 2 * 1024 * 1024;
const MAX_STDERR = 4000;

export class DiagramToolError extends Error {}

// Static renderer configuration: never built from document input. `theme: base` with the complete sentinel `themeVariables` (svg-inline.mjs) is what makes the
// output themable; `look: classic` and `layout: dagre` are pinned so a Mermaid default change cannot move the geometry or the colour set.
export const MERMAID_CONFIG = Object.freeze({
  securityLevel: "strict",
  htmlLabels: false,
  flowchart: { htmlLabels: false },
  theme: "base",
  look: "classic",
  layout: "dagre",
  themeVariables: THEME_VARIABLES,
  maxTextSize: 20000,
  fontFamily: "sans-serif",
});
// Browser launch configuration: only the executable is variable (from the trusted environment variable).
const puppeteerConfig = (executablePath) => ({ executablePath, headless: true, args: ["--disable-extensions", "--disable-dev-shm-usage"] });

async function pkgVersion(dir) {
  try {
    return JSON.parse(await readFile(join(dir, "package.json"), "utf8")).version;
  } catch (e) {
    return { error: e.code ?? e.message };
  }
}

async function vendoredMermaid() {
  const hint = "restore vendor/ from the release";
  let version;
  try {
    version = JSON.parse(await readFile(join(VENDOR, "versions.json"), "utf8")).mermaid;
    await stat(join(VENDOR, "mermaid.min.js"));
    await stat(join(VENDOR, "puppeteer-core.mjs"));
  } catch (e) {
    throw new DiagramToolError(`cannot read the engines in the generator's vendor/ directory (${VENDOR}: ${e.code ?? e.message}); ${hint}`);
  }
  if (version !== PINNED_MERMAID) throw new DiagramToolError(`Mermaid ${version} found in ${VENDOR}, but exactly ${PINNED_MERMAID} is required; ${hint}`);
  return version;
}

/** Verifies the installs and finds a browser. @returns {Promise<{cli:string, browser:string, versions:{cli:string, mermaid:string}}>} */
export async function locateTools(env = process.env, { findBrowser = findSystemBrowser } = {}) {
  const override = env[ENV_DIR];
  let browser = env[ENV_BROWSER];
  if (browser) {
    if (!isAbsolute(browser)) throw new DiagramToolError(`${ENV_BROWSER} must be an absolute path (got ${JSON.stringify(browser)}); set it to a Chrome/Edge/Chromium executable or unset it to use the system browser`);
    let st;
    try {
      st = await stat(browser);
    } catch (e) {
      throw new DiagramToolError(`browser in ${ENV_BROWSER}=${browser} is not usable (${e.code ?? e.message}); set it to a Chrome/Edge/Chromium executable or unset it to use the system browser`);
    }
    if (!st.isFile()) throw new DiagramToolError(`${ENV_BROWSER}=${browser} is not a file; set it to a Chrome/Edge/Chromium executable or unset it to use the system browser`);
  } else {
    const found = await findBrowser({ env });
    if (!found.browser) throw new DiagramToolError(`a Chrome/Edge/Chromium browser is required to render a diagram and none was found in the usual install locations (tried: ${found.tried.join(", ")}); install one or set ${ENV_BROWSER} to its absolute path`);
    browser = found.browser;
  }
  // The version entry `cli` names the renderer whose drawing this is: the vendored one draws what Mermaid CLI PINNED_CLI draws, and it is part of each diagram's hash.
  if (!override) return { cli: OWN_RENDERER, browser, versions: { cli: PINNED_CLI, mermaid: await vendoredMermaid() } };
  const where = `${ENV_DIR}=${override}`;
  const hint = `set ${ENV_DIR} to a trusted directory containing node_modules/@mermaid-js/mermaid-cli@${PINNED_CLI} and node_modules/mermaid@${PINNED_MERMAID}, or unset it to use the vendored engines`;
  const modules = join(resolve(override), "node_modules");
  const cliDir = join(modules, "@mermaid-js", "mermaid-cli");
  const cliVersion = await pkgVersion(cliDir);
  if (typeof cliVersion === "object") throw new DiagramToolError(`cannot read Mermaid CLI in ${where} (${cliVersion.error}); ${hint}`);
  if (cliVersion !== PINNED_CLI) throw new DiagramToolError(`Mermaid CLI ${cliVersion} found in ${where}, but exactly ${PINNED_CLI} is required; ${hint}`);
  const mermaidVersion = await pkgVersion(join(modules, "mermaid"));
  if (typeof mermaidVersion === "object") throw new DiagramToolError(`cannot read Mermaid in ${where} (${mermaidVersion.error}); ${hint}`);
  if (mermaidVersion !== PINNED_MERMAID) throw new DiagramToolError(`Mermaid ${mermaidVersion} found in ${where}, but exactly ${PINNED_MERMAID} is required; ${hint}`);
  const nested = await pkgVersion(join(cliDir, "node_modules", "mermaid"));
  if (typeof nested !== "object") throw new DiagramToolError(`a nested Mermaid ${nested} inside the CLI would shadow the pinned Mermaid in ${where}; ${hint}`);
  return { cli: join(cliDir, "src", "cli.js"), browser, versions: { cli: cliVersion, mermaid: mermaidVersion } };
}

const PASS_ENV = ["PATH", "Path", "SystemRoot", "windir", "TEMP", "TMP", "TMPDIR", "HOME", "USERPROFILE", "LOCALAPPDATA", "APPDATA", "LANG"];

// Resolution does not wait for the pipes to close: a surviving grandchild (for example a browser helper) can inherit
// stdout/stderr and keep them open after the CLI is gone, so "close" may never arrive. We resolve on "exit", allowing
// EXIT_GRACE_MS for buffered output to drain, and after the timeout kill we resolve after the same hard deadline.
// Either way the pipe ends are destroyed so nothing keeps the generator's event loop alive.
export const EXIT_GRACE_MS = 2000;

function runCli(cli, args, cwd, env, { timeoutMs = TIMEOUT_MS, graceMs = EXIT_GRACE_MS } = {}) {
  return new Promise((resolveRun) => {
    const childEnv = { PUPPETEER_SKIP_DOWNLOAD: "1" };
    for (const k of PASS_ENV) if (env[k] !== undefined) childEnv[k] = env[k];
    const child = spawn(process.execPath, [cli, ...args], { cwd, env: childEnv, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
    let text = "";
    let timedOut = false;
    let done = false;
    let grace;
    const take = (b) => { if (text.length < MAX_STDERR * 2) text += b.toString("utf8"); };
    child.stdout.on("data", take);
    child.stderr.on("data", take);
    const finish = (code) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      clearTimeout(grace);
      child.stdout.destroy();
      child.stderr.destroy();
      resolveRun({ code, text, timedOut });
    };
    const armGrace = (code) => { clearTimeout(grace); grace = setTimeout(() => finish(code), graceMs); };
    const timer = setTimeout(() => { timedOut = true; child.kill("SIGKILL"); armGrace(null); }, timeoutMs);
    child.on("error", (e) => { text = String(e.message); finish(null); });
    child.on("exit", (code) => armGrace(code));
    child.on("close", (code) => finish(code));
  });
}

/**
 * Renders Mermaid source to SVG text with the pinned CLI. `limits.svgId` (optional) is passed as `-I`: it becomes the root id and the prefix of every id in the output.
 * @returns {Promise<string>} the SVG text (not yet audited)
 */
export async function renderMermaid(tools, source, env = process.env, limits = {}) {
  const scratch = await mkdtemp(join(tmpdir(), "wlg-mermaid-"));
  try {
    const input = join(scratch, "diagram.mmd");
    const output = join(scratch, "diagram.svg");
    const config = join(scratch, "mermaid-config.json");
    const pp = join(scratch, "puppeteer-config.json");
    await writeFile(input, source, "utf8");
    await writeFile(config, JSON.stringify(MERMAID_CONFIG));
    await writeFile(pp, JSON.stringify(puppeteerConfig(tools.browser)));
    const r = await runCli(tools.cli, ["-i", input, "-o", output, "-c", config, "-p", pp, "-q", ...(limits.svgId ? ["-I", limits.svgId] : [])], scratch, env, limits);
    if (r.timedOut) throw new DiagramToolError(`Mermaid CLI did not finish within ${(limits.timeoutMs ?? TIMEOUT_MS) / 1000}s and was stopped`);
    if (r.code !== 0) {
      const msg = r.text.replace(/\s+/g, " ").trim().slice(0, 500);
      throw new DiagramToolError(`Mermaid CLI failed (exit ${r.code}): ${msg || "no message"}`);
    }
    let st;
    try {
      st = await stat(output);
    } catch {
      throw new DiagramToolError("Mermaid CLI reported success but produced no SVG");
    }
    if (st.size > MAX_SVG_BYTES) throw new DiagramToolError(`Mermaid CLI produced an SVG larger than ${MAX_SVG_BYTES} bytes`);
    return await readFile(output, "utf8");
  } finally {
    await rm(scratch, { recursive: true, force: true }).catch(() => {});
  }
}
