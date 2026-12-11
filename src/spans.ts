// Pure model for heat blocks. The document is partitioned into spans that
// cover it exactly, in order. Each span is a run of text with one timestamp.
//
// - Typing without a pause longer than `gapMs` belongs to one session.
//   Typing next to (or inside) a span of the current session extends it.
// - Typing inside an older span "touches" it: the whole span heats back up
//   and joins the current session. This includes stone spans.
// - Deleting part of a span also touches what is left of it.
// - Setting text in stone marks spans as stone; they render in the default
//   color and stop aging until they are edited again.

export interface Span {
  len: number;
  /** Last time this span was touched (ms since epoch). */
  t: number;
  stone: boolean;
  /** Session / group id. Adjacent spans with the same sid and stone flag merge. */
  sid: number;
}

export interface Session {
  sid: number;
  /** Last time the user typed (ms since epoch). */
  last: number;
}

export interface Settings {
  /** No typing for this long starts a new block. */
  gapMs: number;
  /** Heat halves every this many ms. */
  halfLifeMs: number;
}

export const DEFAULT_SETTINGS: Settings = {
  gapMs: 10 * 60 * 1000,
  halfLifeMs: 24 * 60 * 60 * 1000,
};

export interface Model {
  spans: Span[];
  session: Session;
  nextSid: number;
}

/** A change in old-document coordinates, like CodeMirror's iterChanges. */
export interface Change {
  fromA: number;
  toA: number;
  insertLen: number;
}

export function emptyModel(): Model {
  return { spans: [], session: { sid: 0, last: -Infinity }, nextSid: 1 };
}

// splitAt tags both halves of a split span, so an insert at the split point
// can tell it landed inside a single span.
const SPLIT = Symbol("split");
type Marked = Span & { [SPLIT]?: object };

/** Split spans so a boundary exists at `pos`. Returns index of the span starting at pos. */
function splitAt(spans: Span[], pos: number): number {
  let start = 0;
  for (let i = 0; i < spans.length; i++) {
    const s = spans[i];
    if (pos === start) return i;
    if (pos < start + s.len) {
      const tag = {};
      const left: Marked = { ...s, len: pos - start, [SPLIT]: tag };
      const right: Marked = { ...s, len: start + s.len - pos, [SPLIT]: tag };
      spans.splice(i, 1, left, right);
      return i + 1;
    }
    start += s.len;
  }
  return spans.length;
}

function normalize(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const s of spans) {
    if (s.len <= 0) continue;
    const prev = out[out.length - 1];
    if (prev && prev.sid === s.sid && prev.stone === s.stone) {
      prev.len += s.len;
      prev.t = Math.max(prev.t, s.t);
    } else {
      out.push({ ...s });
    }
  }
  return out;
}

function touch(s: Span, sid: number, now: number) {
  s.t = now;
  s.stone = false;
  s.sid = sid;
}

/** Apply edits. Changes must be in ascending order, in old-document coordinates. */
export function applyChanges(
  model: Model,
  changes: Change[],
  now: number,
  settings: Settings = DEFAULT_SETTINGS,
): Model {
  if (changes.length === 0) return model;
  let { nextSid } = model;
  let session = model.session;
  if (now - session.last > settings.gapMs) session = { sid: nextSid++, last: now };
  else session = { ...session, last: now };
  const sid = session.sid;

  const spans = model.spans.map((s) => ({ ...s }));

  // Apply from last to first so earlier positions stay valid.
  for (let c = changes.length - 1; c >= 0; c--) {
    const { fromA, toA, insertLen } = changes[c];

    // Deletion: remember spans that are cut into but survive, so they get touched.
    if (toA > fromA) {
      const startSpan = spanIndexAt(spans, fromA);
      const endSpan = spanIndexAt(spans, toA - 1);
      const a = splitAt(spans, fromA);
      const b = splitAt(spans, toA);
      spans.splice(a, b - a);
      // Pieces left of and right of the cut that belonged to a cut span.
      const leftSurvivor = startSpan.offset > 0 ? spans[a - 1] : undefined;
      const rightSurvivor = endSpan.offset + 1 < endSpan.len ? spans[a] : undefined;
      if (leftSurvivor) touch(leftSurvivor, sid, now);
      if (rightSurvivor) touch(rightSurvivor, sid, now);
    }

    if (insertLen > 0) {
      const i = splitAt(spans, fromA);
      const left = spans[i - 1];
      const right = spans[i];
      const insideOne =
        left && right && left.sid === right.sid && left.stone === right.stone && wasOneSpan(left, right);
      if (insideOne) {
        // Typed inside a span: the whole span heats up and absorbs the text.
        touch(left, sid, now);
        touch(right, sid, now);
        left.len += insertLen;
      } else if (left && !left.stone && left.sid === sid) {
        left.len += insertLen;
        left.t = now;
      } else if (right && !right.stone && right.sid === sid) {
        right.len += insertLen;
        right.t = now;
      } else {
        spans.splice(i, 0, { len: insertLen, t: now, stone: false, sid });
      }
    }
    clearMarks(spans);
  }

  return { spans: normalize(spans), session, nextSid };
}

