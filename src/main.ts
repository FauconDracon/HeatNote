import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { heatExtension, repaint, setRangesInStone, setSelectionInStone } from "./heat-extension";
import { getDemoTime, installDemoClock, isDemo, memoryStore, setDemoTime } from "./demo";
import { emptyModel, heat, heatHue, totalLen, DEFAULT_SETTINGS, type Model, type Settings } from "./spans";
import { exportText, migrateOldNote, openStore, toSaved, type ExportKind, type SavedDoc } from "./storage";
import { blockDrag } from "./block-drag";
import { checkName, entryFor, sortEntries, stoneAll, uniqueName, type NoteEntry } from "./library";

const isMac = /Mac/.test(navigator.platform);
const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;

function modelFrom(saved: SavedDoc | null): Model {
  if (!saved) return emptyModel();
  let sid = 1;
  const model: Model = {
    spans: saved.spans.map(([len, t, stone]) => ({ len, t, stone, sid: sid++ })),
    session: { sid: 0, last: -Infinity },
    nextSid: sid,
  };
  // If the file was edited by hand and no longer lines up, treat it all as stone.
  if (totalLen(model) !== saved.text.length) {
    return { ...emptyModel(), spans: saved.text.length ? [{ len: saved.text.length, t: 0, stone: true, sid: 1 }] : [], nextSid: 2 };
  }
  return model;
}

interface Open {
  name: string;
  view: EditorView;
  field: ReturnType<typeof heatExtension>["field"];
  settings: Settings;
  dirty: boolean;
}

