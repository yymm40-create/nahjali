import { describe, expect, it } from "vitest";
import { footageSeconds, footageTotal, type FootageSource } from "@/components/jawad/editor/lab-footage";

const src = (id: string, start: number, a: number, b: number, speed = 1): FootageSource => ({ clipId: id, assetId: "A", name: "x", url: "u", in: a, out: b, speed, start, hasAudio: true });

describe("the lab on the whole timeline (many clips of one file)", () => {
  it("counts every clip, speed included, one after another", () => {
    const list = [src("1", 0, 54850, 55920), src("2", 1070, 56800, 57920), src("3", 2190, 0, 4000, 2)];
    expect(footageSeconds(list[0])).toBeCloseTo(1.07, 3);
    expect(footageSeconds(list[2])).toBe(2);
    expect(footageTotal(list)).toBeCloseTo(1.07 + 1.12 + 2, 3);
  });
});
