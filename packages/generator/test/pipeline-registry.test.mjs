import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, realpathSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { loadRegistry } from "../../ui/registry.mts";

const script = fileURLToPath(new URL("../cli.mjs", import.meta.url));
const prior = Buffer.from("prior output\r\n\x00");

function document(t, data, extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "pipeline-registry-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const [name, value] of Object.entries({ "page.json": { title: "T", components: ["block.json"] }, "block.json": data, ...extra })) {
    const path = join(root, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, JSON.stringify(value));
  }
  const outDir = join(root, "out");
  mkdirSync(outDir);
  const out = join(outDir, "document.html");
  writeFileSync(out, prior);
  const run = spawnSync(process.execPath, [script, join(root, "page.json"), out], { encoding: "utf8" });
  assert.ifError(run.error);
  assert.equal(run.stdout, "");
  assert.deepEqual(readdirSync(outDir), ["document.html"]);
  return { run, html: readFileSync(out), path: (name) => realpathSync.native(join(root, name)) };
}

function rejected(doc, message) {
  assert.equal(doc.run.status, 1, doc.run.stderr);
  assert.equal(doc.run.stderr, message + "\n");
  assert.deepEqual(doc.html, prior);
}

test("pipeline statically imports only the generator-owned validators", () => {
  const src = readFileSync(new URL("../pipeline.mjs", import.meta.url), "utf8");
  const imports = [...src.matchAll(/^\s*import\s+(?:[^"'();]+?\s+from\s+)?["']\.\/validators\/([^"']+)["']/gm)];
  assert.deepEqual(imports.map((match) => match[1]).sort(), ["modal-ref.mjs", "page.mjs", "section.mjs", "tabs-ref.mjs"]);
});

test("CLI accepts exactly the registry's page block types among UI fixtures with a discriminator", (t) => {
  const registry = loadRegistry();
  const accepted = [];
  for (const { name, pageBlock, fixtures } of registry.components.values()) {
    if (!fixtures) {
      assert.equal(pageBlock, false, `${name} needs a fixture for the CLI probe`);
      continue;
    }
    const [{ data, context }] = JSON.parse(readFileSync(registry.path(name, fixtures.json), "utf8"));
    if (typeof data.type !== "string") {
      assert.equal(pageBlock, false, `${name} fixture needs the page block discriminator`);
      continue;
    }
    // UI Modal fixtures contain a Form inline; the CLI host still accepts a reference.
    // UI Tabs fixtures are trees; the CLI host takes panel references, so each panel entry becomes a reference to a Note.
    const panelRefs = (name === "tabs" ? data.children.panel : []).map((panel, i) => panel.children.content.map((_, j) => `panel-${i}-${j}.json`));
    const hostData = name === "modal"
      ? { type: data.type, title: data.title, triggerLabel: data.triggerLabel, body: { ref: "form.json" } }
      : name === "tabs"
        ? { type: data.type, label: data.label, panels: data.children.panel.map((panel, i) => ({ label: panel.label, content: panelRefs[i].map((ref) => ({ ref })) })) }
        : data;
    const extra = name === "modal" ? { "form.json": data.children.body[0] }
      : name === "tabs" ? Object.fromEntries(panelRefs.flat().map((ref) => [ref, { type: "note", label: "Panel", body: "Panel content" }]))
      : context?.form ? { [data.body.ref]: context.form } : {};
    const doc = document(t, hostData, extra);
    if (pageBlock) {
      assert.equal(doc.run.status, 0, `${name}: ${doc.run.stderr}`);
      assert.equal(doc.run.stderr, "");
      assert.match(doc.html.toString("utf8"), /^<!doctype html>/i);
    }
    if (doc.run.status === 0) accepted.push(data.type);
    else {
      assert.equal(doc.run.status, 1);
      assert.ok(doc.run.stderr.startsWith(`error [schema] ${doc.path("block.json")}: \n`), doc.run.stderr);
      assert.deepEqual(doc.html, prior);
    }
  }
  assert.deepEqual(accepted.sort(), registry.pageBlocks());
});

test("unknown and missing types preserve the exact Note-schema errors", (t) => {
  const unknown = document(t, { type: "banner", label: "L", body: "B" });
  rejected(unknown, `error [schema] ${unknown.path("block.json")}: \n  /type: must be equal to constant`);
  const missing = document(t, { label: "L", body: "B" });
  rejected(missing, `error [schema] ${missing.path("block.json")}: \n  /type: must have required property 'type'`);
});

test("Form remains invalid as a top-level component or section reference", (t) => {
  const form = { type: "form", field: { label: "L" } };
  const top = document(t, form);
  rejected(top, `error [composition] ${top.path("page.json")} /components/0: "block.json" is a "form", which is only valid as the body.ref of a modal, not as a top-level component`);
  const nested = document(t, { type: "section", title: "T", level: 2, content: [{ ref: "form.json" }] }, { "form.json": form });
  rejected(nested, `error [composition] ${nested.path("block.json")} /content/0/ref: "form.json" is a "form", which is only valid as the body.ref of a modal; a section may reference only note, code, diagram, modal, table or comparison`);
});

test("Modal validates its referenced Form against the Form schema", (t) => {
  const doc = document(t, { type: "modal", title: "T", triggerLabel: "Open", body: { ref: "form.json" } }, {
    "form.json": { type: "form", field: {} },
  });
  rejected(doc, `error [schema] ${doc.path("form.json")}: \n  /field/label: must have required property 'label'`);
});