async function start() {
  if (isDemo) installDemoClock();
  const store = isDemo ? memoryStore() : await openStore();
  if (!isDemo) await migrateOldNote(store);

  const entries = new Map<string, NoteEntry & { settings: Settings }>();
  let current: Open | null = null;
  let saveTimer: number | undefined;

  // ---------- Saving ----------

  function snapshot(o: Open): SavedDoc {
    return toSaved(o.view.state.doc.toString(), o.view.state.field(o.field).spans, o.settings);
  }

  async function saveNow(): Promise<void> {
    clearTimeout(saveTimer);
    const o = current;
    if (!o || !o.dirty) return;
    o.dirty = false;
    const doc = snapshot(o);
    try {
      await store.write(o.name, doc);
      entries.set(o.name, { ...entryFor(o.name, doc), settings: o.settings });
      renderLibrary();
    } catch (e) {
      o.dirty = true;
      console.error("save failed", e);
      flash("Couldn't save");
    }
  }

  function scheduleSave() {
    if (current) current.dirty = true;
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(saveNow, 400);
  }

  // ---------- Editor ----------

  const editorMenu = $("menu");
  let menuRanges: { from: number; to: number }[] = [];

  function mountEditor(name: string, saved: SavedDoc | null): Open {
    const settings = saved?.settings ?? DEFAULT_SETTINGS;
    const heatExt = heatExtension(modelFrom(saved), settings);
    const view = new EditorView({
      parent: $("editor"),
      state: EditorState.create({
        doc: saved?.text ?? "",
        extensions: [
          history(),
          keymap.of([{ key: "Mod-Enter", run: setSelectionInStone }, ...defaultKeymap, ...historyKeymap]),
          EditorView.lineWrapping,
          heatExt.extension,
          blockDrag(heatExt.field),
          EditorView.updateListener.of((u) => {
            if (u.startState.field(heatExt.field) !== u.state.field(heatExt.field)) scheduleSave();
          }),
        ],
      }),
    });

    // Right-click menu on the text. The selection is saved when the menu opens and
    // that saved selection is what goes to stone: in the macOS web view a
    // right-click (or Control-click) would otherwise move the caret first.
    view.dom.addEventListener(
      "mousedown",
      (e) => {
        const secondary = e.button === 2 || (isMac && e.button === 0 && e.ctrlKey);
        if (secondary && !view.state.selection.main.empty) e.preventDefault(); // keep the selection
      },
      true,
    );
    view.dom.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      hideMenus();
      menuRanges = view.state.selection.ranges.filter((r) => !r.empty).map((r) => ({ from: r.from, to: r.to }));
      if (menuRanges.length === 0) return;
      showMenu(editorMenu, e.clientX, e.clientY);
    });

    const o: Open = { name, view, field: heatExt.field, settings, dirty: false };
    (window as unknown as { heatnote: unknown }).heatnote = { view, field: heatExt.field, store };
    return o;
  }

  editorMenu.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection
  editorMenu.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest("button");
    if (button?.dataset.action === "stone" && current) setRangesInStone(current.view, menuRanges);
    menuRanges = [];
    editorMenu.hidden = true;
    current?.view.focus();
  });

  async function openNote(name: string) {
    if (current?.name === name) return current.view.focus();
    await saveNow();
    const saved = await store.read(name);
    current?.view.destroy();
    current = mountEditor(name, saved);
    if (!isDemo) localStorage.setItem("heatnote:last", name);
    document.title = name;
    renderLibrary();
    current.view.focus();
  }

  // ---------- Library ----------

  const library = $("library");
  const list = $<HTMLUListElement>("notes");
  const libMenu = $("libmenu");
  let menuNote: string | null = null;
  let renaming: string | null = null;

  async function scan() {
    const names = await store.list();
    entries.clear();
    await Promise.all(
      names.map(async (name) => {
        try {
          const doc = await store.read(name);
          if (doc) entries.set(name, { ...entryFor(name, doc), settings: doc.settings });
        } catch (e) {
          console.error(`could not read ${name}`, e);
        }
      }),
    );
    // The open note's newest state is in memory, not yet on disk.
    if (current) entries.set(current.name, { ...entryFor(current.name, snapshot(current)), settings: current.settings });
  }

  function colorOf(e: NoteEntry & { settings: Settings }, now: number): string | null {
    if (e.heatTime === null) return null; // all stone: default color
    return String(heatHue(heat(e.heatTime, now, e.settings)));
  }

  function renderLibrary() {
    if (renaming) return; // don't replace the rename box while typing
    const now = Date.now();
    list.replaceChildren(
      ...sortEntries([...entries.values()]).map((e) => {
        const li = document.createElement("li");
        li.dataset.name = e.name;
        li.textContent = e.name;
        li.title = e.heatTime === null ? `${e.name} (set in stone)` : e.name;
        const hue = colorOf(entries.get(e.name)!, now);
        if (hue === null) li.classList.add("stone");
        else li.style.setProperty("--hue", hue);
        if (e.name === current?.name) li.classList.add("current");
        return li;
      }),
    );
  }

  async function newNote() {
    await saveNow();
    const name = uniqueName("Untitled", [...entries.keys()]);
    const doc = toSaved("", [], DEFAULT_SETTINGS);
    await store.write(name, doc);
    entries.set(name, { ...entryFor(name, doc), settings: DEFAULT_SETTINGS });
    await openNote(name);
    if (!library.classList.contains("open")) setLibraryOpen(true);
    startRename(name);
  }

  function startRename(name: string) {
    const li = list.querySelector<HTMLLIElement>(`li[data-name="${CSS.escape(name)}"]`);
    if (!li) return;
    renaming = name;
    const input = document.createElement("input");
    input.value = name;
    input.spellcheck = false;
    li.replaceChildren(input);
    li.classList.remove("error");
    input.focus();
    input.select();
    let done = false;
    const finish = async (commit: boolean) => {
      if (done) return;
      const result = checkName(input.value, [...entries.keys()], name);
      if (commit && "error" in result && input.value.trim() !== name) {
        li.classList.add("error");
        li.title = result.error;
        flash(result.error);
        input.focus();
        return;
      }
      done = true;
      renaming = null;
      if (commit && "name" in result && result.name !== name) await renameNote(name, result.name);
      renderLibrary();
      current?.view.focus();
    };
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        void finish(true);
      } else if (e.key === "Escape") {
        e.preventDefault();
        e.stopPropagation();
        void finish(false);
      }
    });
    input.addEventListener("blur", () => void finish(true));
  }

  async function renameNote(from: string, to: string) {
    if (current?.name === from) await saveNow();
    try {
      await store.rename(from, to);
    } catch (e) {
      console.error("rename failed", e);
      flash("Couldn't rename");
      return;
    }
    const e = entries.get(from);
    entries.delete(from);
    if (e) entries.set(to, { ...e, name: to });
    if (current?.name === from) {
      current.name = to;
      document.title = to;
      if (!isDemo) localStorage.setItem("heatnote:last", to);
    }
  }

  async function deleteNote(name: string) {
    if (current?.name === name) await saveNow();
    try {
      await store.trash(name);
    } catch (e) {
      console.error("delete failed", e);
      flash("Couldn't delete");
      return;
    }
    entries.delete(name);
    flash(`Moved "${name}" to the trash folder`);
    if (current?.name === name) {
      current.view.destroy();
      current = null;
      const next = sortEntries([...entries.values()])[0];
      if (next) await openNote(next.name);
      else await newNote();
    }
    renderLibrary();
  }

  async function exportNote(name: string, kind: ExportKind) {
    try {
      if (current?.name === name) await saveNow();
      const text = current?.name === name ? current.view.state.doc.toString() : (await store.read(name))?.text;
      if (text == null) return;
      const path = await exportText(name, text, kind);
      if (path) flash(`Exported ${path.split("/").pop()}`);
    } catch (e) {
      console.error("export failed", e);
      flash("Couldn't export");
    }
  }

  async function stoneNote(name: string) {
    if (current?.name === name) {
      const len = current.view.state.doc.length;
      if (len > 0) setRangesInStone(current.view, [{ from: 0, to: len }]);
      await saveNow();
      return;
    }
    const doc = await store.read(name);
    if (!doc) return;
    const stoned = stoneAll(doc);
    await store.write(name, stoned);
    entries.set(name, { ...entryFor(name, stoned), settings: stoned.settings });
    renderLibrary();
  }

  list.addEventListener("click", (e) => {
    const li = (e.target as HTMLElement).closest("li");
    if (li?.dataset.name && !renaming) void openNote(li.dataset.name);
  });
  list.addEventListener("dblclick", (e) => {
    const li = (e.target as HTMLElement).closest("li");
    if (li?.dataset.name && !renaming) startRename(li.dataset.name);
  });
  list.addEventListener("contextmenu", (e) => {
    e.preventDefault();
    const li = (e.target as HTMLElement).closest("li");
    if (!li?.dataset.name || renaming) return;
    hideMenus();
    menuNote = li.dataset.name;
    showMenu(libMenu, e.clientX, e.clientY);
  });
  libMenu.addEventListener("mousedown", (e) => e.preventDefault());
  libMenu.addEventListener("click", (e) => {
    const action = (e.target as HTMLElement).closest("button")?.dataset.action;
    const name = menuNote;
    libMenu.hidden = true;
    menuNote = null;
    if (!name) return;
    if (action === "stone") void stoneNote(name);
    if (action === "rename") startRename(name);
    if (action === "delete") void deleteNote(name);
    if (action === "export-md") void exportNote(name, "md");
    if (action === "export-txt") void exportNote(name, "txt");
  });
  $("new-note").addEventListener("click", () => void newNote());

  function setLibraryOpen(open: boolean) {
    library.classList.toggle("open", open);
    document.body.classList.toggle("library-open", open);
    if (!isDemo) localStorage.setItem("heatnote:library", open ? "open" : "closed");
  }
  $("toggle-library").addEventListener("click", () => setLibraryOpen(!library.classList.contains("open")));

  // ---------- Menus, status, keys ----------

  function showMenu(menu: HTMLElement, x: number, y: number) {
    menu.style.left = `${x}px`;
    menu.style.top = `${y}px`;
    menu.hidden = false;
  }
  function hideMenus() {
    editorMenu.hidden = true;
    libMenu.hidden = true;
  }
  window.addEventListener("mousedown", (e) => {
    const t = e.target as Node;
    if (!editorMenu.contains(t) && !libMenu.contains(t)) hideMenus();
  });

  const status = $("status");
  let statusTimer: number | undefined;
  function flash(text: string) {
    status.textContent = text;
    status.classList.add("show");
    clearTimeout(statusTimer);
    statusTimer = window.setTimeout(() => status.classList.remove("show"), 1800);
  }

  window.addEventListener("keydown", (e) => {
    const mod = isMac ? e.metaKey : e.ctrlKey;
    if (e.key === "Escape") hideMenus();
    if (mod && (e.key === "\\" || e.code === "Backslash")) {
      e.preventDefault();
      setLibraryOpen(!library.classList.contains("open"));
    } else if (mod && e.shiftKey && e.key.toLowerCase() === "e") {
      e.preventDefault();
      if (current) void exportNote(current.name, "md");
    } else if (mod && e.key.toLowerCase() === "s") {
      e.preventDefault();
      if (current) current.dirty = true;
      void saveNow().then(() => flash("Saved"));
    } else if (mod && e.key.toLowerCase() === "n") {
      e.preventDefault();
      void newNote();
    }
  });

  // Pick up notes added or changed in the folder by other apps when the window comes back.
  window.addEventListener("focus", () => void scan().then(renderLibrary));
  window.addEventListener("beforeunload", () => void saveNow());
  // Colors drift slowly; repaint every 30s.
  window.setInterval(renderLibrary, 30_000);

  // ---------- Start ----------

  if (isDemo) {
    // Hooks for the video recorder. Only present with ?demo.
    (window as unknown as { heatnoteDemo: unknown }).heatnoteDemo = {
      setTime: (t: number) => {
        setDemoTime(t);
        if (current) repaint(current.view);
        renderLibrary();
      },
      getTime: getDemoTime,
      view: () => current?.view,
      newNote: async (name: string, text = "") => {
        await saveNow();
        await store.write(name, toSaved(text, [], DEFAULT_SETTINGS));
        entries.set(name, { ...entryFor(name, toSaved(text, [], DEFAULT_SETTINGS)), settings: DEFAULT_SETTINGS });
        await openNote(name);
      },
      openNote,
      save: saveNow,
      setLibraryOpen,
    };
  }
  setLibraryOpen(isDemo ? false : localStorage.getItem("heatnote:library") !== "closed");
  $("location").textContent = store.location;
  await scan();
  const last = isDemo ? null : localStorage.getItem("heatnote:last");
  const first = last && entries.has(last) ? last : sortEntries([...entries.values()])[0]?.name;
  if (first) await openNote(first);
  else if (!isDemo) await newNote();
}

start();
