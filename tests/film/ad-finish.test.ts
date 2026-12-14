import { describe, expect, it } from "vitest";
import { AD_FINISH, duckPlan, EMPTY_FINISH, endCardAmount, endCardLayout, finishChosen, glintAt, integratedLufs, layerPose, loudnessGain, placeLines, priceWords, readFinish, sfxCues, voiceSpans, type Layer } from "@/lib/film/ad-finish";

const layer = (o: Partial<Layer>): Layer => ({ id: "a", kind: "text", x: 0.5, y: 0.5, w: 0.4, from: 1, to: 4, enter: "pop", float: false, glint: false, ...o });

describe("«✨ لمسات الإعلان» is optional", () => {
  it("starts with nothing chosen", () => {
    expect(finishChosen(EMPTY_FINISH)).toBe(false);
    expect(finishChosen(readFinish({}, 20))).toBe(false);
  });
  it("counts as chosen once one part is really there", () => {
    expect(finishChosen({ ...EMPTY_FINISH, layers: [layer({})] })).toBe(true);
    expect(finishChosen({ ...EMPTY_FINISH, music: { ...EMPTY_FINISH.music, on: true } })).toBe(false);
  });
  it("drops what it doesn't know and keeps numbers in range", () => {
    const f = readFinish({ layers: [{ kind: "nope" }, { kind: "price", x: 9, from: -3, to: 99, enter: "zoom", media: { src: "static", url: "https://evil" } }] }, 20);
    expect(f.layers).toHaveLength(1);
    expect(f.layers[0]).toMatchObject({ kind: "price", x: 1, from: 0, to: 20, enter: "pop" });
    expect(f.layers[0].media).toBeUndefined();
  });
  it("accepts only the repo's own BNPL files as static media", () => {
    const f = readFinish({ layers: [{ kind: "image", media: { src: "static", url: "/brand/bnpl/tamara-icon.png" } }] }, 10);
    expect(f.layers[0].media).toEqual({ src: "static", url: "/brand/bnpl/tamara-icon.png" });
  });
});

describe("voice-over placement", () => {
  it("places lines one after another from the start, without overlap", () => {
    const at = placeLines([{ at: null, durationSec: 2 }, { at: null, durationSec: 3 }], [], 20);
    expect(at[0]).toBeCloseTo(AD_FINISH.leadSec);
    expect(at[1]).toBeGreaterThanOrEqual(at[0] + 2 + AD_FINISH.gapSec - 1e-9);
  });
  it("starts a line on the next cut when it comes soon", () => {
    const at = placeLines([{ at: null, durationSec: 2 }, { at: null, durationSec: 2 }], [3], 20);
    expect(at[1]).toBe(3);
  });
  it("keeps a line's own time and keeps the last one inside the ad", () => {
    const at = placeLines([{ at: 5, durationSec: 2 }, { at: null, durationSec: 6 }], [], 10);
    expect(at[0]).toBe(5);
    expect(at[1] + 6).toBeLessThanOrEqual(10 + 1e-9);
  });
  it("merges spans of voice that nearly touch", () => {
    expect(voiceSpans([{ at: 0, durationSec: 1 }, { at: 1.2, durationSec: 1 }, { at: 5, durationSec: 1 }])).toEqual([{ from: 0, to: 2.2 }, { from: 5, to: 6 }]);
  });
});

describe("ducking plan", () => {
  it("dips the music under the voice and brings it back", () => {
    const p = duckPlan([{ from: 2, to: 4 }], 10, { bed: 0.4, duck: 0.1, attack: 0.2, release: 0.5 });
    const at = (t: number) => p.filter((x) => x.t <= t + 1e-9).at(-1)!.g;
    expect(at(1)).toBe(0.4);
    expect(at(3)).toBe(0.1);
    expect(at(9)).toBe(0.4);
    expect(p.at(-1)!.t).toBe(10);
    for (let i = 1; i < p.length; i++) expect(p[i].t).toBeGreaterThanOrEqual(p[i - 1].t);
  });
  it("stays down between two close stretches", () => {
    const p = duckPlan([{ from: 2, to: 4 }, { from: 4.3, to: 6 }], 10, { bed: 0.4, duck: 0.1, attack: 0.2, release: 0.5 });
    expect(p.filter((x) => x.t > 4 && x.t < 4.3).every((x) => x.g === 0.1)).toBe(true);
  });
});

