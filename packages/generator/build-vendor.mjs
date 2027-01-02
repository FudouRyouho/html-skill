// Builds packages/generator/vendor/: the engines the generator runs, committed so that it works with no install step. It is plain JavaScript, the same on every system.
// Run from the repository root, after `npm --prefix packages/generator install`: node packages/generator/build-vendor.mjs
// `--check` builds into a temporary directory and fails when vendor/ differs.
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const OWN_DIR = fileURLToPath(new URL(".", import.meta.url));
const VENDOR = join(OWN_DIR, "vendor");
const require = createRequire(import.meta.url);

const text = async (path) => (await readFile(path, "utf8")).replaceAll("\r\n", "\n");
const packageJson = async (dir) => JSON.parse(await readFile(join(OWN_DIR, dir, "package.json"), "utf8"));

// The lockfile path of `name` as required from the package at `from`, following Node's lookup.
const locate = (lock, from, name) => {
  for (let dir = from; ; dir = dir.slice(0, Math.max(dir.lastIndexOf("/node_modules/"), 0))) {
    const candidate = `${dir ? `${dir}/` : ""}node_modules/${name}`;
    if (lock[candidate]) return candidate;
    if (!dir) return null;
  }
};

// mermaid.min.js arrives already bundled, so its notices are those of everything Mermaid depends on.
const closure = (lock, start) => {
  const seen = new Set();
  const visit = (dir) => {
    if (!dir || seen.has(dir)) return;
    seen.add(dir);
    for (const name of Object.keys(lock[dir].dependencies ?? {})) visit(locate(lock, dir, name));
  };
  visit(start);
  return seen;
};

const notice = async (dir) => {
  const { name, version, license } = await packageJson(dir);
  const files = (await readdir(join(OWN_DIR, dir))).filter((f) => /^(licen[cs]e|notice)/i.test(f)).sort();
  const bodies = await Promise.all(files.map((f) => text(join(OWN_DIR, dir, f))));
  return `## ${name}@${version} (${typeof license === "string" ? license : "see below"})\n\n${bodies.join("\n").trim()}\n`;
};

const build = async (out) => {
  const esbuild = require("esbuild");
  await mkdir(out, { recursive: true });
  const common = { absWorkingDir: OWN_DIR, bundle: true, platform: "node", target: "node20", metafile: true, legalComments: "inline", logLevel: "error", charset: "utf8" };
  const highlight = await esbuild.build({ ...common, entryPoints: [join(OWN_DIR, "node_modules", "highlight.js", "lib", "index.js")], format: "cjs", outfile: join(out, "highlight.cjs") });
  const puppeteer = await esbuild.build({
    ...common,
    entryPoints: ["puppeteer-core"],
    format: "esm",
    outfile: join(out, "puppeteer-core.mjs"),
    // Optional native speed-ups of `ws`; it works without them.
    external: ["bufferutil", "utf-8-validate"],
    banner: { js: 'import { createRequire as __createRequire } from "node:module";\nconst require = __createRequire(import.meta.url);' },
  });
  await writeFile(join(out, "mermaid.min.js"), await readFile(join(OWN_DIR, "node_modules", "mermaid", "dist", "mermaid.min.js")));

  const lock = JSON.parse(await readFile(join(OWN_DIR, "package-lock.json"), "utf8")).packages;
  const dirs = closure(lock, "node_modules/mermaid");
  for (const input of [...Object.keys(highlight.metafile.inputs), ...Object.keys(puppeteer.metafile.inputs)]) {
    const found = /^((?:.*node_modules\/)(?:@[^/]+\/)?[^/]+)\//.exec(input);
    if (found) dirs.add(found[1]);
  }
  const notices = await Promise.all([...dirs].sort().map(notice));
  await writeFile(join(out, "LICENSES.md"), `# Third-party notices of the files in this directory\n\n${notices.join("\n")}`);

  const versions = {};
  for (const name of ["highlight.js", "mermaid", "puppeteer-core"]) versions[name] = (await packageJson(`node_modules/${name}`)).version;
  await writeFile(join(out, "versions.json"), `${JSON.stringify(versions, null, 2)}\n`);
};

if (process.argv.includes("--check")) {
  const scratch = await mkdtemp(join(tmpdir(), "build-vendor-"));
  try {
    await build(scratch);
    const names = new Set([...(await readdir(scratch)), ...(await readdir(VENDOR))]);
    const stale = [];
    for (const name of [...names].sort()) {
      const [built, committed] = await Promise.all([scratch, VENDOR].map((dir) => readFile(join(dir, name)).catch(() => null)));
      if (!built || !committed || !built.equals(committed)) stale.push(name);
    }
    if (stale.length) {
      console.error(`vendor/ is out of date (${stale.join(", ")}): run node packages/generator/build-vendor.mjs`);
      process.exitCode = 1;
    }
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
} else {
  await rm(VENDOR, { recursive: true, force: true });
  await build(VENDOR);
}
