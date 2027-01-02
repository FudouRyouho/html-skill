# Architecture

html-skill turns JSON into one standalone HTML page. The author writes content; the generator and the UI library own markup, styles, behaviour and layout.

## Packages

| Path | Owns |
| --- | --- |
| `packages/ui/` | Components (contracts, renderers, styles, client scripts), themes, `core.css`, tree validation and document rules |
| `packages/generator/` | The command: reading input, confinement, validation, engines, assembly and writing |
| `skills/html-skill/` | Authoring instructions and component reference for an agent |
| `examples/` | One page per component and an architecture page, with their sources |

The dependency goes one way: the generator imports the UI library. The UI library does not import the generator. The generator still imports it by relative path, so the two are not independently installable yet.

## From input to output

| Step | What happens | Where |
| --- | --- | --- |
| 1 | The manifest is read and checked against its schema | `pipeline.mjs` |
| 2 | Each reference is path-checked, read and checked against its component schema | `paths.mjs`, `validators/` |
| 3 | References become one tree; placement and document rules are checked | `composition.mjs`, `packages/ui/tree.mts` |
| 4 | The output path is checked against every input | `pipeline.mjs` |
| 5 | Highlight.js and Mermaid load only if the page needs them | `highlight.mjs`, `mermaid.mjs` |
| 6 | The page is built in memory, written to a temporary file and renamed | `render.mjs`, `pipeline.mjs` |

All input is validated before any engine runs. A rejected run leaves the previous output as it was.

## Components

A component lives in `packages/ui/components/<name>/`. Its manifest (`<name>.manifest.mts`) declares renderer, styles, client script, category and slots; `registry.mts` loads them.

| Rule | Detail |
| --- | --- |
| One tree | `document` is the root; `section` and `tab-panel` are containers |
| Flat sections | A section never holds a section; `level` 2 to 4 gives the hierarchy |
| Overlays do not nest | A modal holds one form and nothing else |
| Tabs | Two to four panels; no tabs or modal inside a panel |
| Placement | Each use of a component gets its own ids, even when it reuses a file |

File references exist only in the generator's input. The UI library validates a tree of inline nodes.

## Page shell and styles

The `document` component owns a three-zone layout: page index (or its reserved space), content, and a reserved right zone from 75rem. The content width never depends on the content.

Components read semantic colour roles such as `--paper`, `--ink` and `--accent`. `data-theme` selects the palette and `data-glass` the glass finish. Only the styles and scripts a page uses are embedded.

## Trust boundary

| Area | Rule |
| --- | --- |
| References | Relative `.json` paths inside the manifest's directory, after resolving links |
| Text | Plain text, escaped on output; no HTML or Markdown |
| Shared assets | Rejected if they would load something remote or close their own tag |
| Diagrams | Source checked before rendering; SVG audited before embedding |
| Output | Never overwrites an input, including through links |

`TrustedHtml` in the UI library means the host vouches for a string. It does not sanitize it.

## Change something

| Change | Then run |
| --- | --- |
| A component contract | `npm run build:contracts`, then `npm run build:validators` |
| A generator engine version | `npm run build:vendor` in `packages/generator`, and commit `vendor/` |
| Anything in a package | The [tests](../README.md#tests) |
| Output of a component | Regenerate the affected `examples/*/document.html` |
| An example's JSON | `node packages/generator/example-readmes.mjs`, to rewrite its README |
| The look of an example | `node packages/generator/readme-shots.mjs`, to redraw the screenshots |
| The theme catalog or the page look | `node packages/generator/theme-sheet.mjs`, to redraw the theme sheet |
| The version | Follow [versioning](versioning.md) |

Schemas under `packages/generator/schemas/` and validators under `packages/generator/validators/` are generated; do not edit them.

## Open

- How the right zone behaves with little space, and which component goes there.
- Whether the UI library and the generator become installable packages.
- A stable command-line interface.
