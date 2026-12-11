import { describe, expect, it } from "vitest";
import { checkName, entryFor, noteHeatTime, noteLastTouched, sortEntries, stoneAll, uniqueName } from "../src/library";
import { DEFAULT_SETTINGS } from "../src/spans";
import type { SavedDoc } from "../src/storage";

const doc = (spans: [number, number, boolean][]): SavedDoc => ({
  version: 1,
  text: "x".repeat(spans.reduce((n, [l]) => n + l, 0)),
  spans,
  settings: DEFAULT_SETTINGS,
});

describe("note heat", () => {
  it("is the newest block that is not stone", () => {
    expect(noteHeatTime(doc([[3, 100, false], [4, 300, true], [2, 200, false]]))).toBe(200);
  });
  it("is null when the whole note is stone, or empty", () => {
    expect(noteHeatTime(doc([[3, 100, true], [4, 300, true]]))).toBeNull();
    expect(noteHeatTime(doc([]))).toBeNull();
  });
  it("sorting uses the newest block, stone or not", () => {
    expect(noteLastTouched(doc([[3, 100, false], [4, 300, true]]))).toBe(300);
  });
});

describe("set a note in stone", () => {
  it("marks every block stone and keeps lengths and ages", () => {
    const d = doc([[3, 100, false], [4, 300, true]]);
    const s = stoneAll(d);
    expect(s.spans).toEqual([[3, 100, true], [4, 300, true]]);
    expect(s.text).toBe(d.text);
    expect(noteHeatTime(s)).toBeNull();
    expect(d.spans[0][2]).toBe(false); // original untouched
  });
});

describe("names", () => {
  it("finds a free Untitled name", () => {
    expect(uniqueName("Untitled", [])).toBe("Untitled");
    expect(uniqueName("Untitled", ["untitled", "Untitled 2"])).toBe("Untitled 3");
  });
  it("trims and accepts a normal name", () => {
    expect(checkName("  Trip   plans ", [])).toEqual({ name: "Trip plans" });
  });
  it("rejects empty, slashes, dots and duplicates", () => {
    expect(checkName("  ", [])).toHaveProperty("error");
    expect(checkName("a/b", [])).toHaveProperty("error");
    expect(checkName("a:b", [])).toHaveProperty("error");
    expect(checkName(".hidden", [])).toHaveProperty("error");
    expect(checkName("Ideas", ["ideas"])).toHaveProperty("error");
  });
  it("allows keeping or re-casing your own name", () => {
    expect(checkName("Ideas", ["Ideas"], "Ideas")).toEqual({ name: "Ideas" });
  });
});

describe("library order", () => {
  it("puts the most recently touched note first", () => {
    const a = entryFor("a", doc([[1, 100, false]]));
    const b = entryFor("b", doc([[1, 500, true]]));
    const c = entryFor("c", doc([[1, 300, false]]));
    expect(sortEntries([a, b, c]).map((e) => e.name)).toEqual(["b", "c", "a"]);
  });
});
