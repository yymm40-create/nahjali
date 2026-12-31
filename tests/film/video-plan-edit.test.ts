import { beforeEach, describe, expect, it, vi } from "vitest";
import { applyPlanEdit, cleanOrders, cleanPlan, planProblems, withPlanNote, type VideoPlan } from "@config/film-plan";

// The owner, 31 December 2026: «مخطط الفيديو غبي ولا يفهم الأوامر ولا يعرف يفرق بين اللقطات … حيل غبي فالتعديل», «اذا رحت لمشهد
// ثانية وهو يرسم يكنسل رسم التخطيط», «خل فالتعديل من البداية مربوط بكل لقطة نص للتعديل». Claude is a fake: nothing is paid.
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, n: 0, asked: [] as { system: string; text: string }[], replies: [] as unknown[], background: [] as (() => Promise<unknown>)[] }));
vi.mock("@/lib/supabase/admin", async () => ({ createAdminClient: (await import("../helpers/film-db")).filmDb(h) }));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => Promise<unknown>) => void h.background.push(f) }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) } }));
vi.mock("@/lib/film/usage", () => {
  const set = (id: string, v: Row) => Object.assign(h.tables.film_jobs.find((j) => j.id === id)!, v);
  return {
    JOB_STALE_MS: 900_000,
    startJob: async (o: { projectId: string; operation: string; idempotencyKey: string }) => { const job = { id: `j${++h.n}`, project_id: o.projectId, operation: o.operation, idempotency_key: o.idempotencyKey, status: "running", error: null, created_at: new Date().toISOString() }; (h.tables.film_jobs ??= []).push(job); return { job }; },
    succeedJob: async (id: string) => set(id, { status: "succeeded" }),
    failJob: async (id: string, e: Error) => set(id, { status: "failed", error: e.message ?? e }),
  };
});
vi.mock("@/lib/film/anthropic", async (real) => ({ ...(await real<object>()), callClaudeJson: async (o: { system: string; turns: { content: unknown }[] }) => { h.asked.push({ system: o.system, text: JSON.stringify(o.turns[0].content) }); return { data: h.replies.shift(), usage: { input_tokens: 1, output_tokens: 1 } }; } }));
const { makePlan, planJobs, planOf, queuePlan } = await import("@/lib/film/video-plan");

const key = (t: number, x: number, z: number, lens = 35) => ({ t, x, y: 1.6, z, lx: 0, ly: 1.3, lz: 0, lens });
const old = cleanPlan({
  look: "mannequin", summary: "س", duration: 9, place: { kind: "open", width: 20, depth: 20, goal: false }, features: [], props: [],
  actors: [{ mark: "A", id: "CHR-01", name: "سالم", color: "#e5484d", height: 1.8, mounted: false, plain: false, keys: [{ t: 0, x: 0, y: 0, z: 0, face: 0, pose: "stand" }] }],
  shots: [{ from: 0, to: 3, name: "١", action: "سالم waits", keys: [key(0, 0, 9), key(3, 0, 8)] }, { from: 3, to: 6, name: "٢", action: "سالم turns", keys: [key(3, 3, 0), key(6, 3, 1)] }, { from: 6, to: 9, name: "٣", action: "سالم looks up", keys: [key(6, 0, 1, 85)] }],
} as unknown as VideoPlan, 9);
const same = (n: number) => ({ n, from: old.shots[n - 1].from, to: old.shots[n - 1].to, name: "", action: "", keys: [] });
const project = { id: "p" } as Parameters<typeof makePlan>[0], user = { id: "u" };
const source = { ref_key: "EP1-SC01", id: null, body: "سالم يوصل البيت", data: { duration_sec: 9, ratio: "16:9" } };
const run = async () => { for (const f of h.background.splice(0)) await f(); };

beforeEach(() => Object.assign(h, { tables: { film_assets: [{ id: "old", project_id: "p", kind: "upload", ref_key: "EP1-SC01:P", status: "approved", created_at: "2026-01-01", meta: { plan: old, orders: ["- SHOT 1: وسّعها"] } }], film_jobs: [] }, asked: [], replies: [], background: [] }));

describe("an edit written under a shot", () => {
  it("changes that shot only, whatever the reply says of the others", () => {
    const p = applyPlanEdit(old, { shots: [{ ...same(1), keys: [key(0, 9, 9)] }, { ...same(2), keys: [key(3, 1, 0)] }] }, new Set([2]));
    expect(p.shots[0]).toEqual(old.shots[0]);
    expect(p.shots[1].keys).toEqual([key(3, 1, 0)]);
    expect(p.shots[2]).toEqual(old.shots[2]); // left out of the reply, and not lost
  });
  it("splits, deletes and retimes when the orders say so", () => {
    const split = applyPlanEdit(old, { shots: [same(1), { ...same(2), to: 4, keys: [key(3, 3, 0)] }, { n: 0, from: 4, to: 6, name: "جديدة", keys: [key(4, -3, 0)] }, same(3)] }, new Set([2]));
    expect(split.shots.map((s) => s.from)).toEqual([0, 3, 4, 6]);
    const cut = cleanPlan(applyPlanEdit(old, { shots: [{ ...same(1), to: 6 }, same(3)] }), 9);
    expect(cut.shots.map((s) => [s.from, s.to])).toEqual([[0, 6], [6, 9]]);
    expect(cut.shots[0].keys[1].t).toBe(6);
  });
  it("never changes who a person is", () => {
    const p = applyPlanEdit(old, { actors: [{ ...old.actors[0], n: 1, name: "x", plain: true, keys: [{ t: 0, x: 5, y: 0, z: 0, face: 0, pose: "run" }] }] });
    expect(p.actors[0]).toMatchObject({ name: "سالم", plain: false, keys: [{ x: 5, pose: "run" }] });
  });
  it("the orders are read shot by shot", () => {
    expect(cleanOrders([{ shot: 2, text: " قرّب " }, { shot: 9, text: "x" }, { shot: 1, text: " " }], "أسرع", 3)).toEqual([{ shot: 2, text: "قرّب" }, { shot: 0, text: "أسرع" }]);
  });
});

