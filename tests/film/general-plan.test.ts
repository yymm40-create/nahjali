import { describe, expect, it } from "vitest";
import { cutsTooFast, inFrame, openingAsk, openingCuts, planCutList, planDigest, PLAN_GENERAL_NOTE_SHORT, PLAN_VIDEO_NOTE, planGeneralNote, planMotionNote, PLAN_NEW_LOOK, planPartNoteShort, planWhoNote, shotCast, shotFraming, withPlanNote, type VideoPlan } from "@config/film-plan";
import { buildTemplate, PLAN_TEMPLATES, planCast, templateBlock } from "@config/film-plan-templates";
import { pickStyleRefs, shiftImages, styleRefsLine, withStyleRefs } from "@config/film-style-refs";
import { ANIME_PROMPT_RULES, OPENING_PACE, promptSize } from "@config/film-anime-studio";
import { checkMp3, padMp3 } from "@/lib/jawad/student/audio";
import { padWav, wavSeconds } from "@/lib/film/voice-track";

// The method of the approved HappyWan video (the owner, 28 December 2026: «عممه في صانع الأفلام وستوديو الأنمي»): the
// grey plan gives the camera, the cuts and the paths only; the style comes from pictures; a short shout still goes.

const actor = (mark: string, id: string, name: string, x: number) => ({ mark, id, name, color: "#e5484d", height: 1.7, mounted: false, plain: true, hold: "none", carry: "", keys: [{ t: 0, x, y: 0, z: 0, face: 0, pose: "stand" }] });
const cam = (t: number, z = 6, lens = 35) => ({ t, x: 0, y: 1.6, z, lx: 0, ly: 1.2, lz: 0, lens });
const plan = (over: Partial<VideoPlan> = {}) => ({
  summary: "", duration: 6, look: "general", place: { kind: "open", width: 20, depth: 20, goal: false }, models: [], features: [], props: [],
  actors: [actor("A", "CHR-01", "سالم", 1), actor("B", "CHR-02", "ناصر", -1), actor("·", "", "extra", 0)],
  shots: [{ from: 0, to: 2.4, name: "واسعة", action: "they face each other", keys: [cam(0)] }, { from: 2.4, to: 6, name: "قريبة", action: "SILENCE", keys: [{ ...cam(2.4, 1.2, 85), x: 1, lx: 1, ly: 1.5 }] }],
  ...over,
}) as unknown as VideoPlan;
const chars = (t: string) => t.length;

