#!/usr/bin/env node
// Provisional internal interface (not a supported public CLI): positional manifest and output paths.
import { generate, GenError } from "./pipeline.mjs";

const USAGE = "Usage: node packages/generator/cli.mjs <manifest.json> <output.html>";
const HELP = `${USAGE}

Generates one standalone HTML page from a page manifest and the local Note, Code,
Diagram and Modal definitions it references (paths relative to the manifest's directory).
A Modal's body.ref names a local Form (relative to the manifest's directory too; a Form is
not a top-level component). Nested sources are validated and guarded like the rest.
A Tabs file ("type": "tabs", a "label" and 2 to 4 "panels", each with a "label" and a non-empty
"content" list of { "ref" } entries) shows one panel at a time; each ref names a local note, code,
diagram, table or comparison (not a modal, a section or another Tabs). The page stays readable
without JavaScript.
Nothing is written unless every input validates; on success nothing is printed.
Code blocks in any language except "plaintext" are highlighted at generation time with
Highlight.js 11.12.0, a dependency of this package (run "npm install" in packages/generator).
WLG_HIGHLIGHT_JS_DIR optionally points to another directory containing node_modules/highlight.js.
Diagram components are rendered at generation time by Mermaid CLI 12.2.0 with Mermaid 12.4.1,
also dependencies of this package, through a Chrome/Edge/Chromium browser found among the usual
install locations of the system (no PATH lookup, nothing is downloaded). WLG_MERMAID_DIR and
WLG_MERMAID_BROWSER (an absolute path) optionally override the install directory and the browser.
Pages without code blocks or diagrams need none of this. The SVG is audited by a strict inline-SVG
check and embedded inline, so it follows the palette live; only flowchart, sequence, class and
state diagrams are accepted.
Set "theme" in the page manifest to a supported palette ID, such as "violet-haven";
when omitted the palette is graphite-mono. Without the picker only that palette is embedded.
Theme Picker (optional; the documentation form is PROVISIONAL): set the optional boolean
"themePicker": true in the page manifest to embed a page header with a theme dialog (palette and
glass finish, preview, Confirm and Cancel). It needs nothing installed. Absent or false, the output
is unchanged; any other type is rejected as [schema].
Section (optional; PROVISIONAL): a manifest may list "section" components: a flat, titled section (level 2 to 4) whose
content array holds paragraph and list blocks (text is plain, or runs of text, code and links to
section anchors) or { "ref": ... } to a Note, Code, Diagram, Modal or Table. It needs nothing installed. Without sections the output is unchanged.
Page index (optional; PROVISIONAL, its schema is an open question): set the optional boolean "index": true in the page
manifest to embed an index derived from the level 2 and 3 sections (it needs at least one). It needs nothing installed.
Absent or false, the output is unchanged; any other type is rejected as [schema].
Exit codes: 0 ok, 1 rejected (error on stderr), 2 usage.
`;

const args = process.argv.slice(2);
if (args.length === 1 && (args[0] === "--help" || args[0] === "-h")) {
  process.stdout.write(HELP);
} else if (args.length !== 2) {
  process.stderr.write(USAGE + "\n");
  process.exitCode = 2;
} else {
  try {
    await generate(args[0], args[1]);
  } catch (e) {
    process.stderr.write((e instanceof GenError ? e.format() : `error [internal] ${e?.stack ?? e}`) + "\n");
    process.exitCode = 1;
  }
}
