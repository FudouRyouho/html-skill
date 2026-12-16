// Note fixtures as typed values; note.fixtures.json is generated from this file (npm run build:contracts).
import type { Note } from "./note.contract.mts";

export const fixtures = [
  { name: "note", data: { type: "note", kind: "note", label: "Note", body: "Context that belongs to the sentence above." } },
  { name: "tip", data: { type: "note", kind: "tip", label: "Tip", body: "An optional shortcut that saves a step." } },
  { name: "important", data: { type: "note", kind: "important", label: "Important", body: "Something the reader needs in order to succeed." } },
  { name: "warning", data: { type: "note", kind: "warning", label: "Warning", body: "A step that can lose work if done in the wrong order." } },
  { name: "caution", data: { type: "note", kind: "caution", label: "Caution", body: "An action that cannot be undone." } },
] satisfies { name: string; data: Note }[];
