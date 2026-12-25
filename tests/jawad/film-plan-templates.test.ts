import { beforeEach, describe, expect, it, vi } from "vitest";
import { actorPath, cameraAt, cleanPlan, isPlainActor, lensToFov, propAt, type VideoPlan } from "@config/film-plan";
import { buildTemplate, PLAN_TEMPLATES, placeKindOf, planCast, templateBlock, templateOf, type PlanTemplate } from "@config/film-plan-templates";

// «📚 لقطات جاهزة»: ten ready plans for «📐 تخطيط الفيديو», built from the generation's own characters, length and ratio.
const h = vi.hoisted(() => ({ rows: [] as Record<string, unknown>[], claude: vi.fn(), job: vi.fn() }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => {
      const tests: ((r: Record<string, unknown>) => boolean)[] = [];
      let patch: Record<string, unknown> | null = null;
      const q = {
        insert: (r: Record<string, unknown>) => { h.rows.push(structuredClone(r)); return Promise.resolve({ error: null }); },
        update: (p: Record<string, unknown>) => { patch = p; return q; },
        eq: (k: string, v: unknown) => { tests.push((r) => r[k] === v); return q; },
        in: (k: string, v: unknown[]) => { tests.push((r) => v.includes(r[k])); return q; },
        then: (ok: (v: unknown) => unknown) => { if (patch) for (const r of h.rows) if (tests.every((t) => t(r))) Object.assign(r, patch); return Promise.resolve({ error: null }).then(ok); },
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/storage", () => ({ storage: {} }));
vi.mock("@/lib/film/anthropic", () => ({ callClaudeJson: h.claude, claudeCost: () => 0, totalTokens: () => 0 }));
vi.mock("@/lib/film/usage", () => ({ startJob: h.job, succeedJob: h.job, failJob: h.job }));

const people = (n: number) => ["محمود", "جاسم", "علي", "حسن", "سعيد", "ماجد", "فهد", "كاظم"].slice(0, n).map((name, i) => ({ id: `CHR-0${i + 1}`, name }));
const DURATIONS = [5, 12, 30];
const RATIOS = ["16:9", "9:16"];

/** Every template for 1–6 characters (where it holds them), three lengths, both ratios and every place it suits. */
function each(f: (plan: VideoPlan, label: string, t: PlanTemplate, D: number, ratio: string, n: number) => void) {
  for (const t of PLAN_TEMPLATES as readonly PlanTemplate[]) for (let n = Math.max(1, t.min); n <= Math.min(6, t.max); n++) for (const D of DURATIONS) for (const ratio of RATIOS) for (const place of t.places)
    f(buildTemplate(t, { cast: planCast(people(n)), duration: D, ratio, place }), `${t.id} n${n} ${D}s ${ratio} ${place}`, t, D, ratio, n);
}
/** Where a point falls in the picture: −1…1 across and up, or null behind the camera. */
function inPicture(plan: VideoPlan, t: number, ratio: string, p: [number, number, number]) {
  const c = cameraAt(plan, t), [a, b] = ratio.split(":").map(Number), aspect = a / b;
  const f = [c.lx - c.x, c.ly - c.y, c.lz - c.z], fl = Math.hypot(...f), F = f.map((v) => v / fl);
  const rl = Math.hypot(F[0], F[2]), R = [-F[2] / rl, 0, F[0] / rl], U = [R[1] * F[2] - R[2] * F[1], R[2] * F[0] - R[0] * F[2], R[0] * F[1] - R[1] * F[0]];
  const d = [p[0] - c.x, p[1] - c.y, p[2] - c.z], dot = (q: number[]) => d[0] * q[0] + d[1] * q[1] + d[2] * q[2];
  const z = dot(F), v = Math.tan((lensToFov(c.lens, aspect) * Math.PI) / 360);
  return z <= 0.05 ? null : { x: dot(R) / z / (v * aspect), y: dot(U) / z / v };
}
const seen = (q: ReturnType<typeof inPicture>) => !!q && Math.abs(q.x) <= 1 && Math.abs(q.y) <= 1;

describe("«📚 لقطات جاهزة» — the ten templates", () => {
  it("ten, each with its name, its line, its characters and a place", () => {
    expect(PLAN_TEMPLATES.map((t) => t.name)).toEqual(["الكشف بالرافعة", "الدخول من الخلف", "حوار بين اثنين", "الدوران حول البطل", "انسرت على الشيء", "المشي مع البطل", "من فوق", "المواجهة", "الضربة", "الخطيب والحضور"]);
    for (const t of PLAN_TEMPLATES as readonly PlanTemplate[]) {
      expect(t.use.length).toBeGreaterThan(20);
      expect(t.use + t.name).not.toContain("وايد");
      expect(t.min).toBeLessThanOrEqual(t.max);
      expect(t.places.length).toBeGreaterThan(0);
    }
  });

  it("each is a plan the cleaner leaves as it is, its shots covering 0 → the length", () => {
    each((p, at, _t, D, _r, n) => {
      expect(cleanPlan(p, D), at).toEqual(p);
      expect(p.actors, at).toHaveLength(n);
      expect(p.shots[0].from, at).toBe(0);
      expect(p.shots.at(-1)!.to, at).toBe(D);
      p.shots.forEach((s, i) => {
        if (i) expect(s.from, at).toBe(p.shots[i - 1].to);
        expect(s.to - s.from, at).toBeGreaterThan(0.6);
        for (const k of s.keys) { expect(k.t, at).toBeGreaterThanOrEqual(s.from - 0.002); expect(k.t, at).toBeLessThanOrEqual(s.to + 0.002); }
      });
    });
  });

  it("nobody leaves the place, stands inside another, or moves faster than a person runs", () => {
    each((p, at, _t, D) => {
      for (let t = 0; t <= D; t += D / 40) {
        const where = p.actors.map((a) => actorPath(a, t));
        // (one expectation a moment: thousands of plans are checked)
        const out = where.some((a) => Math.abs(a.x) > p.place.width / 2 || Math.abs(a.z) > p.place.depth / 2);
        const near = Math.min(9, ...where.flatMap((a, i) => where.slice(i + 1).map((b) => Math.hypot(a.x - b.x, a.z - b.z))));
        if (out || near <= 0.6) expect.fail(`${at} t${t.toFixed(1)}: ${out ? "outside the place" : `${near.toFixed(2)} m apart`}`);
      }
      for (const a of p.actors) a.keys.slice(1).forEach((k, i) => { const o = a.keys[i]; expect(Math.hypot(k.x - o.x, k.z - o.z) / Math.max(0.01, k.t - o.t), at).toBeLessThan(6.5); });
    });
  });

  it("the camera stays out of the people and inside a room's walls, and always has someone, the object or the crowd in the picture", () => {
    each((p, at, _t, D, ratio) => {
      for (const s of p.shots) for (let i = 0; i <= 8; i++) {
        const t = Math.min(s.to - 0.01, s.from + ((s.to - s.from) * i) / 8), c = cameraAt(p, t), when = `${at} t${t.toFixed(2)} ${s.name}`;
        for (const a of p.actors) { const k = actorPath(a, t); if (c.y < 2) expect(Math.hypot(k.x - c.x, k.z - c.z), when).toBeGreaterThan(0.5); }
        if (p.place.kind === "room" || p.place.kind === "hall") { expect(Math.abs(c.x), when).toBeLessThan(p.place.width / 2); expect(c.z, when).toBeGreaterThan(-p.place.depth / 2); expect(c.y, when).toBeLessThan(p.place.kind === "room" ? 3 : 8); }
        const points = [...p.actors.flatMap((a) => { const k = actorPath(a, t); return [1.55, 0.9].map((y) => [k.x, k.y + y, k.z] as [number, number, number]); }), ...p.props.map((o) => { const k = propAt(o, t); return [k.x, k.y, k.z] as [number, number, number]; }), ...p.features.filter((f) => f.kind === "crowd").map((f) => [f.x, 0.6, f.z] as [number, number, number])];
        expect(points.some((q) => seen(inPicture(p, t, ratio, q))), when).toBe(true);
      }
    });
  });

  it("the hero himself stays in the picture all through the shots that follow him", () => {
    const FOLLOWS: Record<string, (shot: string) => boolean> = { enter_behind: () => true, orbit: () => true, walk_with: () => true, top_down: () => true, crane_reveal: () => true, strike: (s) => /الركضة|وجهه|فرحة|نبتعد/.test(s), speaker: (s) => /الخطيب|الحضور/.test(s) && !/وجوه/.test(s) };
    each((p, at, t, _D, ratio) => {
      for (const s of p.shots) if (FOLLOWS[t.id]?.(s.name)) for (let i = 0; i <= 12; i++) {
        const sec = Math.min(s.to - 0.01, s.from + ((s.to - s.from) * i) / 12), k = actorPath(p.actors[0], sec);
        if (![1.55, 1.2].some((y) => seen(inPicture(p, sec, ratio, [k.x, k.y + y, k.z])))) expect.fail(`${at} t${sec.toFixed(2)} ${s.name}`);
      }
    });
  });

  it("two shots in a row differ in size or angle", () => {
    each((p, at) => {
      p.shots.slice(1).forEach((s, i) => {
        const a = p.shots[i].keys.at(-1)!, b = s.keys[0];
        const size = (k: typeof a) => Math.hypot(k.x - k.lx, k.y - k.ly, k.z - k.lz) / k.lens, az = (k: typeof a) => (Math.atan2(k.x - k.lx, k.z - k.lz) * 180) / Math.PI;
        const turn = Math.abs(((az(a) - az(b) + 540) % 360) - 180), ratio = Math.max(size(a), size(b)) / Math.min(size(a), size(b));
        expect(turn > 25 || ratio > 1.35, `${at} cut ${i + 1}: ${turn.toFixed(0)}° ×${ratio.toFixed(2)}`).toBe(true);
      });
    });
  });

  it("the reveal hides the others at first and shows them all at the end", () => {
    for (const ratio of RATIOS) for (const n of [2, 4, 6]) {
      const p = buildTemplate(templateOf("crane_reveal")!, { cast: planCast(people(n)), duration: 10, ratio });
      for (const a of p.actors.slice(1)) {
        expect(seen(inPicture(p, 0, ratio, [a.keys[0].x, 1.7, a.keys[0].z])), `${ratio} n${n}`).toBe(false);
        expect(seen(inPicture(p, 9.9, ratio, [a.keys[0].x, 1, a.keys[0].z])), `${ratio} n${n}`).toBe(true);
      }
    }
  });

  it("the ball is where the foot lands at the kick's own second", () => {
    for (const D of DURATIONS) {
      const p = buildTemplate(templateOf("strike")!, { cast: planCast(people(1)), duration: D, ratio: "16:9" });
      const kick = p.actors[0].keys.find((k) => k.pose === "kick")!, ball = propAt(p.props[0], kick.t);
      expect(ball.z - kick.z).toBeCloseTo(0.55, 2);
      expect(ball.y).toBeCloseTo(0.15, 2);
      expect(kick.t).toBeGreaterThan(0.7);
      expect(cameraAt(p, kick.t).ly).toBeLessThan(0.6); // the close shot by the ground is the one running then
    }
  });

  it("reads the place from its name, puts the picked hero first, and refuses a place that does not suit", () => {
    expect(placeKindOf("ملعب الحي")).toBe("pitch");
    expect(placeKindOf("مسجد القرية")).toBe("hall");
    expect(placeKindOf("كوكب بعيد")).toBeNull();
    const t = templateOf("orbit")!, shot = { cast: planCast(people(3)), duration: 8, ratio: "9:16" };
    expect(buildTemplate(t, { ...shot, placeName: "شارع السوق" }).place.kind).toBe("street");
    expect(buildTemplate(t, { ...shot, placeName: "شارع السوق", place: "room" }).place.kind).toBe("room");
    expect(buildTemplate(templateOf("top_down")!, { ...shot, place: "room" }).place.kind).toBe("open");
    const p = buildTemplate(t, { ...shot, hero: "CHR-03" });
    expect(p.actors[0]).toMatchObject({ id: "CHR-03", mark: "C", color: planCast(people(3))[2].color });
    expect(p.actors.every((a) => !isPlainActor(a))).toBe(true);
  });

  it("says why a template does not suit the characters; a holy figure's shot is the director's", () => {
    const talk = templateOf("dialogue")!, orbit = templateOf("orbit")!;
    expect(templateBlock(talk, people(1))).toContain("يحتاج");
    expect(templateBlock(orbit, people(6))).toContain("لين");
    expect(templateBlock(orbit, [])).toBeTruthy();
    expect(templateBlock(orbit, [{ name: "الإمام علي" }])).toContain("المخرج");
    expect(templateBlock(orbit, [{ name: "عبد النبي" }])).toBeNull();
  });
});

describe("the server", () => {
  const v = { ref_key: "GEN-02", id: "v1", body: "", data: { duration_sec: 8, ratio: "9:16" } };
  beforeEach(() => { h.rows = []; h.claude.mockClear(); h.job.mockClear(); });

  it("builds the plan itself, saves it where the director's is, and charges nothing", async () => {
    const { templatePlan } = await import("@/lib/film/video-plan");
    h.rows.push({ project_id: "p", kind: "upload", ref_key: "GEN-02:P", status: "approved" }, { project_id: "p", kind: "upload", ref_key: "GEN-03:P", status: "approved" });
    // a plan sent along by a page is not read
    const plan = await templatePlan("p", v, people(2), "ملعب", "", { template: "face_off", hero: "CHR-02", plan: { summary: "x" } } as never);
    expect(h.rows.map((r) => r.status)).toEqual(["rejected", "approved", "generated"]);
    expect(h.rows[2]).toMatchObject({ project_id: "p", kind: "upload", ref_key: "GEN-02:P", version_id: "v1", meta: { plan_for: "GEN-02", template: "face_off" } });
    expect((h.rows[2].meta as { plan: VideoPlan }).plan).toEqual(plan);
    expect(plan).toMatchObject({ duration: 8, place: { kind: "pitch" } });
    expect(plan.actors[0].id).toBe("CHR-02");
    expect(h.claude).not.toHaveBeenCalled();
    expect(h.job).not.toHaveBeenCalled();
  });

  it("refuses an unknown template and a cast that does not fit, leaving the old plan alone", async () => {
    const { templatePlan } = await import("@/lib/film/video-plan");
    h.rows.push({ project_id: "p", kind: "upload", ref_key: "GEN-02:P", status: "approved" });
    await expect(templatePlan("p", v, people(2), "", "", { template: "nope" })).rejects.toThrow("القالب");
    await expect(templatePlan("p", v, people(1), "", "", { template: "dialogue" })).rejects.toThrow("يحتاج");
    expect(h.rows).toHaveLength(1);
    expect(h.rows[0].status).toBe("approved");
  });
});
