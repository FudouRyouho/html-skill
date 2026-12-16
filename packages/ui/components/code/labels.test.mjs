// The fixed display map from a Highlight.js language key to the label every code block shows (docs/decisions.md, "Code block contract").
// The map lives in the Code ui module (packages/ui/components/code/code.mts); the code-block board uses the same words and its test reads it. Run: node --test packages/ui/components/code/labels.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import { LANGUAGE_LABELS, languageLabel } from "./code.mts";

test("the fixed map: the decided words for the common languages and their aliases", () => {
  const expected = {
    bash: "Shell", sh: "Shell", shell: "Shell", json: "JSON", ts: "TypeScript", typescript: "TypeScript", js: "JavaScript", javascript: "JavaScript",
    html: "HTML", css: "CSS", md: "Markdown", markdown: "Markdown", diff: "Diff", plaintext: "Plain text", yaml: "YAML", yml: "YAML", xml: "XML",
    python: "Python", py: "Python", http: "HTTP", sql: "SQL",
  };
  for (const [key, label] of Object.entries(expected)) assert.equal(languageLabel(key), label, key);
  assert.deepEqual({ ...LANGUAGE_LABELS }, expected, "the map has exactly these entries (a new word is a reviewed change)");
  assert.ok(Object.isFrozen(LANGUAGE_LABELS));
});

test("an unknown language key falls back to the key with its first letter capitalised; the key as authored is otherwise kept", () => {
  assert.equal(languageLabel("rust"), "Rust");
  assert.equal(languageLabel("go"), "Go");
  assert.equal(languageLabel("c++"), "C++");
  assert.equal(languageLabel("objectivec"), "Objectivec");
  assert.equal(languageLabel("Rust"), "Rust");
});

test("lookup is case-insensitive for the known keys and never reads inherited properties", () => {
  assert.equal(languageLabel("JSON"), "JSON");
  assert.equal(languageLabel("Bash"), "Shell");
  assert.equal(languageLabel("constructor"), "Constructor");
  assert.equal(languageLabel("__proto__"), "__proto__");
  assert.equal(languageLabel("toString"), "ToString");
});
