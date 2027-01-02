import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { APPROVE_META, READ_ANSWER } from "@/lib/mcp/view";

const user = { id: "11111111-1111-1111-1111-111111111111", email: "person@example.com", app_metadata: {} };
const PRICES: Record<string, number> = {};
const jobs = new Map<string, { id: string; prompt: string; status: string; coins: number }>();
let wallet = 10_000;
let linked = true;
vi.mock("@/lib/mcp/user", () => ({ tokenUser: vi.fn(async () => (linked ? user : null)) }));
vi.mock("@/lib/mcp/tokens", async (real) => ({ ...(await real<object>()), verify: () => ({ uid: user.id, iat: 1 }) }));
vi.mock("@/lib/jawad/server/access", async (real) => ({ ...(await real<object>()), freeFor: async () => false }));
vi.mock("@/lib/coins", async (real) => ({ ...(await real<object>()), coinBalance: async () => wallet }));
vi.mock("@/lib/jawad/server/runtime", async (real) => ({ ...(await real<object>()), loadRuntime: async () => ({ generators: [{ id: "img", sectionId: "images", name: "مولد", live: true }] }) }));
// the settings table, as the batches use it
const rows = new Map<string, unknown>();
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: async (r: { key: string; value: unknown }) => (rows.has(r.key) ? { error: { code: "23505" } } : (rows.set(r.key, structuredClone(r.value)), { error: null })),
      select: () => ({
        eq: (_: string, key: string) => ({ maybeSingle: async () => ({ data: rows.has(key) ? { value: structuredClone(rows.get(key)) } : null }) }),
        like: () => ({ eq: () => ({ limit: async () => ({ data: [...rows.values()].filter((v) => (v as { open: boolean }).open).map((value) => ({ value: structuredClone(value) })) }) }) }),
      }),
      update: (r: { value: unknown }) => ({ eq: async (_: string, key: string) => (rows.set(key, structuredClone(r.value)), { error: null }) }),
    }),
  }),
}));
// the studio: the price must match, a key is one job, three at a time
vi.mock("@/app/api/jawad/generate/route", () => ({
  POST: async (req: Request) => {
    const b = await req.json();
    const had = jobs.get(b.idempotencyKey);
    const job = (j: { id: string }) => Response.json({ job: { id: j.id, outputs: [] }, created: !had });
    if (had) return job(had);
    const price = PRICES[b.prompt] ?? 100;
    if (b.prompt === "ممنوع") return Response.json({ error: "الوصف ما ينفع." }, { status: 422 });
    if (b.expectedCoins !== price) return Response.json({ error: "تغيّر", code: "price_changed", coins: price }, { status: 409 });
    if ([...jobs.values()].filter((j) => j.status === "running").length >= 3) return Response.json({ error: "عندك 3" }, { status: 429 });
    wallet -= price;
    const j = { id: `job-${jobs.size + 1}`, prompt: b.prompt, status: "running", coins: price };
    jobs.set(b.idempotencyKey, j);
    return job(j);
  },
}));
vi.mock("@/app/api/jawad/jobs/route", () => ({
  GET: async (req: Request) => {
    const ids = new URL(req.url).searchParams.get("ids")!.split(",");
    return Response.json({ jobs: [...jobs.values()].filter((j) => ids.includes(j.id)).map((j) => ({ id: j.id, status: j.status, generatorName: "مولد", priceCoins: j.coins, error: null, outputs: [] })), balance: wallet });
  },
}));
vi.setConfig({ testTimeout: 60_000 });

