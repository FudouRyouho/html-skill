# Architecture of html-skill

![Screenshot of the generated architecture page](../../docs/images/page-dark.png)

The project's own architecture document, built with the generator: `document.html` is the output, and `artifacts/json/` holds its sources (`page.json`, then `sections/`, `tables/`, `diagrams/`, `code/` and `notes/`).

It was written from the code. When the code changes, edit the JSON and generate again; never edit `document.html`.

From the repository root, after `npm --prefix packages/generator install` (diagrams also need Chrome, Edge or Chromium):

```text
node packages/generator/cli.mjs examples/design-architecture/artifacts/json/page.json examples/design-architecture/document.html
```

`examples/test/design-architecture-example.test.mjs` checks that the committed page is up to date and fits a desktop and a phone viewport.
