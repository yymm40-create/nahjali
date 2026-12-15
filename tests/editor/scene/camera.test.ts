import { describe, expect, it } from "vitest";
import { SCENE_KIT_JS } from "@/lib/editor/scene/kit";
import { camAt, cameraKeys, readCuts, type CameraCut } from "@/lib/editor/scene/camera";

type Kit = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const kit = (): Kit => {
  const mod = { exports: {} as Kit };
  new Function("module", "window", SCENE_KIT_JS)(mod, undefined);
  return mod.exports;
};

const faces = [
  { t: 0, x: 0.5, y: 0.34, w: 0.2, h: 0.14 },
  { t: 4, x: 0.58, y: 0.38, w: 0.2, h: 0.14 },
  { t: 8, x: 0.45, y: 0.36, w: 0.2, h: 0.14 },
];
const cuts: CameraCut[] = [{ at: 0, zoom: 1.05, push: 1.15 }, { at: 2, zoom: 1.8, push: 2 }, { at: 3.4, zoom: 1.3, push: 1.45 }, { at: 6, zoom: 1, push: 1 }];

describe("the camera on the person's clips", () => {
  it("reads cuts safely: sorted, the first at 0, none too close, zooms bounded", () => {
    const c = readCuts([{ at: 3, zoom: 9, push: 0 }, { at: 1, zoom: 1.5 }, { at: 1.1, zoom: 2 }], 10);
    expect(c.map((x) => x.at)).toEqual([0, 3]);
    expect(c[0].zoom).toBe(1.5);
    expect(c[1]).toMatchObject({ zoom: 2.6, push: 1 });
    expect(readCuts("x", 10)).toEqual([]);
  });
  it("keeps the face inside the frame and puts a close-up's face in the upper third", () => {
    const cam = camAt(cuts, faces, 2.5, 8);
    expect(cam.zoom).toBeGreaterThan(1.7);
    const fy = cam.y + (0.36 - 0.5) * cam.zoom;
    expect(fy).toBeGreaterThan(0.2);
    expect(fy).toBeLessThan(0.45);
    const wide = camAt(cuts, faces, 7, 8);
    expect(wide).toMatchObject({ zoom: 1, x: 0.5, y: 0.5 });
  });
  it("the kit's camera is the same math (zoom, centre and the face on screen)", () => {
    const K = kit();
    K.W = 1080;
    K.H = 1920;
    K.useFootage({ w: 1080, h: 1920, duration: 8, face: faces, cuts, overlay: true });
    for (const t of [0, 0.1, 1.9, 2.0, 2.1, 2.5, 3.39, 3.5, 5, 6.2, 7.9]) {
      const a = camAt(cuts, faces, t, 8), b = K.footage.cam(t);
      expect(b.zoom).toBeCloseTo(a.zoom, 6);
      expect(b.x).toBeCloseTo(a.x, 6);
      expect(b.y).toBeCloseTo(a.y, 6);
    }
    // overlay: draw paints nothing and returns the face's box on screen
    let painted = 0;
    const ctx = new Proxy({}, { get: () => () => void painted++ });
    const box = K.footage.draw(ctx, 0, 0, 1080, 1920, { t: 2.5 });
    expect(painted).toBe(0);
    expect(box.w).toBeGreaterThan(0);
    expect(box.x).toBeCloseTo(K.footage.faceBox(2.5).x, 6);
  });
  it("makes keyframes per clip in the clip's own source time, a hard cut at each cut", () => {
    // two clips of one video: timeline 0–3 s (source from 10 s) and 3–8 s (source from 40 s), at speed 1
    const clips = [
      { id: "a", start: 0, in: 10000, out: 13000, speed: 1 },
      { id: "b", start: 3000, in: 40000, out: 45000, speed: 1 },
    ];
    const ks = cameraKeys(clips, 0, cuts, faces, 8);
    expect(ks.map((k) => k.clipId)).toEqual(["a", "b"]);
    const a = ks[0].keys;
    expect(a[0].t).toBe(10000);
    expect(a.every((k, i) => i === 0 || k.t > a[i - 1].t)).toBe(true);
    // just before the cut at 2 s the old shot (≈1.15 zoom), at the cut the new close-up (hit included)
    const before = a.find((k) => k.t === 11980)!;
    const at = a.find((k) => k.t === 12000)!;
    expect(before.scale).toBeLessThan(1.2);
    expect(at.scale).toBeGreaterThan(1.8);
    // the second clip's keys are in ITS source time (40–45 s), and the last shot (zoom 1) ends centred
    const b = ks[1].keys;
    expect(b[0].t).toBeGreaterThanOrEqual(40000);
    expect(b[b.length - 1].t).toBeLessThan(45000);
    expect(b[b.length - 1]).toMatchObject({ scale: 1, x: 0.5, y: 0.5 });
    // a speed-2 clip: the source time runs twice as fast
    const fast = cameraKeys([{ id: "c", start: 0, in: 0, out: 6000, speed: 2 }], 0, cuts, faces, 8)[0].keys;
    expect(fast[fast.length - 1].t).toBeLessThan(6000);
    expect(fast.find((k) => k.t === 4000)).toBeTruthy();
  });
});