describe("what the generator is told about the grey plan", () => {
  it("takes only the camera, the cuts and the paths from the person's own recording, and draws the acting new", () => {
    for (const note of [planGeneralNote(), planGeneralNote(true), PLAN_GENERAL_NOTE_SHORT]) {
      expect(note).toContain("<<<video_1>>>");
      expect(note).toMatch(/ONLY (its )?camera path, framing, cut times/);
      expect(note).toMatch(/stiffness, grey/);
      expect(note).not.toMatch(/body movement|mannequin/);
    }
    expect(planGeneralNote(true)).toContain("impact frames");
    expect(planGeneralNote()).not.toContain("impact frames");
  });

  it("says who each grey figure is from the left of the frame, by his picture's number when it goes", () => {
    const p = plan();
    expect(shotCast(p, 0).map((a) => a.name)).toEqual(["ناصر", "سالم"]);
    expect(shotCast(p, 1).map((a) => a.name)).toEqual(["سالم"]);
    expect(planWhoNote(p, 16 / 9, (a) => (a.id === "CHR-01" ? "<<<image_3>>>" : undefined))).toContain("0-2.4 s ناصر, <<<image_3>>>; 2.4-6 s <<<image_3>>>");
    // behind the camera = not in the frame
    expect(inFrame({ ...cam(0), z: -6, lz: -12 }, { x: 0, y: 1, z: 0 }, 16 / 9)).toBeNull();
  });

  it("reads each shot's size and height from its camera", () => {
    const s = plan().shots;
    expect(shotFraming(s[0])).toMatch(/full shot|wide/);
    expect(shotFraming(s[1])).toMatch(/close-up/);
    expect(shotFraming({ ...s[0], keys: [{ ...cam(0), y: 9, z: 1 }] })).toMatch(/top-down/);
  });

  it("adds a fast plan's exact cut list, and only what still fits", () => {
    const o = { plan: plan({ tempo: "opening" }), size: chars, aspect: 16 / 9 };
    const all = withPlanNote("A duel.", { ...o, room: 4000 });
    expect(all.over).toBe(0);
    expect(all.prompt).toContain("CUT LIST");
    expect(all.prompt).toContain("2.4-6 s: ");
    expect(planCutList(o.plan)).toContain("SILENCE");
    // the prompt written on this very plan has the shots already
    expect(withPlanNote("A duel.", { ...o, room: 4000, written: true }).prompt).not.toContain("CUT LIST");
    // (every plan of several shots is listed since 31 December 2026: the generator ran them together) also when written on an earlier version of it
    expect(withPlanNote("A duel.", { ...o, plan: plan(), room: 4000 }).prompt).toContain("CUT LIST");
    expect(withPlanNote("A duel.", { ...o, plan: plan(), room: 4000, stale: true }).prompt).toContain("CUT LIST");
    // little room: the short rule still goes, and nothing passes the limit
    const tight = withPlanNote("A duel.", { ...o, room: 330 });
    expect(tight.prompt).toContain(planPartNoteShort("general").trim());
    expect(tight.prompt.length).toBeLessThanOrEqual(330);
    expect(withPlanNote("x".repeat(300), { ...o, room: 310 }).over).toBeGreaterThan(0);
  });

  it("a 3D plan gives the actions and their real speed, never its look; the person's own recording gets the general rule", () => {
    const real = plan({ look: "mannequin", tempo: "opening", actors: plan().actors.map((a) => ({ ...a, plain: false })) } as Partial<VideoPlan>);
    const o = { plan: real, size: chars, drawn: true, label: (a: { id: string }) => (a.id === "CHR-01" ? "<<<image_3>>>" : undefined) };
    const all = withPlanNote("A match.", { ...o, room: 4000 });
    expect(all.over).toBe(0);
    expect(all.prompt).toContain(planMotionNote(true).trim());
    // who each coloured figure is, with his picture; the others are people too
    expect(all.prompt).toContain("red mannequin = سالم (<<<image_3>>>)");
    expect(all.prompt).toContain("grey mannequins = the other people");
    expect(all.prompt).toContain("CUT LIST");
    expect(withPlanNote("A match.", { ...o, room: 4000, written: true }).prompt).not.toContain("CUT LIST");
    // little room: the short rule, nothing past the limit, and what is too long is said
    const tight = withPlanNote("A match.", { ...o, room: 260 });
    expect(tight.prompt).toContain(PLAN_VIDEO_NOTE.trim());
    expect(tight.prompt.length).toBeLessThanOrEqual(260);
    expect(withPlanNote("x".repeat(200), { ...o, room: 210 }).over).toBeGreaterThan(0);
    for (const note of [planMotionNote(), planMotionNote(true), PLAN_VIDEO_NOTE]) {
      expect(note).toContain("<<<video_1>>>");
      expect(note).toMatch(/real (running )?speed/i);
      expect(note).toMatch(/no mannequins/);
    }
    expect(withPlanNote("p", { plan: null, size: chars, room: 4000 }).prompt).toContain("ROUGH GREY PLAN");
  });

  it("a new plan and a ready template are drawn in 3D", () => {
    expect(PLAN_NEW_LOOK).toBe("mannequin");
    const cast = planCast([{ id: "CHR-01", name: "سالم" }, { id: "CHR-02", name: "ناصر" }]);
    const t = PLAN_TEMPLATES.find((x) => !templateBlock(x, cast))!;
    expect(buildTemplate(t, { cast, duration: 8, ratio: "16:9" }).look).toBe("mannequin");
    // a plan's text says how fast whoever runs goes
    const run = plan({ actors: [{ ...plan().actors[0], keys: [{ t: 0, x: 0, y: 0, z: 0, face: 0, pose: "run" }, { t: 2, x: 0, y: 0, z: 16, face: 0, pose: "run" }] }] } as Partial<VideoPlan>);
    expect(planDigest(run)).toContain("run at 8 m/s");
  });

  it("cuts like an anime opening only as fast as the generator keeps clear", () => {
    expect(openingCuts("happy-wan", 30)).toBeGreaterThan(openingCuts("pixverse-v7", 30));
    const many = { duration: 30, shots: Array.from({ length: 42 }, () => plan().shots[0]) };
    expect(cutsTooFast(many, "pixverse-v7")).toBe(true);
    expect(cutsTooFast(many, "happy-wan")).toBe(false);
    const ask = openingAsk(30, "happy-wan");
    for (const said of ["SILENCE", "IMPACT FRAME", "CLOSE-UP", "about 2 s", "five fingers", "Never invent a shout"]) expect(ask).toContain(said);
    expect(OPENING_PACE).toBe("opening");
    expect(ANIME_PROMPT_RULES).toContain("five fingers");
    expect(ANIME_PROMPT_RULES).toMatch(/split screen/i);
  });
});

