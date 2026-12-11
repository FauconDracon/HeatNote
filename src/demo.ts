// Hidden demo mode for recording videos. Off unless the page URL has ?demo.
//
// - A controllable clock: Date.now() returns demo time, which only moves when
//   the recorder sets it, so hours of cooling can be shown in seconds.
// - A throwaway library in memory: real notes are never read or written.
// - Hooks on window.heatnote.demo for a recorder to drive the app.

import type { NoteStore, SavedDoc } from "./storage";

export const isDemo = typeof location !== "undefined" && new URLSearchParams(location.search).has("demo");

let demoTime = Date.UTC(2026, 11, 11, 9, 0);

export function installDemoClock() {
  Date.now = () => demoTime;
}
export function setDemoTime(t: number) {
  demoTime = t;
}
export function getDemoTime() {
  return demoTime;
}

export function memoryStore(): NoteStore {
  const notes = new Map<string, string>();
  return {
    location: "demo (nothing is saved)",
    async list() {
      return [...notes.keys()];
    },
    async read(name) {
      const raw = notes.get(name);
      return raw ? (JSON.parse(raw) as SavedDoc) : null;
    },
    async write(name, doc) {
      notes.set(name, JSON.stringify(doc));
    },
    async rename(from, to) {
      const raw = notes.get(from);
      if (raw == null) return;
      notes.set(to, raw);
      notes.delete(from);
    },
    async trash(name) {
      notes.delete(name);
    },
  };
}
