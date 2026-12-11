// Pure helpers for the library of notes. No file access here.

import type { SavedDoc } from "./storage";

export const NOTE_EXT = ".heatnote";

/**
 * When the note was last worked on: the newest timestamp of any block that is
 * not stone. Null when the whole note is stone (or empty), so it shows in the
 * default color, like stone text.
 */
export function noteHeatTime(doc: Pick<SavedDoc, "spans">): number | null {
  let t: number | null = null;
  for (const [len, time, stone] of doc.spans) {
    if (len > 0 && !stone && (t === null || time > t)) t = time;
  }
  return t;
}

/** Newest timestamp of any block, stone or not. Used to sort the library. */
export function noteLastTouched(doc: Pick<SavedDoc, "spans">): number {
  let t = 0;
  for (const [len, time] of doc.spans) if (len > 0 && time > t) t = time;
  return t;
}

/** The note with every block set in stone. Ages are kept. */
export function stoneAll(doc: SavedDoc): SavedDoc {
  return { ...doc, spans: doc.spans.map(([len, t]) => [len, t, true] as [number, number, boolean]) };
}

/** Trimmed name, or an error message for a name that cannot be a file name. */
export function checkName(raw: string, existing: string[], current?: string): { name: string } | { error: string } {
  const name = raw.trim().replace(/\s+/g, " ");
  if (!name) return { error: "A note needs a name." };
  if (/[/\\:]/.test(name)) return { error: "Names can't contain / \\ or :" };
  if (name.startsWith(".")) return { error: "Names can't start with a dot." };
  if (name.length > 120) return { error: "That name is too long." };
  const taken = existing.some((n) => n.toLowerCase() === name.toLowerCase() && n !== current);
  if (taken) return { error: `There is already a note called "${name}".` };
  return { name };
}

/** "Untitled", then "Untitled 2", "Untitled 3", … whichever is free. */
export function uniqueName(base: string, existing: string[]): string {
  const lower = new Set(existing.map((n) => n.toLowerCase()));
  if (!lower.has(base.toLowerCase())) return base;
  for (let i = 2; ; i++) if (!lower.has(`${base} ${i}`.toLowerCase())) return `${base} ${i}`;
}

export interface NoteEntry {
  name: string;
  /** Newest non-stone block time, or null if all stone. */
  heatTime: number | null;
  lastTouched: number;
}

export function entryFor(name: string, doc: Pick<SavedDoc, "spans">): NoteEntry {
  return { name, heatTime: noteHeatTime(doc), lastTouched: noteLastTouched(doc) };
}

/** Most recently touched first; ties by name. */
export function sortEntries(entries: NoteEntry[]): NoteEntry[] {
  return [...entries].sort((a, b) => b.lastTouched - a.lastTouched || a.name.localeCompare(b.name));
}
