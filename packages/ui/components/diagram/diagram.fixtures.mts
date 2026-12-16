// diagram.fixtures.json is generated from these typed values by packages/ui/build-contracts.mjs.
import type { Diagram } from "./diagram.contract.mts";

export const fixtures = [
  {
    name: "release-flow",
    data: {
      type: "diagram",
      title: "Release flow. A change is reviewed, then either published or sent back.",
      textAlternative: "A change goes to Review.\nReview goes to Publish when it is approved.\nReview goes back to Change when it needs more work.",
      source: "flowchart LR\n  A[Change] --> B[Review]\n  B -->|approved| C[Publish]\n  B -->|needs work| A",
    },
  },
] satisfies { name: string; data: Diagram }[];
