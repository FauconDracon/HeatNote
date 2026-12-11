import { describe, expect, it } from "vitest";
import { applyChanges, emptyModel, heat, heatHue, setStone, totalLen, DEFAULT_SETTINGS, type Model } from "../src/spans";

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
