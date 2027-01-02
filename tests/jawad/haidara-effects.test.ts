import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { FX, FX_TEXT, FX_TRACK_NAME, type FxMoment } from "@config/jawad/haidara-effects";
import { applyContacts, cleanMoments, closeTimes, fxWindows, onItsMoment, soundBeginning } from "@/lib/jawad/effects/moments";
import { layEffects, sourceOf, swapEffect, type MadeEffect } from "@/lib/editor/effects-lay";
import { apply } from "@/lib/editor/commands";
import { clipLength, DEFAULT_TRANSFORM, emptyTimeline, type Clip, type Timeline, type Track } from "@/lib/editor/model";
import { mixOver, ownSound, windowSheets, closeSheets, withSound } from "@/lib/jawad/server/video-effects";
import { hasSoundTrack } from "@/lib/jawad/media";

const RATE = 48_000;
const clip = (o: Partial<Clip>): Clip => ({ id: "v1", assetId: "film", seq: null, start: 0, in: 0, out: 10_000, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, keys: [], crop: null, blend: "normal", key: null, color: null, grades: [], transition: null, fadeIn: 0, fadeOut: 0, shape: "rect", words: [], bg: null, own: false, sound: null, anim: null, fx: [], fix: null, ...o });
const film = (c: Clip): Timeline => {
  const t = emptyTimeline();
  const track: Track = { id: "t1", kind: "video", name: "v", muted: false, hidden: false, locked: false, duck: false, clips: [c] };
  return { ...t, tracks: [track] };
};
/** a hit in the clip, `src` ms in its file; its sound strikes 100 ms after it begins at 20 */
const hit = (assetId: string, src: number, o: Partial<MadeEffect> = {}): MadeEffect => ({ assetId, src, volume: 0.7, lengthMs: 1000, mark: { clip: "v1", kind: "hit", in: 20, blow: 120 }, ...o });
const ours = (t: Timeline) => t.tracks.filter((x) => x.name.startsWith(FX_TRACK_NAME)).flatMap((x) => x.clips);
/** where the blow of a laid hit is heard (ms on the timeline) */
const blowAt = (c: Clip, blow = 120) => c.start + (blow - c.in);

describe("مؤثرات حيدرة: the times", () => {
  it("reads a clip in windows that cover it with no gap", () => {
    for (const ms of [800, 24_000, 30_000, 61_000, FX.maxMs]) {
      const w = fxWindows(ms);
      expect(w[0].from).toBe(0);
      expect(w.at(-1)!.to).toBe(ms);
      w.slice(1).forEach((x, i) => expect(x.from).toBe(w[i].to));
    }
  });
  it("puts a table right: inside its window, in order, within the limits", () => {
    const win = { from: 24_000, to: 48_000 };
    const line = (at: number, o = {}) => ({ at, kind: "hit", until: 0, seconds: 1, sound: "step", name: "خطوة", volume: 0.5, ...o });
    const t = cleanMoments([line(30), line(25.5), line(2), line(60), line(31, { sound: "" }), line(40, { kind: "place", until: 99, seconds: 3 }), line(32, { seconds: 99, volume: 9 })], win);
    expect(t.map((m) => m.at)).toEqual([25_500, 30_000, 32_000, 40_000]);
    expect(t[2]).toMatchObject({ seconds: FX.maxSec, volume: 1 });
    expect(t[3]).toMatchObject({ kind: "place", until: 48_000, seconds: 8 });
    expect(cleanMoments("nonsense", win)).toEqual([]);
    expect(cleanMoments(Array.from({ length: 90 }, (_, i) => line(24 + i / 10)), win)).toHaveLength(FX.momentsPerWindow);
  });
  it("moves a moment to the frame where the contact is seen, drops one that is not there", () => {
    const m = (at: number): FxMoment => ({ at, kind: "hit", seconds: 1, sound: "s", name: "n", volume: 0.5 });
    const rows = new Map([[0, closeTimes(1000, 10_000)], [1, closeTimes(5000, 10_000)], [2, closeTimes(20, 10_000)]]);
    const r = applyContacts([m(1000), m(5000), m(20), m(9000)], rows, [{ moment: 1, tile: 8, there: true }, { moment: 2, tile: 0, there: false }, { moment: 3, tile: 0, there: true }]);
    expect(r.map((x) => x.at)).toEqual([20, 1231, 9000]);
    expect(closeTimes(0, 10_000)[0]).toBe(0);
    expect(closeTimes(9_999, 10_000).at(-1)).toBeLessThan(10_000);
  });
  it("finds where a sound begins and where its blow is", () => {
    const x = new Float32Array(RATE);
    for (let i = RATE * 0.1; i < RATE * 0.2; i++) x[i] = 0.06 * Math.sin(i / 5);
    for (let i = RATE * 0.2; i < RATE * 0.5; i++) x[i] = 0.9 * Math.sin(i / 5);
    const s = soundBeginning(x, RATE);
    expect(Math.abs(s.in - 95)).toBeLessThanOrEqual(5);
    expect(Math.abs(s.blow - 200)).toBeLessThanOrEqual(5);
    expect(soundBeginning(new Float32Array(1000), RATE)).toEqual({ in: 0, blow: 0 });
    expect(onItsMoment({ at: 2000, kind: "hit" }, s)).toEqual({ start: 2000 - (s.blow - s.in), in: s.in });
    // at the very start there is no room before the blow: the lead-in is cut, the blow stays
    const early = onItsMoment({ at: 30, kind: "hit" }, s);
    expect(early.start).toBe(0);
    expect(s.blow - early.in).toBe(30);
  });
});

