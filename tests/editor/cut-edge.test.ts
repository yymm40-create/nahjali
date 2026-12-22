// «ليش يطلع الجزء المقصوص بين مقطع ومقطع»: at a cut, neither the preview nor the export shows a frame that was trimmed away
import { describe, expect, it } from "vitest";
import { clipEnd, outsideCut, pictureTime, readTimeline } from "@/lib/editor/model";

const clip = (start: number, a: number, b: number, speed = 1) =>
  readTimeline({ v: 1, width: 1920, height: 1080, fps: 30, tracks: [{ id: "main", kind: "video", clips: [{ id: "c", assetId: "v", start, in: a, out: b, speed }] }] }).tracks[0].clips[0];

describe("the edge of a cut", () => {
  it("never reads a frame from outside the cut, at any frame, frame rate and speed", () => {
    for (const fps of [24, 25, 30000 / 1001, 30, 60])
      for (const speed of [0.5, 1, 2])
        for (let n = 1; n < 400; n += 7) {
          // cut on frames n … n + 20, kept in whole milliseconds like the timeline keeps them
          const c = clip(n * 100, Math.round((n * 1000) / fps), Math.round(((n + 20) * 1000) / fps), speed);
          const frames = Array.from({ length: clipEnd(c) - c.start }, (_, i) => Math.floor((pictureTime(c, c.start + i) * fps) / 1000 + 1e-9));
          expect([Math.min(...frames), Math.max(...frames)]).toEqual([n, n + 19]);
        }
  });

  it("tells a frame before the cut and one after it from the clip's own", () => {
    const c = { in: 1033, out: 2000 };
    const L = 1000 / 30;
    expect(outsideCut(c, 30 * L, L)).toBe(-1);
    expect(outsideCut(c, 31 * L, L)).toBe(0);
    expect(outsideCut(c, 59 * L, L)).toBe(0);
    expect(outsideCut(c, 60 * L, L)).toBe(1);
    // a cut inside a frame: that frame is partly the clip's own
    expect(outsideCut({ in: 1050, out: 2000 }, 31 * L, L)).toBe(0);
  });
});
