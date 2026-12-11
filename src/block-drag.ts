// Drag a block (a run of text with one color) to another place in the note.
//
// Hovering text shows a grip in the left margin for the block under the mouse
// and outlines that block. Dragging the grip shows a marker at the nearest
// place between blocks; dropping there moves the block. Moving keeps the
// block's color and age. Escape cancels a drag. Undo puts the block back.

import { StateEffect, StateField, type Extension } from "@codemirror/state";
import { Decoration, EditorView, ViewPlugin, type ViewUpdate } from "@codemirror/view";
import { blocks, type Model } from "./spans";
import { moveEffect } from "./heat-extension";

interface Range {
  from: number;
  to: number;
}

const setActive = StateEffect.define<Range | null>();

const activeBlock = StateField.define<Range | null>({
  create: () => null,
  update(value, tr) {
    for (const e of tr.effects) if (e.is(setActive)) value = e.value;
    if (tr.docChanged && !tr.effects.some((e) => e.is(setActive))) value = null;
    return value;
  },
  provide: (f) =>
    EditorView.decorations.from(f, (r) =>
      r && r.to > r.from ? Decoration.set([Decoration.mark({ class: "block-active" }).range(r.from, r.to)]) : Decoration.none,
    ),
});

function sameRange(a: Range | null, b: Range | null) {
  return a === b || (!!a && !!b && a.from === b.from && a.to === b.to);
}

