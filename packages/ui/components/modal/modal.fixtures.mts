// Typed Modal fixtures, including the resolved Form. build-contracts.mjs derives modal.fixtures.json.
import type { Modal } from "./modal.contract.mts";

export const fixtures = [
  {
    name: "display-name",
    data: {
      type: "modal",
      title: "Try a display name",
      triggerLabel: "Open example",
      children: { body: [{ type: "form", field: { label: "Display name" } }] },
    },
  },
] satisfies { name: string; data: Modal }[];