describe("«🎨 مراجع الستايل»", () => {
  const list = (["emotion", "frame", "master", "frame", "frame"] as const).map((role, i) => ({ role, id: i }));

  it("puts the real frames first, then the style master, then the emotion master", () => {
    expect(pickStyleRefs(list, 10, "happy-wan").map((x) => x.role)).toEqual(["frame", "frame", "frame", "master", "emotion"]);
    // little room: one frame and the masters before the other frames
    expect(pickStyleRefs(list, 3, "happy-wan").map((x) => x.role)).toEqual(["frame", "master", "emotion"]);
    expect(pickStyleRefs(list, 0, "happy-wan")).toEqual([]);
  });

  it("never sends the emotion master to PixVerse, which drew its blank head", () => {
    expect(pickStyleRefs(list, 10, "pixverse-v7").map((x) => x.role)).not.toContain("emotion");
  });

  it("moves the prompt's own picture numbers and names each picture's part", () => {
    expect(shiftImages("<<<image_1>>> hits <<<image_12>>>, Image 2 behind", 3)).toBe("<<<image_4>>> hits <<<image_15>>>, Image 5 behind");
    const r = withStyleRefs("<<<image_1>>> runs.", ["frame", "master", "emotion"], { room: 4000, size: chars, drawn: true });
    expect(r.used).toBe(3);
    expect(r.prompt).toContain("<<<image_4>>> runs.");
    expect(r.prompt).toMatch(/<<<image_1>>> = real finished frames/);
    expect(styleRefsLine(["emotion"])).toContain("never its blank heads");
    expect(r.prompt).toMatch(/never a split screen/);
  });

  it("leaves the prompt as it was when there is no room, or no style picture", () => {
    expect(withStyleRefs("<<<image_1>>> runs.", ["frame"], { room: 40, size: chars })).toEqual({ prompt: "<<<image_1>>> runs.", used: 0 });
    expect(withStyleRefs("p", [], { room: 4000, size: chars })).toEqual({ prompt: "p", used: 0 });
    // PixVerse counts bytes, not letters
    expect(promptSize("pixverse-v7")("سيف")).toBe(6);
    expect(promptSize("happy-wan")("سيف")).toBe(3);
  });
});

describe("a shout shorter than the generator takes", () => {
  const wav = (sec: number, bits = 16) => {
    const rate = 8000, n = Math.round(sec * rate) * (bits / 8), b = Buffer.alloc(44 + n, 7);
    b.write("RIFF", 0); b.writeUInt32LE(36 + n, 4); b.write("WAVEfmt ", 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22);
    b.writeUInt32LE(rate, 24); b.writeUInt32LE((rate * bits) / 8, 28); b.writeUInt16LE(bits / 8, 32); b.writeUInt16LE(bits, 34); b.write("data", 36); b.writeUInt32LE(n, 40);
    return b;
  };
  it("a WAV gets silence after it, and one long enough stays as it is", () => {
    const short = wav(1.2), out = padWav(short, 3.2);
    expect(wavSeconds(out)).toBeCloseTo(3.2, 1);
    expect(out.subarray(44, short.length).equals(short.subarray(44))).toBe(true);
    expect(out.subarray(short.length).every((x) => x === 0)).toBe(true);
    expect(padWav(wav(1, 8), 2).at(-1)).toBe(128);
    expect(padWav(wav(4), 3.2).equals(wav(4))).toBe(true);
  });
  it("an MP3 gets silent frames of its own kind", () => {
    // MPEG-1 Layer III, 128 kbps, 44.1 kHz: 417 bytes and 1,152 samples a frame
    const frame = Buffer.alloc(417, 0x55);
    frame.set([0xff, 0xfb, 0x90, 0x00]);
    const short = Buffer.concat(Array.from({ length: 46 }, () => frame));
    const out = padMp3(short, 3.15);
    expect(checkMp3(out).seconds).toBeGreaterThanOrEqual(3.1);
    expect(out.subarray(0, short.length).equals(short)).toBe(true);
    expect(padMp3(out, 2).equals(out)).toBe(true);
  });
});
