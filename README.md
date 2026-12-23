# html-skill

A native-HTML toolkit for building and generating pages — designed to be driven by any coding agent, not a specific one.

## Why this exists

Two ideas sit behind this project. Neither makes it a dependency of, or a plugin for, the tools that inspired it — it is an independent codebase.

- **[html-effectiveness](https://github.com/ThariqS/html-effectiveness)**: plain, semantic, accessible HTML is what an LLM produces and reasons about most reliably — more reliably than a virtual DOM, a component compiler, or a framework's build tooling. `packages/ui` takes that seriously: no VDOM, no general state engine, no second headless implementation (see [`docs/ui-framework.md`](docs/ui-framework.md)).
- **Gentle-AI**'s Organic Driven Development: features are tracked as specs/tasks/log entries under `odd/tasks/` (see below), the same convention Gentle-AI's own orchestration uses. The `design/` → `packages/ui` relationship (sketch a pattern, prove it, then graduate it into the real component) also echoes the spirit of Pi's `/gentle:design` command, but `design/` here is this project's own, simpler prototyping bed — there is no shared canvas, artboard format, or `implement` pipeline with that tool.

The project started as Pi-specific work and was carried into Claude Code mid-stream (a quota decision, not a design one). The result is meant to stay agent-agnostic: clear docs, explicit contracts, and tests any agent can run and read, in `AGENTS.md` and `docs/`, rather than assumptions baked into one tool's workflow.

## What's here

| Path | What it is |
| --- | --- |
| `packages/ui` | The native-HTML component library. Usable standalone, with no Generator and no `design/`. Owns markup, accessible behavior, styling and themes. See [`docs/ui-framework.md`](docs/ui-framework.md) and [`docs/ui-component-api.md`](docs/ui-component-api.md). |
| `packages/generator` | Takes a page manifest and component JSON, validates and resolves the composition, and assembles one offline HTML file (no network calls when the reader opens it). Consumes `packages/ui`'s public API. See [`docs/architecture.md`](docs/architecture.md) and [`docs/generation.md`](docs/generation.md). |
| `design/` | This project's own prototyping bed for HTML boards and experiments. Not shipped, not authoritative; gitignored. Components proven here may later move into `packages/ui`. |
| `docs/` | Architecture, decisions, component API, composition rules, testing conventions. Gitignored, but canonical for how the project is meant to work. |
| `odd/tasks/` | Feature tracking under Organic Driven Development: specs (`S#`), tasks (`T#`) and a running log (`L#`) per feature. Gitignored. |

## Getting started

```bash
npm install            # root: design/build tooling
npm --prefix packages/ui install
npm --prefix packages/generator install
npm run typecheck
```

See [`docs/generation.md`](docs/generation.md) for the pinned Highlight.js/Mermaid setup needed to generate a document with highlighted code or a diagram.

## Status

Only `packages/`, `package.json`, `package-lock.json`, `AGENTS.md` and `.gitignore` are version-controlled; `design/`, `docs/`, `odd/`, `tools/`, `schemas/`, `pending/` and `examples/` are intentionally local-only. Check `odd/tasks/*.md` for what's done and what's open on any given feature.

## License

MIT, see [LICENSE](LICENSE).