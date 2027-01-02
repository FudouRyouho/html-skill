# Generate a page

One command turns a folder of JSON files into one offline HTML file. The reader needs nothing but a browser.

## Quick path

Run from the repository root with Node.js 24 or later.

```sh
node packages/generator/cli.mjs examples/section/artifacts/json/page.json section.html
```

Success prints nothing and writes the file. There is nothing to install: the engines for highlighted code and diagrams ship in `packages/generator/vendor/`. Diagrams also need an installed Chrome, Edge or Chromium.

## Write the input

A page is a manifest (`page.json`) plus one JSON file per referenced component.

```json
{ "title": "Release notes", "index": true, "components": ["sections/summary.json"] }
```

Every field and composition rule is in the [component reference](../skills/html-skill/references/components.md). The [examples](../examples/) show one component each.

## What each page needs

| Page content | Needs |
| --- | --- |
| Text, notes, tables, tabs, plain-text code, page index, theme picker | Node.js |
| Code in any language other than `plaintext` | The installed packages (Highlight.js 11.12.0) |
| A diagram | The installed packages (Mermaid CLI 12.2.0, Mermaid 12.4.1) and an installed Chrome, Edge or Chromium |

The generator never downloads a browser and never searches `PATH`. It looks in the usual install locations.

| Variable | Overrides |
| --- | --- |
| `WLG_HIGHLIGHT_JS_DIR` | Directory with `node_modules/highlight.js` at the same version |
| `WLG_MERMAID_DIR` | Directory with `node_modules` for Mermaid at the same versions |
| `WLG_MERMAID_BROWSER` | Absolute path of the browser to use |

Install only from a registry you trust: the engines run as code during generation.

## When it fails

| Exit | Meaning |
| --- | --- |
| 0 | Written |
| 1 | Rejected; the previous output is untouched |
| 2 | Wrong arguments |

A rejection is reported on stderr as `error [kind] file /pointer: message`. `schema` errors name the file first and list one line per violation below.

| Kind | Check |
| --- | --- |
| `parse` | The file is valid UTF-8 JSON |
| `schema` | Fields and types against the component reference; start with the deepest pointer |
| `read` | The file or a shared asset can be read |
| `reference` | The path is relative, ends in `.json` and stays inside the manifest's directory |
| `composition` | The component is allowed where it is; section levels, links and table rows |
| `highlight` | The packages are installed and the language is supported; use `plaintext` to skip highlighting |
| `diagram` | The packages and browser are available and the source follows the rules below |
| `output` | The output folder exists and the output is not one of the inputs |

## Diagrams

- Supported types: `flowchart` (or `graph`), `sequenceDiagram`, `classDiagram` and `stateDiagram`.
- No `%%{ }%%` directives, front matter or authored colours. Colours follow the page palette.
- `textAlternative` states the whole flow, every branch, one step per line. It is shown as an ordered list.
- Wide diagrams shrink on a phone. Prefer few nodes across and short labels.

The generated SVG is embedded in the page only after an audit against a fixed list of elements and attributes.

## Limits

- The command is a provisional interface, not a stable public CLI.
- The stale check for diagrams cannot see a reversed state-diagram transition from the SVG alone; a source change is still detected.
- Screen readers have not been verified.

## Next step

To change how pages are built, read the [architecture](architecture.md).
