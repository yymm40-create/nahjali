import { describe, expect, it } from "vitest";
import { padRange, pieceSeconds, planRanges, RANGE_EDIT, rangeEditPrompt, rangeEditUsd, splicePlan } from "@/lib/film/range-edit";
import { videoCostUsd } from "@config/film";

describe("«✂️ عدّل قطعة» ranges", () => {
  it("keeps a range at least the model's minimum as it is", () => {
    expect(padRange(3, 6.5, 10)).toEqual({ from: 3, to: 6.5, padded: false });
  });
  it("widens a short range around its middle to the minimum", () => {
    const p = padRange(4, 4.6, 10)!;
    expect(p.padded).toBe(true);
    expect(p.to - p.from).toBeGreaterThanOrEqual(RANGE_EDIT.minSec - 1e-9);
    expect(p.from).toBeLessThanOrEqual(4);
    expect(p.to).toBeGreaterThanOrEqual(4.6);
  });
  it("moves a widened range back inside the video at its edges", () => {
    expect(padRange(0, 0.5, 10)).toMatchObject({ from: 0, padded: true });
    const end = padRange(9.7, 10, 10)!;
    expect(end.to).toBe(10);
    expect(end.to - end.from).toBeGreaterThanOrEqual(2 - 1e-9);
  });
  it("refuses empty ranges and videos shorter than the minimum", () => {
    expect(padRange(5, 5, 10)).toBeNull();
    expect(padRange(0, 1, 1.5)).toBeNull();
  });
  it("plans several ranges in time order, each with its note", () => {
    const r = planRanges([{ from: 6, to: 8, note: "ب" }, { from: 1, to: 3, note: "أ" }], 10);
    expect(r.ok && r.ranges.map((x) => x.note)).toEqual(["أ", "ب"]);
  });
  it("refuses overlapping ranges (padding included), a missing note and too many ranges", () => {
    expect(planRanges([{ from: 1, to: 3, note: "أ" }, { from: 2.5, to: 5, note: "ب" }], 10).ok).toBe(false);
    expect(planRanges([{ from: 1, to: 1.2, note: "أ" }, { from: 2, to: 4, note: "ب" }], 10).ok).toBe(false);
    expect(planRanges([{ from: 1, to: 3, note: "  " }], 10).ok).toBe(false);
    const many = Array.from({ length: RANGE_EDIT.maxEdits + 1 }, (_, i) => ({ from: i * 3, to: i * 3 + 2, note: "x" }));
    expect(planRanges(many, 40).ok).toBe(false);
    expect(planRanges([], 10).ok).toBe(false);
  });
});

describe("«✂️ عدّل قطعة» price", () => {
  it("bills whole seconds, at least the minimum", () => {
    expect(pieceSeconds({ from: 1, to: 3.2 })).toBe(3);
    expect(pieceSeconds({ from: 1, to: 2 })).toBe(2);
  });
  it("is HappyWan's edit price: piece seconds × 2 at the per-second rate, summed over pieces", () => {
    const usd = rangeEditUsd([{ from: 0, to: 3 }, { from: 5, to: 7 }], "720p");
    expect(usd).toBeCloseTo(videoCostUsd("happy-wan", "720p", 3, 3) + videoCostUsd("happy-wan", "720p", 2, 2), 10);
    // ≈ $0.10 a second at 720p on fal, in and out
    expect(usd).toBeCloseTo(0.1 * 5 * 2, 2);
  });
});

describe("«✂️ عدّل قطعة» splice plan", () => {
  it("lays each edited piece in its own place between the original's seconds", () => {
    expect(splicePlan(10, [{ from: 6, to: 8 }, { from: 1, to: 3 }])).toEqual([
      { src: "original", from: 0, to: 1, at: 0 },
      { src: "edit", index: 1, at: 1, length: 2 },
      { src: "original", from: 3, to: 6, at: 3 },
      { src: "edit", index: 0, at: 6, length: 2 },
      { src: "original", from: 8, to: 10, at: 8 },
    ]);
  });
  it("covers the whole take with no gap and keeps its length", () => {
    const plan = splicePlan(8, [{ from: 0, to: 2 }, { from: 6, to: 8 }]);
    let t = 0;
    for (const s of plan) {
      expect(s.at).toBeCloseTo(t, 9);
      t += s.src === "original" ? s.to - s.from : s.length;
    }
    expect(t).toBeCloseTo(8, 9);
    expect(plan[0].src).toBe("edit");
  });
});

describe("«✂️ عدّل قطعة» prompt", () => {
  it("names the person's pictures first, then the generation's sheets", () => {
    const p = rangeEditPrompt("غيّر الجهاز للي بالصورة", 1, 2);
    expect(p).toContain("Use Image 1 as the reference");
    expect(p).toContain("Image 2, Image 3 are the film's own");
    expect(p.startsWith("غيّر الجهاز")).toBe(true);
  });
});
