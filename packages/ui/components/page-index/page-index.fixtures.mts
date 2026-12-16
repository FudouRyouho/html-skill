// Source for the generated page-index.fixtures.json.
import type { PageIndex } from "./page-index.contract.mts";

export const fixtures = [
  {
    name: "two-levels",
    data: {
      entries: [
        { level: 2, title: "Getting started", anchor: "getting-started" },
        { level: 3, title: "Install the kit", anchor: "install-the-kit" },
        { level: 3, title: "Open the first page", anchor: "open-the-first-page" },
        { level: 2, title: "Reference", anchor: "reference" },
        { level: 2, title: "Questions & answers", anchor: "questions-answers" },
        { level: 3, title: "Is it <offline>?", anchor: "is-it-offline" },
      ],
    },
  },
  {
    name: "single-section",
    data: {
      entries: [{ level: 2, title: "Summary", anchor: "summary" }],
    },
  },
] satisfies { name: string; data: PageIndex }[];