let post: (req: Request) => Promise<Response>;
beforeAll(async () => void (post = (await import("@/app/api/mcp/route")).POST), 60_000);
beforeEach(() => {
  jobs.clear();
  rows.clear();
  wallet = 10_000;
  linked = true;
  for (const k of Object.keys(PRICES)) delete PRICES[k];
});
const call = async (name: string, args: object) => (await (await post(new Request("https://site.test/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }), headers: { authorization: "Bearer x" } }))).json()).result;
const five = { items: ["أ", "ب", "ج", "د", "هـ"].map((prompt) => ({ label: `مشهد ${prompt}`, generator_id: "img", prompt })) };
const finish = (n = 99) => [...jobs.values()].filter((j) => j.status === "running").slice(0, n).forEach((j) => (j.status = "succeeded"));
const sweep = async () => (await import("@/lib/mcp/batch")).sweepBatches();

describe("many generations in one request", () => {
  it("one total, nothing started or charged before the yes", async () => {
    PRICES["ب"] = 250;
    const r = await call("studio_generate_many", five);
    expect(r.structuredContent).toMatchObject({ needs_confirmation: true, started: false, price_halalas: 650 });
    expect(r.structuredContent.requests).toHaveLength(5);
    expect(r._meta[APPROVE_META]).toMatchObject({ tool: "studio_generate_many", arguments: { confirm_price_halalas: 650, quote_id: r.structuredContent.quote_id } });
    expect([jobs.size, rows.size, wallet]).toEqual([0, 0, 10_000]);
  });
  it("three start, the rest follow by themselves, each once and charged once however often the yes is sent", async () => {
    const yes = (await call("studio_generate_many", five))._meta[APPROVE_META];
    const [one, two] = await Promise.all([call(yes.tool, yes.arguments), call(yes.tool, yes.arguments)]);
    expect(one.structuredContent.batch_id).toBe(two.structuredContent.batch_id);
    expect(jobs.size).toBe(3);
    const now = (await call("studio_batch", { batch_id: one.structuredContent.batch_id })).structuredContent;
    expect(now).toMatchObject({ state: "working", waiting: [{ label: "مشهد د" }, { label: "مشهد هـ" }] });
    finish(1);
    await sweep();
    expect(jobs.size).toBe(4);
    finish();
    await sweep();
    await sweep();
    finish();
    const end = (await call("studio_batch", { batch_id: one.structuredContent.batch_id })).structuredContent;
    expect(end).toMatchObject({ state: "done", not_started: [] });
    expect(end.jobs.map((j: { label: string }) => j.label)).toEqual(five.items.map((x) => x.label));
    expect([jobs.size, wallet]).toEqual([5, 9_500]);
  });
  it("a total that changed asks again; one whose price changed while it waited never starts at another price", async () => {
    const yes = (await call("studio_generate_many", five))._meta[APPROVE_META];
    PRICES["هـ"] = 300;
    expect((await call(yes.tool, yes.arguments)).structuredContent).toMatchObject({ started: false, price_changed: true, price_halalas: 700 });
    expect(jobs.size).toBe(0);
    delete PRICES["هـ"];
    const id = (await call(yes.tool, yes.arguments)).structuredContent.batch_id;
    PRICES["د"] = 900;
    finish();
    const r = (await call("studio_batch", { batch_id: id })).structuredContent;
    expect(r.not_started).toEqual([{ label: "مشهد د", error: expect.stringContaining("تغيّر سعره") }]);
    expect([...jobs.values()].map((j) => j.prompt)).toEqual(["أ", "ب", "ج", "هـ"]);
  });
  it("starts none when one can't be made or the wallet can't hold them all", async () => {
    const bad = await call("studio_generate_many", { items: [...five.items, { label: "السادس", generator_id: "img", prompt: "ممنوع" }] });
    expect(bad.isError).toBe(true);
    expect(bad.content[0].text).toContain("السادس");
    const yes = (await call("studio_generate_many", five))._meta[APPROVE_META];
    wallet = 400;
    const poor = await call(yes.tool, yes.arguments);
    expect(poor.isError).toBe(true);
    expect(poor.content[0].text).toContain("top_up");
    expect([jobs.size, rows.size]).toEqual([0, 0]);
  });
  it("stops the waiting ones when the person cuts the connection, and is nobody else's to read", async () => {
    const yes = (await call("studio_generate_many", five))._meta[APPROVE_META];
    const id = (await call(yes.tool, yes.arguments)).structuredContent.batch_id;
    const { readBatch } = await import("@/lib/mcp/batch");
    expect(await readBatch(id, "someone-else")).toBeNull();
    linked = false;
    finish();
    await sweep();
    expect(jobs.size).toBe(3);
    expect((await readBatch(id, user.id))!.items.filter((x) => x.state === "failed")).toHaveLength(2);
  });
  it("the card shows each one's state and follows the batch until it is over", () => {
    const read = new Function(`${READ_ANSWER};return readAnswer`)() as (a: object) => { cards: { state: string }[]; follow: { tool: string } | null };
    const r = read({ batch_id: "b", state: "working", jobs: [{ job_id: "1", status: "succeeded", outputs: [{ kind: "image", url: "https://x/y" }] }], waiting: [{ label: "د" }], not_started: [{ label: "هـ", error: "لا" }] });
    expect(r.cards.map((x) => x.state)).toEqual(["done", "wait", "bad"]);
    expect(r.follow).toEqual({ tool: "studio_batch", arguments: { batch_id: "b" } });
    expect(read({ batch_id: "b", state: "done", jobs: [] }).follow).toBeNull();
    expect(read({ effects_of: "u", state: "working" }).follow?.tool).toBe("haidara_video_effects");
  });
});