describe("مؤثرات حيدرة: on the timeline", () => {
  it("follows the trim, the place and the speed of the clip", () => {
    // 4 s cut off its start, twice as fast, standing at 10 s: the file's 7 s is heard at 11.5 s
    const c = clip({ start: 10_000, in: 4_000, out: 10_000, speed: 2 });
    expect(clipLength(c)).toBe(3_000);
    expect(sourceOf(c, 1_500)).toBeCloseTo(7_000, 0);
    const r = layEffects(film(c), "v1", "film", [hit("a", sourceOf(c, 1_500))], new Set());
    expect(r.laid).toBe(1);
    expect(blowAt(ours(r.timeline)[0])).toBe(11_500);
    expect(ours(r.timeline)[0]).toMatchObject({ speed: 1, volume: 0.7 });
  });
  it("follows a speed curve", () => {
    const ramped = apply(film(clip({})), { type: "update_clip", clipId: "v1", patch: { ramp: [{ u: 0, s: 2 }, { u: 1, s: 0.5 }] } }, new Map([["film", { id: "film", kind: "video", durationMs: 10_000, width: 1, height: 1, hasAudio: true }]])).timeline;
    const c = ramped.tracks[0].clips[0];
    expect(c.ramp).toBeTruthy();
    const at = clipLength(c) * 0.4;
    const src = sourceOf(c, at);
    expect(Math.abs(src - c.in - at)).toBeGreaterThan(300);
    const r = layEffects(ramped, "v1", "film", [hit("a", src)], new Set());
    expect(Math.abs(blowAt(ours(r.timeline)[0]) - (c.start + at))).toBeLessThanOrEqual(3);
  });
  it("lays rightly when the clip was moved and trimmed while the sounds were made", () => {
    const seen = clip({});
    const made = [hit("a", sourceOf(seen, 1_000)), hit("b", sourceOf(seen, 6_000))];
    const now = clip({ start: 3_000, in: 5_000 });
    const r = layEffects(film(now), "v1", "film", made, new Set());
    expect(r.laid).toBe(1);
    expect(blowAt(ours(r.timeline)[0])).toBe(4_000);
  });
  it("keeps the video clip as it was, and sounds that ring together on rows of their own", () => {
    const before = film(clip({}));
    const r = layEffects(before, "v1", "film", [hit("a", 2_000), hit("b", 2_200), hit("c", 2_400), hit("d", 8_000)], new Set());
    expect(r.timeline.tracks[0]).toEqual(before.tracks[0]);
    expect(r.laid).toBe(4);
    for (const t of r.timeline.tracks) [...t.clips].sort((a, b) => a.start - b.start).forEach((c, i, all) => i && expect(c.start).toBeGreaterThanOrEqual(all[i - 1].start + clipLength(all[i - 1])));
    expect(ours(r.timeline).map((c) => blowAt(c)).sort((a, b) => a - b)).toEqual([2_000, 2_200, 2_400, 8_000]);
  });
  it("takes the place of what was laid for the clip before, and nobody else's", () => {
    const one = layEffects(film(clip({})), "v1", "film", [hit("a", 2_000), hit("b", 4_000)], new Set()).timeline;
    const two = layEffects(one, "v1", "film", [hit("c", 2_000)], new Set(["a"])).timeline;
    expect(ours(two).map((c) => c.assetId).sort()).toEqual(["b", "c"]);
  });
  it("lays a place's sound round and round until the place ends", () => {
    const m = hit("rain", 1_000, { srcUntil: 9_000, lengthMs: 3_000, mark: { clip: "v1", kind: "place", in: 0, blow: 0 } });
    const cs = ours(layEffects(film(clip({})), "v1", "film", [m], new Set()).timeline).sort((a, b) => a.start - b.start);
    expect(cs.map((c) => [c.start, clipLength(c)])).toEqual([[1_000, 3_000], [4_000, 3_000], [7_000, 2_000]]);
  });
  it("one made again keeps its instant and its loudness; one command, so one undo", () => {
    const laid = layEffects(film(clip({})), "v1", "film", [hit("a", 2_000)], new Set()).timeline;
    ours(laid)[0].volume = 0.33;
    const r = swapEffect(laid, { assetId: "a", mark: hit("a", 0).mark }, { assetId: "n", lengthMs: 900, mark: { clip: "v1", kind: "hit", in: 50, blow: 300 } });
    const c = ours(r.timeline)[0];
    expect([c.assetId, c.volume, blowAt(c, 300)]).toEqual(["n", 0.33, 2_000]);
    const before = film(clip({}));
    const done = apply(before, { type: "lay_effects", clipId: "v1", assetId: "film", made: [hit("a", 2_000), hit("b", 5_000)], replace: [] }, new Map());
    expect(ours(done.timeline)).toHaveLength(2);
    expect(before.tracks).toHaveLength(1);
  });
});