describe("in the background", () => {
  it("answers at once, shows it is being written, and tells the director the story, the shot and the earlier orders", async () => {
    h.replies = [{ said: "قرّبت اللقطة ٢", shots: [same(1), { ...same(2), keys: [key(3, 1, 0)] }, same(3)] }];
    h.replies.push({ said: "قرّبت اللقطة ٢", shots: [] });
    const done = vi.fn(async () => {});
    await queuePlan(project, user, source, [], "", { notes: [{ shot: 2, text: "قرّب من وجهه" }], shot: 2 }, [], done);
    expect((await planJobs("p"))["EP1-SC01"].status).toBe("running");
    await expect(queuePlan(project, user, source, [], "", { note: "x" })).rejects.toThrow(/ينرسم الحين/);
    await run();
    expect(done).toHaveBeenCalled();
    expect(await planJobs("p")).toEqual({});
    for (const said of ["سالم يوصل البيت", "SHOT 2: قرّب من وجهه", "وسّعها", "watching SHOT 2"]) expect(h.asked[0].text).toContain(said);
    const now = await planOf("p", "EP1-SC01");
    expect(now?.meta).toMatchObject({ said: "قرّبت اللقطة ٢", plan: { look: "mannequin" } });
    expect(now?.meta.orders).toHaveLength(2);
  });
  it("«ضفت» with nothing added is sent back to him, until it is really there", async () => {
    const box = (i: number) => ({ n: 0, name: `غرض ${i}`, kind: "box", size: 1, model: "", keys: [{ t: 0, x: i, y: 0, z: 0 }] });
    h.replies = [{ said: "ضفت النخلة والأغراض" }, { said: "ضفتها", features: [{ n: 0, kind: "palm", name: "نخلة", x: 2, z: 2, width: 1, depth: 1, height: 6, rot: 0, model: "", y: 0 }], props: Array.from({ length: 9 }, (_, i) => box(i)) }, { said: "ضفتها" }];
    await queuePlan(project, user, source, [], "", { notes: [{ shot: 2, text: "ضيف نخلة و٩ أغراض" }] });
    await run();
    expect(h.asked[1].text).toContain("NOTHING CHANGED");
    const meta = (await planOf("p", "EP1-SC01"))!.meta as { plan: VideoPlan; changed: string[] };
    expect(meta.plan.props).toHaveLength(9);
    expect(meta.changed).toContain("انضاف نخلة");
    expect(meta.plan.shots).toEqual(old.shots);
  });
  it("an edit that changes nothing never says it did, and the old plan stays", async () => {
    h.replies = [{ said: "سويت كل شي", cannot: "الملابس مب من التخطيط", shots: [] }, { said: "سويت كل شي", cannot: "الملابس مب من التخطيط", shots: [] }];
    await queuePlan(project, user, source, [], "", { note: "غيّر لبسه" });
    await run();
    expect((await planJobs("p"))["EP1-SC01"]).toMatchObject({ status: "failed", error: "الملابس مب من التخطيط" });
    expect((await planOf("p", "EP1-SC01"))?.id).toBe("old");
  });
});

describe("shots told apart", () => {
  const twins = { ...old, shots: [old.shots[0], { ...old.shots[1], keys: [key(3, 0, 8)] }, old.shots[2]] };
  it("a cut nobody would see is found, and mended once in a new plan", async () => {
    expect(planProblems(old)).toEqual([]);
    expect(planProblems(twins).map((o) => o.shot)).toEqual([2]);
    h.tables.film_assets = [];
    h.replies = [{ ...twins, models: [] }, { shots: [same(1), { ...same(2), keys: old.shots[1].keys }, same(3)] }];
    const p = await makePlan(project, user, source, [{ id: "CHR-01", name: "سالم" }], "", { note: "٣ لقطات" });
    expect(h.asked[0].text).toContain("THE WHOLE PLAN: ٣ لقطات");
    expect(planProblems(p)).toEqual([]);
  });
  it("the generator is told every shot of a plan its prompt was not written on", () => {
    const o = { plan: old, room: 9000, size: (t: string) => t.length };
    expect(withPlanNote("p", o).prompt).toMatch(/CUT LIST[\s\S]*1\) 0-3 s[\s\S]*3\) 6-9 s/);
    expect(withPlanNote("p", { ...o, written: true }).prompt).toContain("Hard cuts exactly at 3, 6 s");
  });
  it("key times counted from the shot's own start are put where the shot is", () => {
    const p = cleanPlan({ ...old, shots: [old.shots[0], { ...old.shots[1], to: 9, keys: [key(0, 3, 0), key(5, 3, 1)] }] }, 9);
    expect(p.shots[1].keys.map((k) => k.t)).toEqual([3, 8]);
  });
});
