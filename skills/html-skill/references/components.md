# Input files

Every file is one JSON object. "Text" below means a non-empty string, or a non-empty array of runs:
`{ "text": "..." }`, `{ "code": "..." }`, `{ "link": "<anchor>", "text": "..." }`.
Inside an array every item is a run object, never a bare string:

```json
[{ "text": "Run " }, { "code": "npm test" }, { "text": " first." }]
```

## Manifest (`page.json`)

| Field | Required | Value |
| --- | --- | --- |
| `title` | yes | Page title (the only level 1 heading) |
| `components` | yes | Ordered list of ref strings |
| `description` | no | Subtitle |
| `lang` | no | Language tag, default `en`. Built-in labels (page index, copy button, dialogs, theme picker, diagram text) exist in `en` and `es`; any other language shows them in English |
| `theme` | no | A theme id from [Themes](#themes); default `graphite-mono` |
| `index`, `themePicker` | no | Boolean |

## Themes

The `id` is the value of `theme`.

| `id` | Scheme | Feel |
| --- | --- | --- |
| `graphite-mono` (default) | dark | Charcoal and white, no colour: sober, black-and-white print at night |
| `violet-haven` | dark | Deep indigo with soft lavender: calm, late-evening desk |
| `petrol-brass` | dark | Blue-green black with muted gold: old instruments, quiet and warm |
| `dusk-horizon` | dark | Deep sea blue with bright orange: sky just after sunset |
| `court-navy` | dark | Navy with gold and red: sports scoreboard, formal and bold |
| `ember-copper` | dark | Dark brown with copper orange: embers in a fireplace |
| `glacial-cyan` | dark | Night blue with icy cyan: cold, clear, technical |
| `neon-district` | dark | Black violet with electric cyan and magenta: neon signs, loud |
| `gilded-olive` | dark | Dark olive with gold: library with brass lamps |
| `crimson-red` | dark | Almost all blue-black with thin red and rose touches: restrained, late night |
| `peach-orchid-night` | dark | Plum with orchid pink and cream text: soft, velvety night |
| `rose-cream` | light | Cream and blush pink with wine accents: warm stationery |
| `mint-meadow` | light | Pale mint with forest green: fresh, spring garden |
| `cherry-pink` | light | Pale pink with deep cherry details: light and sweet |
| `polar-navy` | light | Ice white with clear blue and navy: crisp office report |
| `peach-orchid` | light | Peach cream with purple: gentle, friendly |

## Components (each in its own file)

Every component file starts with `"type"`, for example `{ "type": "note", "label": "Note", "body": "..." }`.

| `type` | Required fields | Optional |
| --- | --- | --- |
| `section` | `title`, `level` (2-4), `content` | |
| `note` | `label`, `body` (plain string) | `kind`: `note`, `tip`, `important`, `warning`, `caution` |
| `code` | `language` (Highlight.js name or `plaintext`), `source` | |
| `diagram` | `title`, `textAlternative`, `source` (Mermaid) | |
| `table` | `caption`, `columns` (strings), `rows` | `rowHeaders`, `dividers`, `zebra`, `stickyFirstColumn` |
| `comparison` | `caption`, `columns` (strings), `rows` | `recommended` (column index, 1 or more), `dividers`, `zebra`, `stickyFirstColumn` |
| `tabs` | `label`, `panels`: 2-4 of `{ "label", "content": [{ "ref" }] }` | |
| `modal` | `title`, `triggerLabel`, `body`: `{ "ref": "<form file>" }` | |
| `form` | `field`: `{ "label" }` | |

### `section.content` blocks

- `{ "type": "paragraph", "text": <text> }`
- `{ "type": "list", "ordered": true|false, "items": [<text>, ...] }`
- `{ "ref": "<component file>" }`

### Table and comparison cells

`rows` is an array of rows, and each row an array of cells: `[["a", "b"], ["c", "d"]]`.
A cell is text, or `{ "span": 2, "cell": <text> }`. Spans in each row add up to the number of columns. In a comparison, column 0 holds the criteria and is never spanned (nor is column 0 of a table with `rowHeaders`).

## Minimums

- `components`, `section.content`, list `items` and tabs panel `content`: at least 1.
- `table`: at least 1 column and 1 row.
- `comparison`: the criteria column plus at least 1 option column, and 1 row.

## Composition rules

- Refs resolve from the manifest's directory, also inside sections, tabs and modals.
- The first section is level 2. A level increases by at most 1. Sections do not nest and are never a `ref` inside another section: list each one in the manifest `components`, in reading order, and `level` gives the hierarchy (a level 3 section follows its level 2 parent in that list).
- `section` content accepts: note, code, diagram, table, comparison, modal, tabs.
- A tabs panel accepts: note, code, diagram, table, comparison.
- `form` is valid only as a modal body.
- A link anchor is the section title in lower case, without accents, with other characters replaced by `-` (`"Cómo funciona"` -> `como-funciona`). A repeated title gets `-2`, `-3`.

## Diagrams

Allowed: `flowchart`/`graph`, `sequenceDiagram`, `classDiagram`, `stateDiagram`. Not allowed: `%%{` directives, front matter, `style`, `classDef`, `linkStyle`. The palette supplies the colours.