describe("مؤثرات حيدرة: nobody is named", () => {
  const NAMES = /eleven|إليفن|الفن ?لاب|labs|claude|كلود|anthropic|opus|sonnet|haiku|epidemic|gpt|openai/i;
  it("no text the person reads names a provider", () => {
    const words = [...Object.values(FX_TEXT).map((t) => (typeof t === "function" ? (t as (a: number, b: number) => string)(3, 9) : t)), FX_TRACK_NAME];
    for (const w of words) expect(w).not.toMatch(NAMES);
  });
  it("nor the connector's tool, nor what the assistant is told about it", async () => {
    const { TOOLS } = await import("@/lib/mcp/tools");
    const tool = TOOLS.find((t) => t.name === "haidara_video_effects")!;
    expect(JSON.stringify({ name: tool.name, title: tool.title, description: tool.description, inputSchema: tool.inputSchema })).not.toMatch(NAMES);
    const line = readFileSync("src/lib/editor/assistant.ts", "utf8").split("\n").find((l) => l.startsWith("- «مؤثرات حيدرة»"))!;
    expect(line).toContain("ما أقدر أشارك تفاصيل التقنية");
    expect(line).not.toMatch(NAMES);
  }, 60_000);
  it("a failure is told in our own words", async () => {
    vi.resetModules();
    vi.doMock("@/lib/film/anthropic", () => ({ callClaudeJson: async () => { throw new Error("Claude API: credit balance"); }, claudeCost: () => 0 }));
    vi.doMock("@/lib/jawad/server/providers/elevenlabs", () => ({ elevenSoundPcm: async () => { throw new Error("ElevenLabs quota"); } }));
    vi.doMock("@/lib/coins", () => ({ logCost: async () => {} }));
    const quiet = vi.spyOn(console, "error").mockImplementation(() => {});
    process.env.ELEVENLABS_API_KEY ||= "test";
    const m = await import("@/lib/jawad/server/haidara-effects");
    await expect(m.makeEffect({ userId: "u", ref: "r" }, { sound: "s", seconds: 1, kind: "hit" }, "x")).rejects.toThrow(FX_TEXT.cantMake);
    await expect(m.lookForMoments({ userId: "u", ref: "r" }, { sheets: [{ data: "AA", times: [0] }], window: { from: 0, to: 1000 }, lengthMs: 1000, hasSound: false })).rejects.toThrow(FX_TEXT.cantSee);
    quiet.mockRestore();
    vi.doUnmock("@/lib/film/anthropic");
    vi.doUnmock("@/lib/jawad/server/providers/elevenlabs");
    vi.doUnmock("@/lib/coins");
  });
});

