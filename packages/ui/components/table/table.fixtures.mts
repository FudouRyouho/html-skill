// Typed source for table.fixtures.json.
import type { Table } from "./table.contract.mts";

export const fixtures = [
  {
    name: "plain",
    data: {
      type: "table",
      caption: "Delivery formats",
      columns: ["Format", "Offline", "Typical use"],
      rows: [
        ["Standalone page", "Yes", "Sharing a document by file"],
        ["Printed copy", "Yes", "Reviews on paper"],
        ["Hosted page", "No", "Documents that change often"]
      ]
    }
  },
  {
    name: "row-headers",
    data: {
      type: "table",
      caption: "Support by browser family",
      rowHeaders: true,
      columns: ["Family", "Keyboard scrolling", "Print"],
      rows: [
        ["Chromium", "Yes", "Yes"],
        ["Gecko", "Yes", "Yes"],
        ["WebKit", "Yes", "Partial"]
      ]
    }
  },
  {
    name: "code-runs",
    data: {
      type: "table",
      caption: "Attributes of the page root",
      columns: ["Attribute", "Effect"],
      rows: [
        [[{ code: "data-theme" }], "Selects the palette"],
        [[{ code: "data-glass" }, { text: " (optional)" }], [{ text: "Selects the finish, for example " }, { code: "tinted" }]]
      ]
    }
  }
] satisfies { name: string; data: Table }[];
