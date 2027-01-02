# html-skill

**Your agent writes the content. You get one polished HTML page that works offline.**

html-skill turns reports, explanations, comparisons and design notes into a single HTML file. The agent writes plain JSON; the generator checks it and owns the markup, styles and behaviour. To read the result you only need a browser.

<picture>
  <source media="(prefers-color-scheme: light)" srcset="docs/images/page-light.png">
  <img src="docs/images/page-dark.png" alt="A generated page with a large title, a page index on the left, and a section with text and a table">
</picture>

## Highlights

- **One file, offline.** Styles, scripts and diagrams are inside the page.
- **Any coding agent.** The [skill](skills/html-skill/SKILL.md) is plain instructions plus one command.
- **Agreed first.** The skill settles the reader, the key ideas and the look with you before writing.
- **Errors you can act on.** Invalid input is rejected with the file and field to fix, and the previous page stays untouched.
- **Native HTML.** No framework in the page.

## Components

| | |
| --- | --- |
| **[Diagram](examples/diagram/)**: flowcharts, sequences, classes and states<br>![State diagram of a document going from draft through review to published](docs/images/diagram.png) | **[Code](examples/code/)**: highlighted, with a copy button<br>![Highlighted JavaScript with a copy button](docs/images/code.png) |
| **[Comparison](examples/comparison/)**: options against the same criteria<br>![Comparison table with the recommended column highlighted](docs/images/comparison.png) | **[Tabs](examples/tabs/)**: alternative views, one at a time<br>![Two tabs, the first one showing a command](docs/images/tabs.png) |
| **[Note](examples/note/)**: one tip, caveat or warning<br>![Note with a coloured edge and a label](docs/images/note.png) | **[Modal](examples/modal/)**: asks the reader for one line of text<br>![Dialog with a text field and two buttons](docs/images/modal.png) |

There are also [sections](examples/section/), [tables](examples/table/) and a [page index](examples/page-index/). Each link holds a generated page and its source JSON.

## Themes

Choose one of 16 palettes for the page, or let the reader switch with the built-in [theme picker](examples/theme-picker/). Pages adapt to phones too.

<p>
  <img src="docs/images/theme-picker.png" width="74%" alt="Theme picker dialog with dark and light palettes and glass finishes">
  <img src="docs/images/phone.png" width="22.5%" alt="The same page on a phone, in one column with a collapsed page index">
</p>

![The 16 themes, 11 dark and 5 light, each drawn on the same small page](skills/html-skill/assets/themes.png)

## Getting started

You need Node.js 24 or later. There is nothing to install: the engines ship in the repository. Diagrams also need an installed Chrome, Edge or Chromium. Run from the repository root:

```sh
node packages/generator/cli.mjs examples/section/artifacts/json/page.json section.html
```

No output means it worked: open `section.html` in a browser.

**With an agent:** point it to [`skills/html-skill/SKILL.md`](skills/html-skill/SKILL.md) and ask for a page.

**By hand:** a page is a manifest plus one JSON file per component.

`page.json`

```json
{ "title": "Release notes", "theme": "dusk-horizon", "components": ["summary.json"] }
```

`summary.json`

```json
{
  "type": "section",
  "level": 2,
  "title": "Summary",
  "content": [{ "type": "paragraph", "text": "Pages now load twice as fast." }]
}
```

Next: [usage](docs/usage.md) covers diagrams, highlighted code and errors, and the [component reference](skills/html-skill/references/components.md) lists every field.

## What's here

| Path | What it is |
| --- | --- |
| `packages/ui` | The native-HTML component library: markup, accessible behaviour, styles and themes |
| `packages/generator` | Turns a page manifest and component JSON into one offline HTML file |
| `skills/html-skill` | Instructions for an agent to author pages, with the component reference |
| `examples` | One generated page per component, with its source JSON |
| `docs` | [Usage](docs/usage.md), [architecture](docs/architecture.md) and [versioning](docs/versioning.md) |
| `CHANGELOG.md` | [What changed](CHANGELOG.md) in each version, with its known limits |

## Why this exists

Two ideas sit behind this project. It is an independent codebase, not a plugin for the tools that inspired it.

- **[html-effectiveness](https://github.com/ThariqS/html-effectiveness)**: plain, semantic, accessible HTML is what an LLM produces and reasons about most reliably. `packages/ui` takes that seriously: no VDOM, no general state engine, no second headless implementation.
- **Gentle-AI**'s Organic Driven Development: features are tracked as specs, tasks and a log.

It started as Pi-specific work and moved to Claude Code midway. It is meant to stay agent-agnostic: clear docs, explicit contracts, and tests any agent can run and read.

## Tests

```sh
npm --prefix packages/ui install
npm --prefix packages/generator test
node --test "packages/ui/**/*.test.mjs"
node --test examples/test/*.test.mjs
npm run typecheck
```

Browser tests need Edge or Chrome (`CHROME_PATH` to choose one) and are reported as skipped without it. The stale checks in `examples/test` also need `WLG_HIGHLIGHT_JS_DIR`, `WLG_MERMAID_DIR` and `WLG_MERMAID_BROWSER`; point the first two at `packages/generator`. The full generator suite takes more than ten minutes.

After a visual change, redraw the images of this page and of the example READMEs with `node packages/generator/readme-shots.mjs` and `node packages/generator/theme-sheet.mjs`. After changing an example's JSON, also run `node packages/generator/example-readmes.mjs`.

## License

MIT, see [LICENSE](LICENSE).
