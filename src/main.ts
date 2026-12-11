import { EditorState } from "@codemirror/state";
import { EditorView, keymap } from "@codemirror/view";
import { defaultKeymap, history, historyKeymap } from "@codemirror/commands";
import { heatExtension, setRangesInStone, setSelectionInStone } from "./heat-extension";
import { emptyModel, totalLen, DEFAULT_SETTINGS, type Model } from "./spans";
import { load, save } from "./storage";
import { blockDrag } from "./block-drag";

async function start() {
  const saved = await load();
  const settings = saved?.settings ?? DEFAULT_SETTINGS;
  const text = saved?.text ?? "";

  let model: Model = emptyModel();
  if (saved) {
    let sid = 1;
    model = {
      spans: saved.spans.map(([len, t, stone]) => ({ len, t, stone, sid: sid++ })),
      session: { sid: 0, last: -Infinity },
      nextSid: sid,
    };
    // If the file was edited by hand and no longer lines up, treat it all as stone.
    if (totalLen(model) !== text.length) {
      model = { ...emptyModel(), spans: text.length ? [{ len: text.length, t: 0, stone: true, sid: 1 }] : [], nextSid: 2 };
    }
  }

  const heat = heatExtension(model, settings);

  let saveTimer: number | undefined;
  const scheduleSave = (view: EditorView) => {
    clearTimeout(saveTimer);
    saveTimer = window.setTimeout(() => {
      save(view.state.doc.toString(), view.state.field(heat.field).spans, settings).catch((e) =>
        console.error("save failed", e),
      );
    }, 400);
  };

  const view = new EditorView({
    parent: document.getElementById("editor")!,
    state: EditorState.create({
      doc: text,
      extensions: [
        history(),
        keymap.of([{ key: "Mod-Enter", run: setSelectionInStone }, ...defaultKeymap, ...historyKeymap]),
        EditorView.lineWrapping,
        heat.extension,
        blockDrag(heat.field),
        EditorView.updateListener.of((u) => {
          if (u.startState.field(heat.field) !== u.state.field(heat.field)) scheduleSave(u.view);
        }),
      ],
    }),
  });
  view.focus();

  // Right-click menu with a single action.
  // The selection is saved when the menu opens and that saved selection is what
  // goes to stone. In the macOS web view a right-click (or Control-click) would
  // otherwise move the caret before the menu is used, so it would act on nothing.
  const menu = document.getElementById("menu")!;
  const isMac = /Mac/.test(navigator.platform);
  let menuRanges: { from: number; to: number }[] = [];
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
    menuRanges = view.state.selection.ranges.filter((r) => !r.empty).map((r) => ({ from: r.from, to: r.to }));
    if (menuRanges.length === 0) return;
    menu.style.left = `${e.clientX}px`;
    menu.style.top = `${e.clientY}px`;
    menu.hidden = false;
  });
  menu.addEventListener("mousedown", (e) => e.preventDefault()); // keep the selection
  menu.addEventListener("click", (e) => {
    const button = (e.target as HTMLElement).closest("button");
    if (button?.dataset.action === "stone") setRangesInStone(view, menuRanges);
    menuRanges = [];
    menu.hidden = true;
    view.focus();
  });
  window.addEventListener("mousedown", (e) => {
    if (!menu.contains(e.target as Node)) menu.hidden = true;
  });
  window.addEventListener("keydown", (e) => {
    if (e.key === "Escape") menu.hidden = true;
  });

  // Expose for debugging in the dev tools console.
  (window as unknown as { heatnote: unknown }).heatnote = { view, field: heat.field };
}

start();
