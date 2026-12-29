import { describe, expect, it } from "vitest";
import { DEFAULT_TRANSFORM, clipEnd, emptyTimeline, NO_SOUND_FX, readTimeline, voiceSpans, type Clip, type Timeline, type Track } from "@/lib/editor/model";
import { isSoundTrack, laySound, type LaidTake, type LaidVoice } from "@/lib/editor/sound-lay";

// «ستوديو الأنمي» · «🎚️ الصوت» on «حيدرة كت»'s timeline: the voices, the places with no speech, the pictures' track silent.

let n = 0;
const clip = (assetId: string, start: number, from: number, to: number, o: Partial<Clip> = {}): Clip => ({
  id: `k${++n}`, assetId, seq: null, start, in: from, out: to, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, keys: [], crop: null, blend: "normal", key: null, color: null, grades: [],
  transition: null, fadeIn: 0, fadeOut: 0, shape: "rect", words: [], bg: null, own: false, sound: null, anim: null, fx: [], fix: null, ...o,
});
const edit = (clips: Clip[], extra: Track[] = []): Timeline => {
  const t = emptyTimeline("16:9");
  t.tracks.find((x) => x.kind === "video")!.clips = clips;
  t.tracks.push(...extra);
  return t;
};
const audio = (id: string, clips: Clip[], o: Partial<Track> = {}): Track => ({ id, kind: "audio", name: id, muted: false, hidden: false, locked: false, clips, ...o }) as Track;
const say = (assetId: string, at: number, long: number, o: Partial<LaidVoice> = {}): LaidVoice => ({ assetId, from: 100, to: 100 + long, at, gain: 1, speed: 1, ...o });
const take = (voices: LaidVoice[], o: Partial<LaidTake> = {}): LaidTake => ({ ambienceId: "amb", voices, room: null, ...o });
const lay = (t: Timeline, takes: Record<string, LaidTake>, silent: string[] = []) => laySound(t, new Map(Object.entries(takes)), (id) => !silent.includes(id))!;
const named = (t: Timeline, name: string) => t.tracks.find((x) => x.name === name);
const at = (t?: Track) => t?.clips.map((c) => [c.assetId, c.start, clipEnd(c)]);

