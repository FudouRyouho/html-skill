# html-skill

A native-HTML toolkit for building and generating pages — designed to be driven by any coding agent, not a specific one.

## Why this exists

Two ideas sit behind this project. Neither makes it a dependency of, or a plugin for, the tools that inspired it — it is an independent codebase.

- **[html-effectiveness](https://github.com/ThariqS/html-effectiveness)**: plain, semantic, accessible HTML is what an LLM produces and reasons about most reliably — more reliably than a virtual DOM, a component compiler, or a framework's build tooling. `packages/ui` takes that seriously: no VDOM, no general state engine, no second headless implementation.
- **Gentle-AI**'s Organic Driven Development: features are tracked as specs, tasks and a log, the same convention its orchestration uses.

The project started as Pi-specific work and was carried into Claude Code mid-stream (a quota decision, not a design one). The result is meant to stay agent-agnostic: clear docs, explicit contracts and tests any agent can run and read.

## What's here

| Path | What it is |
| --- | --- |
| `packages/ui` | The native-HTML component library: markup, accessible behaviour, styles and themes |
| `packages/generator` | Turns a page manifest and component JSON into one offline HTML file |
| `skills/html-skill` | Instructions for an agent to author pages, with the component reference |
| `examples` | One generated page per component, with its source JSON |
| `docs` | [Usage](docs/usage.md), [architecture](docs/architecture.md) and [versioning](docs/versioning.md) |
| `CHANGELOG.md` | [What changed](CHANGELOG.md) in each version |

## Getting started

```sh
npm --prefix packages/generator install
node packages/generator/cli.mjs examples/section/artifacts/json/page.json section.html
```

See [usage](docs/usage.md) for diagrams, highlighted code and errors.

## Tests

```sh
npm --prefix packages/ui install
npm --prefix packages/generator test
node --test "packages/ui/**/*.test.mjs"
node --test examples/test/*.test.mjs
npm run typecheck
```

Browser tests need Edge or Chrome (`CHROME_PATH` to choose one) and are reported as skipped without it. The stale checks in `examples/test` also need `WLG_HIGHLIGHT_JS_DIR`, `WLG_MERMAID_DIR` and `WLG_MERMAID_BROWSER`; point the first two at `packages/generator`. The full generator suite takes more than ten minutes.

## License

MIT, see [LICENSE](LICENSE).