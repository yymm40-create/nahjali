import { describe, expect, it } from "vitest";
import { actorAt, cameraAt, cleanPlan, isPlanKey, lensToFov, nudgeShot, planKey, PLAN_VIDEO_NOTE, type VideoPlan } from "@config/film-plan";
import { LENGTH_OPTIONS_AR, LONGEST_MODEL, VIDEO_LIMITS_EN, VIDEO_MODELS } from "@config/film";
import { SCREENWRITER_PROMPT, APP_INTEGRATION } from "@config/film-prompts/screenwriter";
import { VIDEO_GENERATOR_FACTS } from "@config/film-prompts/director";
import { pixverseFilmRequest, wanFilmRequest } from "@/lib/film/seedance";
import { AD_REF_VIDEO_PROMPT } from "@config/film-ad";

const raw = {
  summary: "تجربة",
  duration: 10,
  place: { kind: "pitch", width: 68, depth: 105, goal: true },
  actors: [{ mark: "A", id: "CHR-01", name: "محمود", color: "#e5484d", height: 1.7, keys: [{ t: 4, x: 2, y: 0, z: -10, face: 180, pose: "run" }, { t: 0, x: 0, y: 0, z: 0, face: 170, pose: "stand" }] }],
  props: [{ name: "ball", kind: "ball", size: 0.22, keys: [{ t: 0, x: 0, y: 0.11, z: 0 }] }],
  shots: [
    { from: 1, to: 4, name: "wide", keys: [{ t: 1, x: 5, y: 2, z: 5, lx: 0, ly: 1.3, lz: 0, lens: 35 }] },
    { from: 3, to: 99, name: "close", keys: [{ t: 5, x: 1, y: 1.6, z: -8, lx: 2, ly: 1.4, lz: -10, lens: 85 }] },
  ],
} as unknown as VideoPlan;

describe("«📐 تخطيط الفيديو» — the plan", () => {
  it("keys sit beside their generation", () => {
    expect(planKey("GEN-03")).toBe("GEN-03:P");
    expect(isPlanKey("GEN-03:P")).toBe(true);
    expect(isPlanKey("GEN-03:B")).toBe(false);
  });

  it("cleans a plan: keys sorted, shots cover 0 → duration with no gap", () => {
    const p = cleanPlan(raw, 10);
    expect(p.duration).toBe(10);
    expect(p.actors[0].keys.map((k) => k.t)).toEqual([0, 4]);
    expect(p.shots[0].from).toBe(0);
    expect(p.shots[0].to).toBe(3);
    expect(p.shots[1].from).toBe(3);
    expect(p.shots.at(-1)!.to).toBe(10);
  });

  it("samples the characters and the camera (a cut jumps to the next shot)", () => {
    const p = cleanPlan(raw, 10);
    expect(actorAt(p.actors[0], 2).x).toBeCloseTo(1, 5);
    expect(actorAt(p.actors[0], 9).z).toBe(-10);
    expect(cameraAt(p, 2.9).lens).toBe(35);
    expect(cameraAt(p, 3.1).lens).toBe(85);
    expect(lensToFov(50, 16 / 9)).toBeGreaterThan(20);
  });

  it("an empty plan still has one shot", () => {
    const p = cleanPlan({ summary: "", duration: 5, place: { kind: "open", width: 10, depth: 10, goal: false }, features: [], actors: [], props: [], shots: [] }, 5);
    expect(p.shots).toHaveLength(1);
    expect(p.shots[0].to).toBe(5);
  });

  it("the plan video's note is short (PixVerse holds the prompt to 2,048 bytes) and names video 1", () => {
    expect(new TextEncoder().encode(PLAN_VIDEO_NOTE).length).toBeLessThan(260);
    expect(PLAN_VIDEO_NOTE).toContain("<<<video_1>>>");
  });

  it("a plan video never brings the recreate-the-ad instruction", () => {
    const base = { prompt: "x <<<video_1>>>", imageUrls: ["https://a/1.png"], videoUrls: ["https://a/plan.mp4"], durationSec: 10, ratio: "16:9", generateAudio: true, resolution: "480p" as const };
    expect(JSON.stringify(pixverseFilmRequest({ ...base, model: "pixverse-v7", videoKind: "plan" }).input)).not.toContain(AD_REF_VIDEO_PROMPT.slice(0, 30));
    expect(JSON.stringify(wanFilmRequest({ ...base, model: "wan-3.0", videoKind: "plan" }).input)).not.toContain(AD_REF_VIDEO_PROMPT.slice(0, 30));
    expect(JSON.stringify(wanFilmRequest({ ...base, model: "wan-3.0" }).input)).toContain(AD_REF_VIDEO_PROMPT.slice(0, 30));
  });
});

