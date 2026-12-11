import { describe, expect, it } from "vitest";
import { applyChanges, emptyModel, heat, heatHue, moveRange, movedStart, setStone, totalLen, DEFAULT_SETTINGS, type Model } from "../src/spans";

const MIN = 60 * 1000;
const ins = (at: number, n: number) => ({ fromA: at, toA: at, insertLen: n });
const del = (from: number, to: number) => ({ fromA: from, toA: to, insertLen: 0 });
const shape = (m: Model) => m.spans.map((s) => [s.len, s.t, s.stone]);

describe("typing sessions", () => {
  it("continuous typing forms one block", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 5)], 0);
    m = applyChanges(m, [ins(5, 3)], 5 * MIN);
    m = applyChanges(m, [ins(8, 2)], 14 * MIN);
    expect(shape(m)).toEqual([[10, 14 * MIN, false]]);
  });

  it("a pause longer than 10 minutes starts a new block", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 5)], 0);
    m = applyChanges(m, [ins(5, 3)], 11 * MIN);
    expect(shape(m)).toEqual([
      [5, 0, false],
      [3, 11 * MIN, false],
    ]);
  });

  it("typing inside an old block heats the whole block", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = applyChanges(m, [ins(4, 2)], 60 * MIN);
    expect(shape(m)).toEqual([[12, 60 * MIN, false]]);
  });

  it("typing at the edge of an old block starts a new one", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = applyChanges(m, [ins(10, 4)], 60 * MIN);
    m = applyChanges(m, [ins(0, 2)], 61 * MIN);
    expect(shape(m)).toEqual([
      [2, 61 * MIN, false],
      [10, 0, false],
      [4, 60 * MIN, false],
    ]);
  });

  it("deleting part of a block heats what remains", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = applyChanges(m, [ins(10, 10)], 30 * MIN);
    m = applyChanges(m, [del(2, 4)], 120 * MIN);
    expect(shape(m)).toEqual([
      [8, 120 * MIN, false],
      [10, 30 * MIN, false],
    ]);
  });

  it("deleting a whole block removes it without touching neighbours", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 5)], 0);
    m = applyChanges(m, [ins(5, 5)], 30 * MIN);
    m = applyChanges(m, [ins(10, 5)], 60 * MIN);
    m = applyChanges(m, [del(5, 10)], 120 * MIN);
    expect(shape(m)).toEqual([
      [5, 0, false],
      [5, 60 * MIN, false],
    ]);
  });

  it("handles several changes in one transaction", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = applyChanges(m, [ins(0, 1), ins(10, 1)], 1 * MIN);
    expect(totalLen(m)).toBe(12);
  });
});

describe("stone", () => {
  it("set in stone splits and freezes the selection", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = setStone(m, 2, 6);
    expect(shape(m)).toEqual([
      [2, 0, false],
      [4, 0, true],
      [4, 0, false],
    ]);
  });

  it("editing stone text heats it back up", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = setStone(m, 0, 10);
    m = applyChanges(m, [ins(3, 1)], 100 * MIN);
    expect(shape(m)).toEqual([[11, 100 * MIN, false]]);
  });

  it("typing right after stone text starts a new block", () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 10)], 0);
    m = setStone(m, 0, 10);
    m = applyChanges(m, [ins(10, 3)], 1 * MIN);
    expect(shape(m)).toEqual([
      [10, 0, true],
      [3, 1 * MIN, false],
    ]);
  });
});

describe("heat", () => {
  it("halves every half-life and is fully red after a week", () => {
    const day = DEFAULT_SETTINGS.halfLifeMs;
    expect(heat(0, 0)).toBe(1);
    expect(heat(0, day)).toBeCloseTo(0.5);
    expect(heatHue(heat(0, 0))).toBe(120);
    expect(heatHue(heat(0, 7 * day))).toBeLessThanOrEqual(1);
  });
});

describe("moving blocks", () => {
  const three = () => {
    let m = emptyModel();
    m = applyChanges(m, [ins(0, 4)], 0); // block A, t=0
    m = applyChanges(m, [ins(4, 3)], 20 * MIN); // block B, t=20
    m = applyChanges(m, [ins(7, 5)], 40 * MIN); // block C, t=40
    return m;
  };

  it("moves a block later and keeps its age", () => {
    const m = moveRange(three(), 0, 4, 7);
    expect(shape(m)).toEqual([
      [3, 20 * MIN, false],
      [4, 0, false],
      [5, 40 * MIN, false],
    ]);
  });

  it("moves a block earlier", () => {
    const m = moveRange(three(), 7, 12, 0);
    expect(shape(m)).toEqual([
      [5, 40 * MIN, false],
      [4, 0, false],
      [3, 20 * MIN, false],
    ]);
  });

  it("keeps stone blocks stone", () => {
    let m = setStone(three(), 4, 7);
    m = moveRange(m, 4, 7, 12);
    expect(shape(m)).toEqual([
      [4, 0, false],
      [5, 40 * MIN, false],
      [3, 20 * MIN, true],
    ]);
  });

  it("does nothing when dropped onto itself", () => {
    const m = three();
    expect(moveRange(m, 4, 7, 5)).toBe(m);
    expect(moveRange(m, 4, 7, 7)).toBe(m);
  });

  it("moving back restores the original", () => {
    const m = three();
    const there = moveRange(m, 0, 4, 12);
    const s = movedStart(0, 4, 12);
    const back = moveRange(there, s, s + 4, 0);
    expect(shape(back)).toEqual(shape(m));
    expect(totalLen(back)).toBe(12);
  });
});
