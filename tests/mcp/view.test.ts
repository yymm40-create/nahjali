import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { approval, APPROVE_META, READ_ANSWER, VIEW_HTML, VIEW_MIME, VIEW_URI } from "@/lib/mcp/view";

const user = { id: "11111111-1111-1111-1111-111111111111", email: "person@example.com", app_metadata: {} };
const sent: { expectedCoins: number; idempotencyKey: string }[] = [];
let price = 500;
vi.mock("@/lib/mcp/user", () => ({ tokenUser: vi.fn(async () => user) }));
vi.mock("@/lib/mcp/tokens", async (real) => ({ ...(await real<object>()), verify: () => ({ uid: user.id, iat: 1 }) }));
vi.mock("@/lib/jawad/server/runtime", async (real) => ({ ...(await real<object>()), loadRuntime: async () => ({ generators: [{ id: "img", sectionId: "images", name: "مولد", live: true }] }) }));
// the studio's route: the price first, then one job for one key
vi.mock("@/app/api/jawad/generate/route", () => ({
  POST: async (req: Request) => {
    const b = await req.json();
    sent.push(b);
    if (b.expectedCoins !== price) return Response.json({ error: "تغيّر السعر", code: "price_changed", coins: price, lines: [] }, { status: 409 });
    return Response.json({ job: { id: `job-${b.idempotencyKey}`, status: "running", generatorName: "مولد", priceCoins: price, error: null, outputs: [] }, created: true, balance: 100 });
  },
}));
vi.setConfig({ testTimeout: 60_000 });

let post: (req: Request) => Promise<Response>;
beforeAll(async () => void (post = (await import("@/app/api/mcp/route")).POST), 60_000);
beforeEach(() => void ((sent.length = 0), (price = 500)));
const rpc = async (method: string, params: object = {}) => (await post(new Request("https://site.test/api/mcp", { method: "POST", body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }), headers: { authorization: "Bearer x" } }))).json();
const call = async (name: string, args: object) => (await rpc("tools/call", { name, arguments: args })).result;

