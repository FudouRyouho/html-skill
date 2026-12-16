// Select fixtures as typed values; select.fixtures.json is generated from this file (npm run build:contracts).
import type { Select } from "./select.contract.mts";

export const fixtures = [
  { name: "page-size", data: { type: "select", name: "limit", options: [{ label: "1" }, { label: "2", selected: true }, { label: "3" }] } },
] satisfies { name: string; data: Select }[];
