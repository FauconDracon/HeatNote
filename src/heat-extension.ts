import { RangeSetBuilder, StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type DecorationSet, type ViewUpdate } from "@codemirror/view";
import { invertedEffects } from "@codemirror/commands";
import {
  applyChanges,
  moveRange,
  movedStart,
  emptyModel,
  heat,
  heatHue,
  setStone,
  type Change,
  type Model,
  type Settings,
} from "./spans";

export const stoneEffect = StateEffect.define<{ from: number; to: number }>();
/** Move [from, to) to dest (all in the document before the move). Sent with the matching text change. */
export const moveEffect = StateEffect.define<{ from: number; to: number; dest: number }>();
const tickEffect = StateEffect.define<null>();

export function heatExtension(initial: Model, settings: Settings, now = () => Date.now()): {
  extension: Extension;
  field: StateField<Model>;
} {
  const field = StateField.define<Model>({
    create: () => initial,
    update(model, tr) {
      const move = tr.effects.find((e) => e.is(moveEffect));
      if (move) {
        // A block move: the text change is the move itself, so nothing heats up.
        const { from, to, dest } = move.value as { from: number; to: number; dest: number };
        model = moveRange(model, from, to, dest);
      } else if (tr.docChanged) {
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

  // Undo and redo of a move are moves too, so the block keeps its color.
  const undoMove = invertedEffects.of((tr) =>
    tr.effects
      .filter((e) => e.is(moveEffect))
      .map((e) => {
        const { from, to, dest } = e.value as { from: number; to: number; dest: number };
        const len = to - from;
        const start = movedStart(from, len, dest);
        return moveEffect.of({ from: start, to: start + len, dest: dest <= from ? from + len : from });
      }),
  );

  return { extension: [field, decorations, undoMove], field };
}

/** Recolor now instead of waiting for the 30-second repaint. */
export function repaint(view: EditorView) {
  view.dispatch({ effects: tickEffect.of(null) });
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
