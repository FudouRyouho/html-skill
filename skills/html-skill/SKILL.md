---
name: html-skill
description: "Trigger: HTML page, HTML report, standalone document, render a doc, diagram page. Generate one offline HTML page from JSON files with the html-skill generator."
license: MIT
metadata:
  author: FudouRyouho
  version: "0.1.0"
---

## Activation Contract

Use to turn structured content (explanations, reports, comparisons, design notes) into one standalone HTML page. Do not use for web apps, hand-written HTML, or editing an existing HTML file.

## Hard Rules

- Never write or patch HTML, CSS or JS. Write JSON; the generator produces the page.
- Text is plain text. HTML and Markdown are not interpreted.
- Keep every referenced file inside the manifest's directory. Refs are relative `.json` paths with `/`, without `.` or `..`.
- Use only the fields in `references/components.md`; unknown fields are rejected.
- A diagram `textAlternative` states the whole flow, every branch, one step per line. Readers see it below the drawing, so write it for them.
- Do not write the page on assumptions: close the idea with the person first (step 1).
- Never hand-edit the output. Fix the JSON and generate again.

## Decision Gates

| Content | Component |
| --- | --- |
| Headings, prose, lists | `section` |
| One caveat or warning | `note` |
| Source to copy | `code` |
| Flow, sequence, classes, states | `diagram` |
| Rows of data | `table` |
| Options against the same criteria | `comparison` |
| 2 to 4 alternative views | `tabs` |
| Ask the reader for one line of text | `modal` + `form` (nothing is stored or sent) |

| Need | Manifest field |
| --- | --- |
| Navigation in a long page | `"index": true` (needs a level 2 or 3 section) |
| Reader switches palette | `"themePicker": true` |
| Fixed palette | `"theme"` |
| Page not in English | `"lang"`: the built-in labels follow it (English and Spanish; any other language shows them in English) |

## Execution Steps

1. Close the idea: follow `references/closing-the-idea.md`. At most two short rounds of questions: reader, key concepts with their limits, look, and where the files go; then an outline with one finished example. Skip what the request already settles; a request about content does not settle the look or the folder.
2. Read `references/components.md`. For a starting layout, copy `assets/example/`.
3. Write `page.json` and one JSON file per referenced component in the folder agreed in step 1.
4. From the html-skill repository root run:
   `node packages/generator/cli.mjs <dir>/page.json <output.html>`
5. Exit 0 prints nothing; exit 2 is a usage error. On exit 1 read `error [kind] file /pointer: message` and fix that field. `[schema]` errors name the file on the first line and list `/pointer: message` lines below: start with the deepest pointer.
6. Code (other than `plaintext`) and diagrams need the dependencies of `packages/generator`; diagrams also need an installed Chrome, Edge or Chromium. If one is missing, report it and ask before running `npm install` there.
7. Look at the page. Exit 0 does not check the layout. Open the output in a browser at desktop width and at about 375 px, and check:
   - Tables: no cut-off column on desktop, no column squeezed to a few words per line. Fix with fewer columns or shorter cells. On a phone a wide table scrolls sideways; only fewer columns avoid it (two usually fit).
   - Diagrams: labels readable at both widths. Fix with fewer nodes across or shorter labels.
   - Text: no leftover wording in another language.
   Fix the JSON, generate again and look again in a new tab: an open one may keep the old page. Without a browser tool, say that the page was not checked visually.

## Output Contract

Return: the output path, the input directory, the command result, what the visual check covered (widths, fixes) or that it was not done, what you assumed without asking, content you could not express with these components, and any friction with this skill (unclear rule, unexpected error).

## References

- `references/closing-the-idea.md`: what to agree on before writing, and what a good example shows.
- `references/components.md`: manifest and component fields, composition rules.
- `assets/example/`: a working page to copy.
- `assets/themes.png`: every theme, drawn.