export function blockDrag(modelField: StateField<Model>): Extension {
  const plugin = ViewPlugin.fromClass(
    class {
      handle: HTMLDivElement;
      marker: HTMLDivElement;
      hovered: Range | null = null;
      drag: { block: Range; dest: number | null } | null = null;

      constructor(readonly view: EditorView) {
        this.handle = document.createElement("div");
        this.handle.className = "block-handle";
        this.handle.title = "Drag to move this block";
        this.handle.hidden = true;
        this.marker = document.createElement("div");
        this.marker.className = "drop-marker";
        this.marker.hidden = true;
        view.scrollDOM.append(this.handle, this.marker);

        view.contentDOM.addEventListener("mousemove", this.onHover);
        view.scrollDOM.addEventListener("mouseleave", this.onLeave);
        // Plain mouse events on the window: the most dependable way to drag in
        // both the macOS web view and Chromium.
        this.handle.addEventListener("mousedown", this.onDown);
        window.addEventListener("keydown", this.onKey, true);
      }

      update(u: ViewUpdate) {
        if (u.docChanged && !this.drag) this.hide();
      }

      destroy() {
        this.handle.remove();
        this.marker.remove();
        this.view.contentDOM.removeEventListener("mousemove", this.onHover);
        this.view.scrollDOM.removeEventListener("mouseleave", this.onLeave);
        window.removeEventListener("keydown", this.onKey, true);
      }

      blockAt(pos: number): Range | null {
        const all = blocks(this.view.state.field(modelField));
        return all.find((b) => pos >= b.from && pos < b.to) ?? (all.length && pos === all[all.length - 1].to ? all[all.length - 1] : null);
      }

      /** Position relative to the scroller's content box. */
      local(x: number, y: number) {
        const r = this.view.scrollDOM.getBoundingClientRect();
        return { left: x - r.left + this.view.scrollDOM.scrollLeft, top: y - r.top + this.view.scrollDOM.scrollTop };
      }

      onHover = (e: MouseEvent) => {
        if (this.drag || e.buttons) return;
        const pos = this.view.posAtCoords({ x: e.clientX, y: e.clientY });
        if (pos == null) return;
        const line = this.view.state.doc.lineAt(pos);
        const lineStart = this.view.coordsAtPos(line.from);
        // In the left margin, keep the current block if it is on this line, so the
        // mouse can travel to the grip; otherwise use the block that starts the line.
        const inMargin = !!lineStart && e.clientX < lineStart.left - 2;
        const keep = inMargin && this.hovered && this.hovered.from <= line.to && this.hovered.to > pos;
        const block = keep ? this.hovered : this.blockAt(pos);
        if (!block) return this.hide();
        const at = this.view.coordsAtPos(pos, pos < line.to ? 1 : -1);
        if (!at) return;
        this.setActive(block);
        const textLeft = lineStart ? lineStart.left : this.view.contentDOM.getBoundingClientRect().left;
        const p = this.local(Math.max(2, textLeft - 22), (at.top + at.bottom) / 2 - 9);
        this.handle.style.left = `${p.left}px`;
        this.handle.style.top = `${p.top}px`;
        this.handle.hidden = false;
      };

      onLeave = (e: MouseEvent) => {
        if (this.drag || e.relatedTarget === this.handle) return;
        this.hide();
      };

      onDown = (e: MouseEvent) => {
        if (!this.hovered || e.button !== 0) return;
        e.preventDefault();
        e.stopPropagation();
        this.drag = { block: this.hovered, dest: null };
        window.addEventListener("mousemove", this.onMove, true);
        window.addEventListener("mouseup", this.onUp, true);
        window.addEventListener("blur", this.cancel);
        this.view.dom.classList.add("block-dragging");
      };

      onMove = (e: MouseEvent) => {
        if (!this.drag) return;
        e.preventDefault();
        this.autoScroll(e.clientY);
        const { block } = this.drag;
        // Pick the gap between blocks that is nearest on screen. Rows count
        // much more than columns, so the marker follows the line under the mouse.
        const doc = this.view.state.doc;
        const edges = [0, ...blocks(this.view.state.field(modelField)).map((b) => b.to)];
        let best: number | null = null;
        let bestAt: { left: number; top: number; bottom: number } | null = null;
        let bestScore = Infinity;
        for (const edge of edges) {
          const lineStart = edge === doc.lineAt(edge).from;
          const at = this.view.coordsAtPos(edge, lineStart ? 1 : -1);
          if (!at) continue; // off screen
          const dy = e.clientY < at.top ? at.top - e.clientY : e.clientY > at.bottom ? e.clientY - at.bottom : 0;
          const score = dy * 4 + Math.abs(e.clientX - at.left);
          if (score < bestScore) {
            bestScore = score;
            best = edge;
            bestAt = at;
          }
        }
        const inside = best == null || (best >= block.from && best <= block.to);
        this.drag.dest = inside ? null : best;
        const at = inside ? null : bestAt;
        if (!at) {
          this.marker.hidden = true;
          return;
        }
        const p = this.local(at.left - 1, at.top);
        this.marker.style.left = `${p.left}px`;
        this.marker.style.top = `${p.top}px`;
        this.marker.style.height = `${at.bottom - at.top}px`;
        this.marker.hidden = false;
      };

      onUp = () => {
        const drag = this.drag;
        this.endDrag();
        if (!drag || drag.dest == null) return;
        const { from, to } = drag.block;
        const text = this.view.state.sliceDoc(from, to);
        const dest = drag.dest;
        const start = dest <= from ? dest : dest - (to - from);
        this.view.dispatch({
          changes: [
            { from, to, insert: "" },
            { from: dest, insert: text },
          ],
          effects: [moveEffect.of({ from, to, dest }), setActive.of(null)],
          selection: { anchor: start + (to - from) },
          userEvent: "move.block",
          scrollIntoView: true,
        });
        this.hide();
        this.view.focus();
      };

      onKey = (e: KeyboardEvent) => {
        if (e.key === "Escape" && this.drag) {
          e.preventDefault();
          e.stopPropagation();
          this.cancel();
        }
      };

      cancel = () => {
        this.endDrag();
        this.hide();
      };

      endDrag() {
        window.removeEventListener("mousemove", this.onMove, true);
        window.removeEventListener("mouseup", this.onUp, true);
        window.removeEventListener("blur", this.cancel);
        this.drag = null;
        this.marker.hidden = true;
        this.view.dom.classList.remove("block-dragging");
      }

      autoScroll(y: number) {
        const r = this.view.scrollDOM.getBoundingClientRect();
        if (y < r.top + 40) this.view.scrollDOM.scrollTop -= 12;
        else if (y > r.bottom - 40) this.view.scrollDOM.scrollTop += 12;
      }

      setActive(block: Range | null) {
        if (sameRange(block, this.hovered)) return;
        this.hovered = block;
        // Dispatching from inside a DOM event is fine; never from inside update().
        this.view.dispatch({ effects: setActive.of(block) });
      }

      hide() {
        this.handle.hidden = true;
        if (this.hovered) {
          this.hovered = null;
          // Defer: hide() can run during a view update.
          queueMicrotask(() => {
            if (!this.hovered && this.view.state.field(activeBlock)) this.view.dispatch({ effects: setActive.of(null) });
          });
        }
      }
    },
  );
  return [activeBlock, plugin];
}
