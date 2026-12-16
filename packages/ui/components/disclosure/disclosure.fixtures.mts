// Disclosure fixtures as typed values; disclosure.fixtures.json is generated from this file.
import type { Disclosure } from "./disclosure.contract.mts";

export const fixtures = [
  { name: "cursor-expiry", data: { type: "disclosure", summary: "Why does the cursor expire?", children: { body: [{ type: "paragraph", text: "A cursor encodes the query that produced it, so it is only valid for that query." }] } } },
] satisfies { name: string; data: Disclosure }[];