describe("the assistants read the generators' limits from VIDEO_MODELS", () => {
  it("the length question offers the longest generator (PixVerse V7's minute today)", () => {
    expect(LONGEST_MODEL).toBe("pixverse-v7");
    expect(LENGTH_OPTIONS_AR[0]).toContain("٦٠");
    expect(LENGTH_OPTIONS_AR[0]).toContain(VIDEO_MODELS["pixverse-v7"].label);
    expect(LENGTH_OPTIONS_AR.at(-1)).toContain("قسّمها");
    expect(APP_INTEGRATION + SCREENWRITER_PROMPT).toContain(LENGTH_OPTIONS_AR[0]);
    expect(APP_INTEGRATION).not.toContain("كل توليد ٣٠ ثانية كاملة (Seedance 2.5)»");
  });

  it("the director's facts list every offered generator with its real length", () => {
    for (const m of ["seedance-2.5", "seedance-2.0", "wan-3.0", "happy-wan", "pixverse-v7"] as const) {
      expect(VIDEO_LIMITS_EN).toContain(`up to ${VIDEO_MODELS[m].maxSeconds} s`);
      expect(VIDEO_GENERATOR_FACTS).toContain(VIDEO_MODELS[m].label);
    }
  });
});

describe("«تعديل سريع»: free quick changes of a shot", () => {
  const p = cleanPlan(raw, 10);
  it("closer brings the camera nearer its subject, wider shortens the lens", () => {
    const k = p.shots[1].keys[0];
    const d0 = Math.hypot(k.x - k.lx, k.y - k.ly, k.z - k.lz);
    const k2 = nudgeShot(p, 1, "closer").shots[1].keys[0];
    expect(Math.hypot(k2.x - k2.lx, k2.y - k2.ly, k2.z - k2.lz)).toBeLessThan(d0);
    expect(nudgeShot(p, 1, "wider").shots[1].keys[0].lens).toBeLessThan(k.lens);
    expect(p.shots[1].keys[0]).toEqual(k); // the old plan is untouched
  });
  it("longer moves the cut and keeps the shots touching", () => {
    const q = nudgeShot(p, 0, "longer");
    expect(q.shots[0].to).toBe(3.5);
    expect(q.shots[1].from).toBe(3.5);
    expect(q.shots.at(-1)!.to).toBe(10);
  });
});

describe("the planner is an artist of the scene", () => {
  it("his prompts start from the artist and ask for every detail and a varied camera", async () => {
    const { PLAN_SYSTEM, PLAN_EDIT_SYSTEM, PLAN_ARTIST } = await import("@config/film-plan");
    expect(PLAN_SYSTEM.startsWith(PLAN_ARTIST)).toBe(true);
    expect(PLAN_EDIT_SYSTEM.startsWith(PLAN_ARTIST)).toBe(true);
    expect(PLAN_SYSTEM).toContain("trench");
    expect(PLAN_SYSTEM).toContain("cubes");
    expect(PLAN_SYSTEM).toContain("Vary size");
    expect(PLAN_SYSTEM).toContain("# F - FORMAT");
    expect(PLAN_EDIT_SYSTEM).toContain("EDIT REQUEST");
  });
  it("cleans the set's features and keeps a rider mounted; an old plan without them still cleans", () => {
    const p = cleanPlan({ ...raw, features: [{ kind: "trench", name: "الخندق", x: 0, z: -15, width: 5, depth: 300, height: 3, rot: 0 }, { kind: "spaceship", name: "?", x: 0, z: 0, width: 1, depth: 1, height: 1, rot: 0 }], actors: [{ ...raw.actors[0], mounted: true }] } as unknown as VideoPlan, 10);
    expect(p.features.map((f) => f.kind)).toEqual(["trench", "box"]);
    expect(p.features[0].depth).toBe(300);
    expect(p.actors[0].mounted).toBe(true);
    expect(cleanPlan(raw, 10).features).toEqual([]);
  });
});