describe("the result inside the conversation", () => {
  it("is a page the client reads, named by the tools it draws", async () => {
    const tools = (await rpc("tools/list")).result.tools as { name: string; _meta?: { ui?: { resourceUri: string } } }[];
    const drawn = tools.filter((t) => t._meta?.ui).map((t) => t.name);
    for (const n of ["studio_generate", "studio_job_status", "anime_price", "anime_confirm", "anime_works", "carousel_produce"]) expect(drawn).toContain(n);
    expect(tools.find((t) => t.name === "jawad_add_file")?._meta).toEqual({ "openai/fileParams": ["file"] });
    expect((await rpc("initialize", {})).result.capabilities).toHaveProperty("resources");
    expect((await rpc("resources/list")).result.resources[0].uri).toBe(VIEW_URI);
    const page = (await rpc("resources/read", { uri: VIEW_URI })).result.contents[0];
    expect(page).toMatchObject({ uri: VIEW_URI, mimeType: VIEW_MIME, text: expect.stringContaining("<!doctype html>") });
    expect(page._meta.ui.csp.resourceDomains).toContain("https://site.test");
    // the site's own fonts, and a conversation from before this design still opens
    expect(page.text).toContain("https://site.test/jawad-ai/card/readex-ar.woff2");
    expect(page.text).not.toContain("site.invalid");
    expect((await rpc("resources/read", { uri: "ui://jawad/result-3.html" })).result.contents[0]).toMatchObject({ uri: "ui://jawad/result-3.html", text: page.text });
    expect((await rpc("resources/read", { uri: "ui://other" })).error).toBeTruthy();
  });

  it("the approve button sends the very request and price on the card, and a second press is the same job", async () => {
    const asked = await call("studio_generate", { generator_id: "img", prompt: "قمر" });
    expect(asked.structuredContent).toMatchObject({ needs_confirmation: true, price_halalas: 500, generator: "مولد" });
    expect(JSON.parse(asked.content[0].text)).toEqual(asked.structuredContent);
    const yes = asked._meta[APPROVE_META];
    expect(yes).toEqual({ tool: "studio_generate", arguments: { generator_id: "img", prompt: "قمر", quote_id: asked.structuredContent.quote_id, confirm_price_halalas: 500 } });
    const one = await call(yes.tool, yes.arguments);
    vi.setSystemTime(Date.now() + 3 * 3_600_000);
    const two = await call(yes.tool, yes.arguments);
    vi.useRealTimers();
    expect(one.structuredContent.job.job_id).toBe(two.structuredContent.job.job_id);
    expect(one._meta).toBeUndefined();
    // (the same words asked again on purpose, with their own price said, are a new one)
    const later = (await call("studio_generate", { generator_id: "img", prompt: "قمر" }))._meta[APPROVE_META];
    expect((await call(later.tool, later.arguments)).structuredContent.job.job_id).not.toBe(one.structuredContent.job.job_id);
  });

  it("a price that changed starts nothing and asks again with the new one", async () => {
    const yes = (await call("studio_generate", { generator_id: "img", prompt: "قمر" }))._meta[APPROVE_META];
    price = 700;
    const r = await call(yes.tool, yes.arguments);
    expect(r.structuredContent).toMatchObject({ started: false, price_changed: true, price_halalas: 700 });
    expect(r._meta[APPROVE_META].arguments.confirm_price_halalas).toBe(700);
    expect(r._meta[APPROVE_META].arguments.quote_id).not.toBe(yes.arguments.quote_id);
  });

  it("the anime studio's price is approved by its own quote", () => {
    expect(approval("anime_price", { step: "read_script" }, { needs_confirmation: true, work_id: "w", quote_id: "q", price_halalas: 90 })).toEqual({ tool: "anime_confirm", arguments: { work_id: "w", quote_id: "q", confirm_price_halalas: 90 } });
    expect(approval("anime_works", {}, { work_id: "w" })).toBeNull();
  });

  it("the page reads every kind of answer, follows what is still being made and stops when it is done", () => {
    const read = new Function(`${READ_ANSWER};return readAnswer`)() as (a: object) => { cards: { kind: string; state: string; url: string | null }[]; follow: { tool: string } | null; error: string };
    const job = (status: string, outputs: object[] = []) => ({ job_id: "1", status, generator: "م", price: "5", outputs });
    expect(read({ job: job("running") })).toMatchObject({ cards: [{ state: "wait" }], follow: { tool: "studio_job_status" } });
    expect(read({ jobs: [job("succeeded", [{ kind: "video", url: "https://x/v.mp4" }]), job("failed")] })).toMatchObject({ cards: [{ kind: "video", state: "done" }, { state: "bad" }], follow: null });
    expect(read({ started: true, state: "working", work_id: "w" }).follow?.tool).toBe("anime_works");
    const work = { work_id: "w", elements: [{ name: "فارس", picture: "ready", picture_url: "https://x/p.png" }, { name: "بيت", picture: "not_drawn" }], videos: [{ url: "https://x/v.mp4", status: "ready" }] };
    expect(read({ ...work, still_making: true }).follow?.tool).toBe("anime_works");
    expect(read({ ...work, still_making: false })).toMatchObject({ cards: [{ kind: "video" }, { kind: "image" }], follow: null });
    expect(read({ needs_confirmation: true, work_id: "w" }).follow).toBeNull();
    // a long work: only what the last step made, and never more than a few before any step
    const long = { work_id: "w", elements: [], videos: Array.from({ length: 102 }, (_, i) => ({ video_id: `v${i}`, url: `https://x/${i}.mp4`, status: "ready" })), still_making: true };
    expect(read(long).cards).toHaveLength(6);
    const step = read({ ...long, step_results: { videos: ["v7"], elements: [], still_making: false }, last_step: { state: "done" } });
    expect(step).toMatchObject({ cards: [{ url: "https://x/7.mp4" }], more: 101, follow: null });
    expect(read({ slides: [{ n: 1, url: "https://x/1.png" }] }).cards).toHaveLength(1);
  });

  it("writes what it is given as text, never as a page's code", () => {
    expect(VIEW_HTML).not.toMatch(/innerHTML|insertAdjacentHTML|document\.write|eval\(/);
    expect(() => new Function(VIEW_HTML.match(/<script>([\s\S]*)<\/script>/)![1])).not.toThrow();
  });
});
