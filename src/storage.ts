import { DEFAULT_SETTINGS, type Settings, type Span } from "./spans";

// On-disk format. Kept small and readable so it can later move into Yjs.
export interface SavedDoc {
  version: 1;
  text: string;
  /** [length, lastTouchedMs, stone] per span, in document order. */
  spans: [number, number, boolean][];
  settings: Settings;
}

const FILE = "heatnote.json";
const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function load(): Promise<SavedDoc | null> {
  try {
    let raw: string | null;
    if (isTauri) {
      const fs = await import("@tauri-apps/plugin-fs");
      if (!(await fs.exists(FILE, { baseDir: fs.BaseDirectory.AppData }))) return null;
      raw = await fs.readTextFile(FILE, { baseDir: fs.BaseDirectory.AppData });
    } else {
      raw = localStorage.getItem(FILE);
    }
    if (!raw) return null;
    const doc = JSON.parse(raw) as SavedDoc;
    doc.settings = { ...DEFAULT_SETTINGS, ...doc.settings };
    return doc;
  } catch (e) {
    console.error("load failed", e);
    return null;
  }
}

export async function save(text: string, spans: Span[], settings: Settings): Promise<void> {
  const doc: SavedDoc = {
    version: 1,
    text,
    spans: spans.map((s) => [s.len, s.t, s.stone]),
    settings,
  };
  const raw = JSON.stringify(doc);
  if (isTauri) {
    const fs = await import("@tauri-apps/plugin-fs");
    await fs.mkdir("", { baseDir: fs.BaseDirectory.AppData, recursive: true });
    // Write to a temp file then rename, so a crash never leaves a half-written note.
    await fs.writeTextFile(FILE + ".tmp", raw, { baseDir: fs.BaseDirectory.AppData });
    await fs.rename(FILE + ".tmp", FILE, {
      oldPathBaseDir: fs.BaseDirectory.AppData,
      newPathBaseDir: fs.BaseDirectory.AppData,
    });
  } else {
    localStorage.setItem(FILE, raw);
  }
}
