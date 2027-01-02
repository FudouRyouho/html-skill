# Changelog

What changed in each version. The rules are in [versioning](docs/versioning.md).

## v0.2.0: no install step

Highlighted code and diagrams work from a fresh copy of the repository. The accepted JSON is the same as in v0.1.1.

- **Engines:** highlight.js, Mermaid and puppeteer-core ship in `packages/generator/vendor/`, with their licenses. `npm install` is no longer needed to generate a page.
- **Skill:** it no longer asks to install dependencies.
- **Errors:** a diagram that cannot be drawn is reported with the reason only, without internal traces.
- **Examples:** each example folder has a README with a screenshot and its file structure.

Known limits:

- Not verified on Linux or macOS.
- Diagrams still need an installed Chrome, Edge or Chromium.
- The download is about 10 MB larger, and an engine update needs a new release.
- An error from the built-in diagram renderer still says `Mermaid CLI failed`.

## v0.1.1: agreeing on the look

The skill no longer takes the look or the output folder for granted. The accepted JSON is the same as in v0.1.0.

- **Look:** a request about content leaves theme, index and kind of page open. The skill recommends a theme and says how it feels.
- **Theme sheet:** one image with the 16 themes, shown when the agent can display images; otherwise the skill recommends the theme picker.
- **Files:** the skill proposes the output folder before creating it.
- **Options:** it names only what would help the page at hand.

Known limits:

- A test keeps the themes table in step with the catalog, but none detects an outdated theme sheet; redraw it with `node packages/generator/theme-sheet.mjs`.

## v0.1.0: first version

An agent can turn content into one offline HTML page, agreed with the person first.

- **Skill:** closes the idea with the person in at most two rounds of questions, writes the JSON, generates the page and checks it visually at desktop and phone width.
- **Generator:** one command turns a manifest and its JSON files into a single HTML file. Invalid input is rejected with the file and field to fix, and the previous output stays untouched.
- **Components:** sections, notes, code, diagrams, tables, comparisons, tabs, and a modal with a form. A page can also have an index and a theme picker.
- **Themes:** 16 palettes.
- **Languages:** built-in labels in English and Spanish; any other language shows them in English.

Known limits:

- The command is provisional, not a stable public interface.
- Everything runs from a clone of the repository; the packages are not published.
- On a phone, a table with many columns scrolls sideways.
- Screen readers have not been verified.
