import { describe, expect, it } from "vitest";
import { SteadyLinks } from "@/lib/film/steady-links";

const link = (file: string, n: number) => `https://x.r2.example.com/b/${file}?X-Amz-Date=${n}&X-Amz-Signature=${n}`;

describe("a file's link while the page reads itself again", () => {
  it("stays the same, and everything else is as it came", () => {
    const l = new SteadyLinks();
    expect(l.hold({ videos: { A: [{ url: link("a.mp4", 1) }] }, n: null }, 0)).toEqual({ videos: { A: [{ url: link("a.mp4", 1) }] }, n: null });
    const next = l.hold({ videos: { A: [{ url: link("a.mp4", 2), status: "generated" }, { url: link("b.mp4", 2) }] }, page: "https://a.b/?x=2", on: true }, 7000);
    expect(next).toEqual({ videos: { A: [{ url: link("a.mp4", 1), status: "generated" }, { url: link("b.mp4", 2) }] }, page: "https://a.b/?x=2", on: true });
  });

  it("is a new one before the first runs out, and one that ran out is let go", () => {
    const l = new SteadyLinks();
    l.hold(link("a.mp4", 1), 0);
    expect(l.ranOut(link("a.mp4", 1), 1000)).toBe(false);
    expect(l.ranOut(link("a.mp4", 1), 61 * 60_000)).toBe(true);
    expect(l.hold(link("a.mp4", 2), 61 * 60_000)).toBe(link("a.mp4", 2));
    expect(l.hold(link("a.mp4", 3), 112 * 60_000)).toBe(link("a.mp4", 3));
  });
});