describe("layer motion", () => {
  it("is hidden outside its time and full once landed", () => {
    expect(layerPose(layer({}), 0.5).visible).toBe(false);
    const p = layerPose(layer({}), 2);
    expect(p).toMatchObject({ visible: true, alpha: 1, scale: 1 });
  });
  it("pops with an overshoot", () => {
    const l = layer({ enter: "pop" });
    const peak = Math.max(...Array.from({ length: 50 }, (_, i) => layerPose(l, 1 + (i / 50) * AD_FINISH.enterSec).scale));
    expect(peak).toBeGreaterThan(1.02);
  });
  it("slides and drops in from off its place", () => {
    expect(layerPose(layer({ enter: "slide" }), 1.01).dx).toBeGreaterThan(0.2);
    expect(layerPose(layer({ enter: "drop" }), 1.01).dy).toBeLessThan(-0.2);
  });
  it("glints in sweeps after landing", () => {
    expect(glintAt(layer({ glint: true }), 1.2)).toBeNull();
    expect(glintAt(layer({ glint: true }), 1 + AD_FINISH.enterSec + 0.5)).not.toBeNull();
    expect(glintAt(layer({ glint: false }), 3)).toBeNull();
  });
});

describe("end card", () => {
  it("stacks logo, price, BNPL and contact top to bottom, centred", () => {
    const l = endCardLayout(9 / 16, ["contact", "logo", "bnpl", "price"]);
    expect(l.logo.y).toBeLessThan(l.price.y);
    expect(l.price.y).toBeLessThan(l.bnpl.y);
    expect(l.bnpl.y).toBeLessThan(l.contact.y);
    expect(l.logo.x).toBe(0.5);
    expect(l.logo.delay).toBe(0);
    expect(l.contact.delay).toBeGreaterThan(l.bnpl.delay);
    expect(l.logo.y).toBeGreaterThan(0);
    expect(l.contact.y).toBeLessThan(1);
  });
  it("blurs only in its last seconds", () => {
    const f = { ...EMPTY_FINISH, endCard: { on: true, seconds: 3 } };
    expect(endCardAmount(f, 5, 10)).toBe(0);
    expect(endCardAmount(f, 9.9, 10)).toBe(1);
    expect(endCardAmount(EMPTY_FINISH, 9.9, 10)).toBe(0);
  });
});

describe("sound touches", () => {
  it("whooshes on cuts, pops on entrances, glints once, and only what was ticked", () => {
    const f = { sfx: { on: true, whoosh: true, pop: true, glint: false, volume: 1 }, layers: [layer({ glint: true })] };
    const c = sfxCues(f, [0, 3, 6], 10);
    expect(c.filter((x) => x.id === "whoosh").map((x) => x.t)).toEqual([2.85, 5.85]);
    expect(c.filter((x) => x.id === "pop")).toHaveLength(1);
    expect(c.some((x) => x.id === "glint")).toBe(false);
    expect(sfxCues({ ...f, sfx: { ...f.sfx, on: false } }, [3], 10)).toEqual([]);
  });
});

describe("loudness", () => {
  it("reads a full-scale 997 Hz sine at about -3 LUFS (the standard's own check)", () => {
    const rate = 48_000;
    const x = new Float32Array(rate * 3).map((_, i) => Math.sin((2 * Math.PI * 997 * i) / rate));
    expect(integratedLufs([x], rate)).toBeCloseTo(-3.01, 0);
  });
  it("brings a mix to -14 LUFS but never past the -1 dB ceiling", () => {
    expect(20 * Math.log10(loudnessGain(-20, 0.1))).toBeCloseTo(6, 5);
    expect(loudnessGain(-30, 0.9)).toBeCloseTo(Math.pow(10, -1 / 20) / 0.9, 5);
    expect(loudnessGain(-Infinity, 0)).toBe(1);
  });
});

describe("price badge", () => {
  it("writes the price and the old one as typed", () => {
    expect(priceWords({ price: "99", oldPrice: "149", currency: "SAR" })).toEqual({ now: "99 SAR", was: "149 SAR" });
    expect(priceWords({ price: "99" })).toEqual({ now: "99", was: "" });
  });
});