describe("each named character in his own colour, told to the generator", () => {
  it("the legend names the colours, skips nameless extras and stays short", async () => {
    const { planLegendNote } = await import("@config/film-plan");
    const p = cleanPlan({ ...raw, actors: [{ ...raw.actors[0], name: "الإمام علي" }, { ...raw.actors[0], mark: "·", id: "", name: "جالس", color: "#3e63dd" }, { ...raw.actors[0], mark: "C", id: "", name: "حارس", color: "#f5d90a" }] } as unknown as VideoPlan, 10);
    const line = planLegendNote(p);
    expect(line).toContain("red capsule = الإمام علي");
    expect(line).not.toContain("جالس");
    expect(line).not.toContain("حارس"); // a letter without a sheet is not a main character
    expect(new TextEncoder().encode(PLAN_VIDEO_NOTE + line).length).toBeLessThan(420);
  });
});

describe("the mannequin: joints, contact and holy figures", async () => {
  const { Puppet, LIMITS } = await import("@/components/film/mannequin");
  const { isPlainActor, planLegendNote, PLAN_POSES } = await import("@config/film-plan");
  const man = (keys: [number, number, string][], o = {}) => ({ mark: "A", id: "CHR-01", name: "محمود", color: "#e5484d", height: 1.8, mounted: false, plain: false, keys: keys.map(([t, z, pose]) => ({ t, x: 0, y: 0, z, face: 0, pose })), ...o }) as unknown as VideoPlan["actors"][0];
  const y = (p: InstanceType<typeof Puppet>, b: string) => p.bones[b].matrixWorld.elements[13];

  it("every pose keeps each joint inside human limits and nobody sinks into the ground", () => {
    const lim = [...LIMITS.spine, ...LIMITS.neck, ...LIMITS.arm, ...LIMITS.arm, ...LIMITS.leg, ...LIMITS.leg];
    for (const pose of PLAN_POSES) {
      const p = new Puppet(man([[0, 0, "stand"], [1.5, 0, pose], [3, 0, "stand"]]), 3);
      const bad: string[] = [];
      for (let t = 0; t <= 3; t += 0.05) {
        p.pose(t);
        p.angles.slice(3).forEach((a, i) => { if (!(a >= lim[i][0] && a <= lim[i][1])) bad.push(`joint ${i} = ${a} at ${t}`); });
        for (const b of Object.keys(p.bones)) if (!(y(p, b) > 0)) bad.push(`${b} under the ground at ${t}`);
      }
      expect(bad, pose).toEqual([]);
    }
  });
  it("a walking foot on the ground stays where it is", () => {
    const p = new Puppet(man([[0, 0, "walk"], [6, 8.4, "walk"]]), 6);
    let slide = 0, n = 0, last: number[] | null = null;
    for (let t = 2; t < 4; t += 1 / 60) {
      p.pose(t);
      const f = ["footL", "footR"].map((b) => p.bones[b].matrixWorld.elements), i = f[0][13] < f[1][13] ? 0 : 1;
      if (last && last[0] === i) { slide += Math.abs(f[i][14] - last[1]) * 60; n++; }
      last = [i, f[i][14]];
    }
    expect(slide / n).toBeLessThan(0.35); // he moves at 2 m/s there
  });
  it("a kick's foot is in front, by the ground, at the key's second", () => {
    const p = new Puppet(man([[0, 0, "stand"], [2, 0, "kick"], [4, 0, "stand"]]), 4);
    p.pose(2);
    expect(p.bones.toeR.matrixWorld.elements[14]).toBeGreaterThan(0.3);
    expect(y(p, "toeR")).toBeLessThan(0.3);
  });
  it("holy figures and plans saved before the mannequins stay capsules, and the legend says so", () => {
    expect(isPlainActor({ name: "الإِمام علي", plain: false })).toBe(true);
    expect(isPlainActor({ name: "عبد الرسول", plain: false })).toBe(false);
    expect(isPlainActor({ name: "محمود" })).toBe(true);
    const p = cleanPlan({ ...raw, actors: [{ ...raw.actors[0], plain: false }, { ...raw.actors[0], name: "الإمام علي", color: "#3e63dd", plain: false }] } as unknown as VideoPlan, 10);
    expect(planLegendNote(p)).toBe(" Who is who: red mannequin = محمود; blue capsule = الإمام علي.");
  });
});
