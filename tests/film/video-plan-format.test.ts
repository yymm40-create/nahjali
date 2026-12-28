import { beforeEach, describe, expect, it, vi } from "vitest";

// Every «📐 تخطيط الفيديو» failed from 22 to 28 December 2026: the plan's format (models, holds, poses…) is larger than
// the API compiles («Claude 400: The compiled grammar is too large»). The plan never imposes it: it goes in words.
const h = vi.hoisted(() => ({ asked: [] as Record<string, unknown>[], reply: {} as unknown, fail: null as Error | null, saved: [] as Record<string, unknown>[], failed: 0 }));

vi.mock("@/lib/supabase/admin", () => {
  const q: Record<string, unknown> = {};
  for (const k of ["select", "eq", "in", "like", "order", "limit", "update"]) q[k] = () => q;
  q.insert = (v: Record<string, unknown>) => (h.saved.push(v), q);
  q.maybeSingle = async () => ({ data: null });
  q.then = (r: (v: unknown) => unknown) => Promise.resolve(r({ data: [], error: null }));
  return { createAdminClient: () => ({ from: () => q }) };
});
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ createSignedUrls: async () => ({ data: [] }) }) } }));
vi.mock("@/lib/film/usage", () => ({ startJob: async () => ({ job: { id: "j" } }), succeedJob: async () => {}, failJob: async () => void h.failed++ }));
vi.mock("@/lib/film/anthropic", async (orig) => ({
  ...(await orig<typeof import("@/lib/film/anthropic")>()),
  callClaudeJson: async (o: Record<string, unknown>) => {
    h.asked.push(o);
    if (h.fail) throw h.fail;
    return { data: h.reply, raw: "", usage: { input_tokens: 1, output_tokens: 1 } };
  },
}));

const { makePlan } = await import("@/lib/film/video-plan");
const project = { id: "p" } as Parameters<typeof makePlan>[0];
const user = { id: "u", email: "someone@example.com" };
const source = { ref_key: "EP1-S1", id: null, body: "ولد يكنس الحضرة", data: { duration_sec: 10, ratio: "16:9" } };
const plan = {
  summary: "ولد يكنس", duration: 10, place: { kind: "open", width: 20, depth: 20, goal: false }, models: [], features: [],
  actors: [{ mark: "A", id: "CHR-01", name: "الولد", color: "#ff0000", height: 1.2, mounted: false, plain: false, hold: "none", carry: "", keys: [{ t: 0, x: 0, y: 0, z: 0, face: 0, pose: "walk" }] }],
  props: [], shots: [{ from: 0, to: 10, name: "١", keys: [{ t: 0, x: 0, y: 1.6, z: 6, lx: 0, ly: 1, lz: 0, lens: 35 }] }],
};

describe("the video plan's request", () => {
  beforeEach(() => Object.assign(h, { asked: [], reply: plan, fail: null, saved: [], failed: 0 }));

  it("sends the plan's format in words, never as an imposed grammar", async () => {
    const out = await makePlan(project, user, source, [{ id: "CHR-01", name: "الولد" }], "الحضرة");
    expect(h.asked).toHaveLength(1);
    expect(h.asked[0].formatInWords).toBe(true);
    expect(out.actors[0].name).toBe("الولد");
    expect(h.saved[0]).toMatchObject({ ref_key: "EP1-S1:P", status: "generated" });
  });

  it("says why it failed instead of a bare «غير متوقع»", async () => {
    h.fail = new Error("Claude 529: overloaded");
    await expect(makePlan(project, user, source, [], "الحضرة")).rejects.toThrow(/مشغول/);
    h.fail = new Error("something else");
    await expect(makePlan(project, user, source, [], "الحضرة")).rejects.toThrow(/ما قدر المخرج يسوي التخطيط/);
    expect(h.failed).toBe(2);
  });
});
