import { RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import {
  applyChanges,
  emptyModel,
  heat,
  heatHue,
  setStone,
  type Change,
  type Model,
  type Settings,
} from "./spans";

export const stoneEffect = StateEffect.define<{ from: number; to: number }>();
const tickEffect = StateEffect.define<null>();

export function heatExtension(initial: Model, settings: Settings, now = () => Date.now()): {
  extension: Extension;
  field: StateField<Model>;
} {
  const field = StateField.define<Model>({
    create: () => initial,
    update(model, tr) {
      if (tr.docChanged) {
        const changes: Change[] = [];
        tr.changes.iterChanges((fromA, toA, _fromB, _toB, inserted) => {
          changes.push({ fromA, toA, insertLen: inserted.length });
        });
        model = applyChanges(model, changes, now(), settings);
      }
      for (const e of tr.effects) {
        if (e.is(stoneEffect)) model = setStone(model, e.value.from, e.value.to);
      }
      return model;
    },
  });

  function build(model: Model): DecorationSet {
    const b = new RangeSetBuilder<Decoration>();
    const t = now();
    let pos = 0;
    for (const s of model.spans) {
      if (!s.stone && s.len > 0) {
        const hue = heatHue(heat(s.t, t, settings));
        b.add(pos, pos + s.len, Decoration.mark({ attributes: { style: `--hue:${hue}` }, class: "heat" }));
      }
      pos += s.len;
    }
    return b.finish();
  }

  const decorations = ViewPlugin.fromClass(
    class {
      decorations: DecorationSet;
      timer: number;
      constructor(view: EditorView) {
        this.decorations = build(view.state.field(field));
        // Colors drift slowly; repaint every 30s.
        this.timer = window.setInterval(() => view.dispatch({ effects: tickEffect.of(null) }), 30_000);
      }
      update(u: ViewUpdate) {
        const before = u.startState.field(field);
        const after = u.state.field(field);
        if (before !== after || u.transactions.some((tr) => tr.effects.some((e) => e.is(tickEffect)))) {
          this.decorations = build(after);
        }
      }
      destroy() {
        clearInterval(this.timer);
      }
    },
    { decorations: (v) => v.decorations },
  );

  return { extension: [field, decorations], field };
}

/** Set the given ranges in stone. */
export function setRangesInStone(view: EditorView, ranges: readonly { from: number; to: number }[]): boolean {
  const effects = ranges.filter((r) => r.to > r.from).map((r) => stoneEffect.of({ from: r.from, to: r.to }));
  if (effects.length === 0) return false;
  view.dispatch({ effects });
  return true;
}

/** Command: set the current selection(s) in stone. */
export function setSelectionInStone(view: EditorView): boolean {
  return setRangesInStone(view, view.state.selection.ranges);
}
