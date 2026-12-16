// Typed source for comparison.fixtures.json.
import type { Comparison } from "./comparison.contract.mts";

export const fixtures = [
  {
    name: "three-options",
    data: {
      type: "comparison",
      caption: "Ways to page through events",
      recommended: 2,
      columns: ["Criterion", "Offset", "Cursor", "Time window"],
      rows: [
        ["Stability", "Rows shift when data changes.", "Stable per query.", "Stable inside a window."],
        ["Cost for client", "Lowest: a number.", "Keep one opaque token.", "Compute two timestamps."],
        ["Random access", "Any page.", "Forward only.", "Any window."],
        ["Avoid when", "Data changes while reading.", "Users must jump to page N.", "Events are not time-ordered."]
      ]
    }
  },
  {
    name: "two-options",
    data: {
      type: "comparison",
      caption: "Where to keep a draft",
      recommended: 2,
      columns: ["Criterion", "Local file", "Shared folder"],
      rows: [
        ["Works offline", "Yes.", "Only with a synced copy."],
        ["Review by others", "Send a copy by hand.", "Open to everyone with access."],
        ["Risk", "Copies drift apart.", "Edits overwrite each other."]
      ]
    }
  },
  {
    name: "two-options-no-recommendation",
    data: {
      type: "comparison",
      caption: "Where to run a small job",
      columns: ["Criterion", "Scheduled task", "Manual run"],
      rows: [
        ["Starts by itself", "Yes.", "No."],
        ["Needs someone present", "Only to read the result.", "Every time."],
        ["Risk", "A failure goes unnoticed.", "The run is forgotten."]
      ]
    }
  }
] satisfies { name: string; data: Comparison }[];
