# Changelog

What changed in each version. The rules are in [versioning](docs/versioning.md).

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