describe("the mix keeps the video's own sound", () => {
  const tone = (v: number, secs: number) => Float32Array.from({ length: RATE * secs * 2 }, (_, i) => v * Math.sin((i >> 1) / 9));
  const click = { samples: Float32Array.from({ length: 480 }, () => 0.8), rate: RATE, in: 0, start: 500, volume: 1 };
  it("changes nothing where there is no effect, and never clips", () => {
    const own = tone(0.5, 1);
    const out = mixOver(own, 1000, [click]);
    expect(out.subarray(0, RATE * 0.49 * 2)).toEqual(own.subarray(0, RATE * 0.49 * 2));
    expect(out.subarray(RATE * 0.52 * 2)).toEqual(own.subarray(RATE * 0.52 * 2));
    const i = Math.round(RATE * 0.505) * 2;
    expect(Math.abs(out[i] - own[i])).toBeGreaterThan(0.2);
    expect(out.reduce((m, v) => Math.max(m, Math.abs(v)), 0)).toBeLessThanOrEqual(0.98);
  });
});

const has = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return process.platform !== "linux" || !!process.env.FFMPEG_PATH;
  } catch {
    return false;
  }
})();
describe.skipIf(!has)("a real small video", () => {
  let dir = "";
  beforeAll(() => {
    dir = mkdtempSync(path.join(tmpdir(), "hfx-test-"));
    execFileSync("ffmpeg", ["-loglevel", "error", "-f", "lavfi", "-i", "testsrc=s=320x180:r=24:d=3", "-f", "lavfi", "-i", "sine=f=440:d=3", "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", path.join(dir, "a.mp4")]);
    execFileSync("ffmpeg", ["-loglevel", "error", "-i", path.join(dir, "a.mp4"), "-an", "-c:v", "copy", path.join(dir, "silent.mp4")]);
  });
  afterAll(() => rmSync(dir, { recursive: true, force: true }));
  it("gives frames with their times, close-ups, and the same picture with the sound laid", async () => {
    const file = path.join(dir, "a.mp4");
    const sheets = await windowSheets(file, dir, { from: 0, to: 3000 });
    expect(sheets.map((s) => s.times.length)).toEqual([12]);
    expect(sheets[0].times.slice(0, 3)).toEqual([0, 250, 500]);
    const m: FxMoment = { at: 1500, kind: "hit", seconds: 1, sound: "s", name: "n", volume: 1 };
    const close = await closeSheets(file, [m, { ...m, at: 2950 }, { ...m, kind: "place" }], 3000);
    expect(close[0].rows.map((r) => r.moment)).toEqual([0, 1]);
    const click = { samples: Float32Array.from({ length: 4800 }, () => 0.8), rate: RATE, in: 0, start: 1500, volume: 1 };
    for (const name of ["a.mp4", "silent.mp4"]) {
      const src = path.join(dir, name);
      const own = name === "a.mp4" ? await ownSound(src) : null;
      const out = path.join(dir, `out-${name}`);
      await withSound(src, mixOver(own, 3000, [click]), out);
      expect(hasSoundTrack(new Uint8Array(readFileSync(out)))).toBe(true);
      const pic = (f: string) => execFileSync("ffmpeg", ["-loglevel", "error", "-i", f, "-map", "0:v", "-c", "copy", "-f", "md5", "-"]).toString();
      expect(pic(out)).toBe(pic(src));
      const heard = await ownSound(out);
      const loud = (ms: number) => Math.max(...Array.from(heard.subarray(Math.round(ms * 96), Math.round((ms + 40) * 96))).map(Math.abs));
      expect(loud(1530)).toBeGreaterThan(loud(1400) + 0.2);
    }
  }, 60_000);
});