function wasOneSpan(a: Marked, b: Marked) {
  return a[SPLIT] !== undefined && a[SPLIT] === b[SPLIT];
}
function clearMarks(spans: Marked[]) {
  for (const s of spans) delete s[SPLIT];
}
function spanIndexAt(spans: Span[], pos: number) {
  let start = 0;
  for (const s of spans) {
    if (pos < start + s.len) return { offset: pos - start, len: s.len };
    start += s.len;
  }
  return { offset: 0, len: 0 };
}

/** Mark [from, to) as stone. Stone text from one call becomes one block. */
export function setStone(model: Model, from: number, to: number): Model {
  if (to <= from) return model;
  const spans = model.spans.map((s) => ({ ...s }));
  const a = splitAt(spans, from);
  const b = splitAt(spans, to);
  const sid = model.nextSid;
  for (let i = a; i < b; i++) {
    spans[i].stone = true;
    spans[i].sid = sid;
  }
  clearMarks(spans);
  return { ...model, spans: normalize(spans), nextSid: sid + 1 };
}

/** 1 = just touched, approaching 0 as it ages. */
export function heat(t: number, now: number, settings: Settings = DEFAULT_SETTINGS): number {
  const age = Math.max(0, now - t);
  return Math.pow(0.5, age / settings.halfLifeMs);
}

/** Hue from 120 (green, hot) to 0 (red, cold). */
export function heatHue(h: number): number {
  return Math.round(120 * Math.min(1, Math.max(0, h)));
}

export function totalLen(model: Model) {
  return model.spans.reduce((n, s) => n + s.len, 0);
}

/** A block is one span: a run of text with one color. Returns [from, to) of each block. */
export function blocks(model: Model): { from: number; to: number; stone: boolean }[] {
  const out: { from: number; to: number; stone: boolean }[] = [];
  let pos = 0;
  for (const s of model.spans) {
    out.push({ from: pos, to: pos + s.len, stone: s.stone });
    pos += s.len;
  }
  return out;
}

/** Where a block that starts at `from`, `len` long, ends up after moving it to `dest`. */
export function movedStart(from: number, len: number, dest: number): number {
  return dest <= from ? dest : dest - len;
}

/**
 * Move the text in [from, to) to `dest` (old-document coordinates, outside the
 * range). The moved text keeps its timestamps and stone state: moving a block
 * does not heat it up.
 */
export function moveRange(model: Model, from: number, to: number, dest: number): Model {
  if (to <= from || (dest >= from && dest <= to)) return model;
  const spans = model.spans.map((s) => ({ ...s }));
  const a = splitAt(spans, from);
  const b = splitAt(spans, to);
  const moved = spans.splice(a, b - a);
  const at = splitAt(spans, movedStart(from, to - from, dest));
  spans.splice(at, 0, ...moved);
  clearMarks(spans);
  return { ...model, spans: normalize(spans) };
}
