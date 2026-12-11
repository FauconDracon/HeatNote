import { DEFAULT_SETTINGS, type Settings, type Span } from "./spans";
import { NOTE_EXT } from "./library";

// On-disk format of one note. Kept small and readable so it can later move into Yjs.
export interface SavedDoc {
  version: 1;
  text: string;
  /** [length, lastTouchedMs, stone] per span, in document order. */
  spans: [number, number, boolean][];
  settings: Settings;
}

export function toSaved(text: string, spans: Span[], settings: Settings): SavedDoc {
  return { version: 1, text, spans: spans.map((s) => [s.len, s.t, s.stone]), settings };
}

export function parseSaved(raw: string): SavedDoc {
  const doc = JSON.parse(raw) as SavedDoc;
  doc.text ??= "";
  doc.spans ??= [];
  doc.settings = { ...DEFAULT_SETTINGS, ...doc.settings };
  return doc;
}

/**
 * The library: one file per note, `<name>.heatnote`, in ~/Documents/heatnote.
 * A plain folder of files, so it can later live in iCloud Drive.
 * Deleting moves a note into the folder's `.trash` subfolder.
 */
export interface NoteStore {
  /** Where the notes live, for display. */
  readonly location: string;
  list(): Promise<string[]>;
  read(name: string): Promise<SavedDoc | null>;
  write(name: string, doc: SavedDoc): Promise<void>;
  rename(from: string, to: string): Promise<void>;
  trash(name: string): Promise<void>;
}

const isTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
const DIR = "heatnote";
const OLD_FILE = "heatnote.json"; // the single note from the first prototype, in app data

function stamp() {
  return new Date().toISOString().replace(/[:.]/g, "-");
}

async function tauriStore(): Promise<NoteStore> {
  const fs = await import("@tauri-apps/plugin-fs");
  const base = { baseDir: fs.BaseDirectory.Document };
  const path = (name: string) => `${DIR}/${name}${NOTE_EXT}`;
  await fs.mkdir(DIR, { ...base, recursive: true });

  return {
    location: "~/Documents/heatnote",
    async list() {
      const entries = await fs.readDir(DIR, base);
      return entries
        .filter((e) => e.isFile && e.name.endsWith(NOTE_EXT) && !e.name.startsWith("."))
        .map((e) => e.name.slice(0, -NOTE_EXT.length));
    },
    async read(name) {
      if (!(await fs.exists(path(name), base))) return null;
      return parseSaved(await fs.readTextFile(path(name), base));
    },
    async write(name, doc) {
      // Write to a temp file then rename, so a crash never leaves a half-written note.
      const tmp = `${DIR}/.${name}${NOTE_EXT}.tmp`;
      await fs.writeTextFile(tmp, JSON.stringify(doc), base);
      await fs.rename(tmp, path(name), { oldPathBaseDir: base.baseDir, newPathBaseDir: base.baseDir });
    },
    async rename(from, to) {
      if (await fs.exists(path(to), base)) throw new Error(`"${to}" already exists`);
      await fs.rename(path(from), path(to), { oldPathBaseDir: base.baseDir, newPathBaseDir: base.baseDir });
    },
    async trash(name) {
      await fs.mkdir(`${DIR}/.trash`, { ...base, recursive: true });
      await fs.rename(path(name), `${DIR}/.trash/${name} ${stamp()}${NOTE_EXT}`, {
        oldPathBaseDir: base.baseDir,
        newPathBaseDir: base.baseDir,
      });
    },
  };
}

/** Browser fallback for development: the same library in localStorage. */
function webStore(): NoteStore {
  const key = (name: string) => `heatnote:note:${name}`;
  return {
    location: "this browser",
    async list() {
      return Object.keys(localStorage)
        .filter((k) => k.startsWith("heatnote:note:"))
        .map((k) => k.slice("heatnote:note:".length));
    },
    async read(name) {
      const raw = localStorage.getItem(key(name));
      return raw ? parseSaved(raw) : null;
    },
    async write(name, doc) {
      localStorage.setItem(key(name), JSON.stringify(doc));
    },
    async rename(from, to) {
      const raw = localStorage.getItem(key(from));
      if (raw == null) return;
      if (localStorage.getItem(key(to)) != null) throw new Error(`"${to}" already exists`);
      localStorage.setItem(key(to), raw);
      localStorage.removeItem(key(from));
    },
    async trash(name) {
      const raw = localStorage.getItem(key(name));
      if (raw != null) localStorage.setItem(`heatnote:trash:${name} ${stamp()}`, raw);
      localStorage.removeItem(key(name));
    },
  };
}

export async function openStore(): Promise<NoteStore> {
  return isTauri ? tauriStore() : webStore();
}

/**
 * The first prototype kept one note in app data (or localStorage). If the
 * library is empty, copy it in as "First note". The old file is left in place.
 */
export async function migrateOldNote(store: NoteStore): Promise<string | null> {
  if ((await store.list()).length > 0) return null;
  let raw: string | null = null;
  try {
    if (isTauri) {
      const fs = await import("@tauri-apps/plugin-fs");
      if (await fs.exists(OLD_FILE, { baseDir: fs.BaseDirectory.AppData }))
        raw = await fs.readTextFile(OLD_FILE, { baseDir: fs.BaseDirectory.AppData });
    } else {
      raw = localStorage.getItem(OLD_FILE);
    }
  } catch (e) {
    console.error("could not read the old note", e);
  }
  if (!raw) return null;
  const doc = parseSaved(raw);
  if (!doc.text) return null;
  await store.write("First note", doc);
  return "First note";
}

export type ExportKind = "md" | "txt";

/**
 * Save a copy of a note's text as Markdown or plain text, wherever the user
 * picks. Only the text is written: heat and stone stay in the .heatnote file.
 * Returns the saved path, or null if the user cancelled.
 */
export async function exportText(name: string, text: string, kind: ExportKind): Promise<string | null> {
  const fileName = `${name}.${kind}`;
  if (isTauri) {
    const { save } = await import("@tauri-apps/plugin-dialog");
    const fs = await import("@tauri-apps/plugin-fs");
    const path = await save({
      title: kind === "md" ? "Export as Markdown" : "Export as plain text",
      defaultPath: fileName,
      filters: [kind === "md" ? { name: "Markdown", extensions: ["md"] } : { name: "Plain text", extensions: ["txt"] }],
    });
    if (!path) return null;
    await fs.writeTextFile(path, text);
    return path;
  }
  // Browser: download the file.
  const url = URL.createObjectURL(new Blob([text], { type: kind === "md" ? "text/markdown" : "text/plain" }));
  const a = Object.assign(document.createElement("a"), { href: url, download: fileName });
  a.click();
  URL.revokeObjectURL(url);
  return fileName;
}