describe("an episode's sound laid on its edit", () => {
  it("voices where they are said, the place under them, the pictures' track silent and its clips as they were", () => {
    const before = edit([clip("v", 0, 0, 10_000)]);
    const { timeline: t, voices, left } = lay(before, { v: take([say("a", 700, 1200), say("b", 3600, 1500, { gain: 0.8, label: "#3b82f6" })]) });
    expect([voices, left]).toEqual([2, 0]);
    expect(at(named(t, "حوار ١"))).toEqual([["a", 700, 1900], ["b", 3600, 5100]]);
    expect(at(named(t, "أجواء بدون كلام"))).toEqual([["amb", 0, 10_000]]);
    const main = t.tracks.find((x) => x.kind === "video")!;
    expect(main.muted).toBe(true);
    expect(main.clips).toEqual(before.tracks.find((x) => x.kind === "video")!.clips);
    expect(named(t, "حوار ١")!.clips[1]).toMatchObject({ volume: 0.8, label: "#3b82f6" });
    // what is saved is read back the same
    const kept = readTimeline(structuredClone(t));
    expect(kept.tracks.map((x) => x.clips)).toEqual(t.tracks.map((x) => x.clips));
    expect(named(kept, "أجواء بدون كلام")!.bed).toBe(true);
  });

  it("a take cut in the edit: a voice goes with its moment, and one whose moment was cut away is left out", () => {
    // 0–3 s, then 6–10 s of the take
    const { timeline: t, left } = lay(edit([clip("v", 0, 0, 3000), clip("v", 3000, 6000, 10_000)]), { v: take([say("a", 700, 1200), say("b", 4000, 1000), say("c", 7000, 1000)]) });
    expect(at(named(t, "حوار ١"))).toEqual([["a", 700, 1900], ["c", 4000, 5000]]);
    expect(at(named(t, "أجواء بدون كلام"))).toEqual([["amb", 0, 3000], ["amb", 3000, 7000]]);
    expect(left).toBe(1);
  });

  it("a voice crosses the cut between two touching parts of one take, and finishes a little over the next shot", () => {
    const t = lay(edit([clip("v", 0, 0, 3000), clip("v", 3000, 3000, 5000), clip("w", 5000, 0, 4000)]), { v: take([say("a", 2500, 1200), say("b", 4300, 1000)]), w: take([], { ambienceId: null }) }).timeline;
    expect(at(named(t, "حوار ١"))).toEqual([["a", 2500, 3700], ["b", 4300, 5300]]);
    // the two parts are one piece of the place's sound; the next take has nothing taken out: its own sound
    const place = named(t, "أجواء بدون كلام")!;
    expect(at(place)).toEqual([["amb", 0, 5000], ["w", 5000, 9000]]);
    expect(place.clips.map((c) => [c.fadeIn, c.fadeOut])).toEqual([[60, 60], [60, 60]]);
  });

  it("the place's sound keeps the edit's own fades, and ends with a video that came out shorter than asked", () => {
    const t = lay(edit([clip("v", 0, 0, 5000, { fadeIn: 300 }), clip("v", 5000, 5000, 10_000, { volume: 0.5, fadeOut: 900 })]), { v: take([say("a", 500, 900)], { lengthMs: 9500 }) }).timeline;
    expect(at(named(t, "أجواء بدون كلام"))).toEqual([["amb", 0, 5000], ["amb", 5000, 9500]]);
    expect(named(t, "أجواء بدون كلام")!.clips.map((c) => [c.volume, c.fadeIn, c.fadeOut])).toEqual([[1, 300, 0], [0.5, 0, 900]]);
  });

  it("a voice too long for its shot is let go gently", () => {
    const [c] = named(lay(edit([clip("v", 0, 0, 3000), clip("w", 3000, 0, 4000)]), { v: take([say("a", 2000, 3000)]) }).timeline, "حوار ١")!.clips;
    expect([clipEnd(c), c.fadeOut]).toEqual([3700, 120]);
  });

  it("two who speak over each other are on two tracks", () => {
    const t = lay(edit([clip("v", 0, 0, 10_000)]), { v: take([say("a", 1000, 2000), say("b", 2000, 1500), say("c", 4000, 500)]) }).timeline;
    expect(at(named(t, "حوار ١"))).toEqual([["a", 1000, 3000], ["c", 4000, 4500]]);
    expect(at(named(t, "حوار ٢"))).toEqual([["b", 2000, 3500]]);
  });

  it("the place's echo rings over the silence after a voice, never over the next one", () => {
    const room = { ...NO_SOUND_FX, effect: "reverb" as const, mix: 0.18 };
    const t = lay(edit([clip("v", 0, 0, 10_000)]), { v: take([say("a", 1000, 1000, { ring: 500 }), say("b", 2200, 1000, { ring: 500 })], { room }) }).timeline;
    expect(at(named(t, "حوار ١"))).toEqual([["a", 1000, 2200], ["b", 2200, 3700]]);
    expect(named(t, "حوار ١")!.clips.every((c) => c.sound?.effect === "reverb")).toBe(true);
    // no echo: nothing to ring
    expect(at(named(lay(edit([clip("v", 0, 0, 10_000)]), { v: take([say("a", 1000, 1000, { ring: 500 })]) }).timeline, "حوار ١"))).toEqual([["a", 1000, 2000]]);
  });

  it("laid again: only what was laid is replaced; the person's tracks and what they set on ours stay", () => {
    const music = audio("music", [clip("song", 0, 0, 9000)], { duck: true });
    const once = lay(edit([clip("v", 0, 0, 10_000)], [music]), { v: take([say("a", 700, 1200)]) }).timeline;
    named(once, "أجواء بدون كلام")!.muted = true;
    const twice = lay(once, { v: take([say("a", 900, 1200)], { ambienceId: "amb2" }) }).timeline;
    expect(twice.tracks.filter(isSoundTrack)).toHaveLength(2);
    expect(at(named(twice, "حوار ١"))).toEqual([["a", 900, 2100]]);
    expect(named(twice, "أجواء بدون كلام")).toMatchObject({ muted: true, clips: [{ assetId: "amb2" }] });
    expect(twice.tracks.find((x) => x.id === "music")).toEqual(music);
    // ours stand before what the person laid
    expect(twice.tracks.findIndex((x) => x.id === "music")).toBeGreaterThan(twice.tracks.findLastIndex(isSoundTrack));
  });

  it("another clip on the pictures' track keeps its sound, unless the person had silenced the track", () => {
    const clips = [clip("v", 0, 0, 3000), clip("intro", 3000, 0, 2000), clip("still", 5000, 0, 1000)];
    expect(at(named(lay(edit(clips), { v: take([]) }, ["still"]).timeline, "أجواء بدون كلام"))).toEqual([["amb", 0, 3000], ["intro", 3000, 5000]]);
    const quiet = edit(clips);
    quiet.tracks.find((x) => x.kind === "video")!.muted = true;
    expect(at(named(lay(quiet, { v: take([]) }).timeline, "أجواء بدون كلام"))).toEqual([["amb", 0, 3000]]);
  });

  it("a take made with no sound has voices and no place", () => {
    const t = lay(edit([clip("v", 0, 0, 5000)]), { v: take([say("a", 500, 900)], { ambienceId: null, silent: true }) }).timeline;
    expect(named(t, "أجواء بدون كلام")).toBeUndefined();
    expect(at(named(t, "حوار ١"))).toEqual([["a", 500, 1400]]);
  });

  it("music that goes down under speech goes down under the voices, not under the place", () => {
    const t = lay(edit([clip("v", 0, 0, 10_000)]), { v: take([say("a", 1000, 1000)]) }).timeline;
    expect(voiceSpans(t, () => true)).toEqual([[1000, 2000]]);
  });

  it("the takes are not in this edit: said, nothing changed", () => {
    expect(laySound(edit([clip("other", 0, 0, 5000)]), new Map([["v", take([])]]), () => true)).toBeNull();
  });
});
