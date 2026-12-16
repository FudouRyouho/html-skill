// Note component renderer (TypeScript, erasable syntax: the only runtime import is ../../util.mts, no fs; the Note type comes from note.contract.mts as a type-only import). `render(data)` takes validated Note data ({ kind?, label, body }) and returns the
// markup; the style is note.css (the single copy of every Note rule). The icons are original simple 16x16 line icons (no third-party artwork); paint is
// currentColor only, inherited from the muted label, so there is no accent and no per-kind colour.

import { escape } from "../../util.mts";
import type { Note } from "./note.contract.mts";

type NoteKind = NonNullable<Note["kind"]>;

export const NOTE_ICONS: Record<NoteKind, string> = {
  note: '<circle cx="8" cy="8" r="6.25"/><path d="M8 7.25V11M8 5h.01"/>',
  tip: '<path d="M5.5 10.5C4.5 9.7 3.75 8.6 3.75 7.1a4.25 4.25 0 0 1 8.5 0c0 1.5-.75 2.6-1.75 3.4v1.25h-5zM6.25 14h3.5"/>',
  important: '<path d="M2.75 2.75h10.5v7.5H8.5l-3 3v-3H2.75z"/><path d="M8 5.25V7.25M8 8.8h.01"/>',
  warning: '<path d="M8 2.25l6.25 11H1.75z"/><path d="M8 6.5v3M8 11.4h.01"/>',
  caution: '<path d="M5.4 2h5.2L14 5.4v5.2L10.6 14H5.4L2 10.6V5.4z"/><path d="M8 5v3.5M8 10.9h.01"/>',
};

export function render(c: Pick<Note, "kind" | "label" | "body">): string {
  const kind = c.kind ?? "note";
  return `<aside class="note wlg-note" data-kind="${kind}"><p class="note-label wlg-label"><svg class="note-icon" viewBox="0 0 16 16" aria-hidden="true" focusable="false">${NOTE_ICONS[kind]}</svg><span>${escape(c.label)}</span></p><p class="note-body">${escape(c.body)}</p></aside>`;
}
