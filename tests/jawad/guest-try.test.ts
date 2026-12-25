import { beforeEach, describe, expect, it, vi } from "vitest";
import { cleanIdea, dayKey, dayOfGuest, GUEST_IDEAS, GUEST_TRY, isGuestId, riyadhDay, tallyTries, tryStop, type Try, type TryDay } from "@config/jawad/guest-try";
import { rulesFor } from "@/lib/rate-limit";

// «تجربة قبل التسجيل»: one picture a visitor, a cap for the day, a refusal that burns nothing, and the picture's way into the
// account, once. No model, no network: the table, the storage and the provider are in memory.

type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({
  rows: new Map<string, { value: { rev: number; tries: Row[] } }>(),
  files: new Map<string, unknown>(),
  after: [] as (() => Promise<void>)[],
  image: null as null | (() => Promise<unknown>),
  images: 0,
  costs: [] as unknown[][],
  jobs: [] as Row[],
  outputs: [] as Row[],
  rpc: [] as { name: string; args: Row }[],
  freeLeft: true,
  freeUsed: false,
}));
vi.mock("next/server", async (real) => ({ ...(await real<object>()), after: (f: () => Promise<void>) => void h.after.push(f) }));
vi.mock("@/lib/launch", () => ({ isPublicOpen: async () => true }));
// «المولّد واقف مؤقتًا» has its own tests (tests/jawad/breaker.test.ts): here the generator is never paused
vi.mock("@/lib/jawad/server/breaker", () => ({ generatorPaused: async () => false, noteGeneratorFault: async () => {}, noteGeneratorOk: async () => {} }));
vi.mock("@/lib/feature-use", () => ({ countUse: async () => {} }));
vi.mock("@/lib/coins", () => ({ loadPricing: async () => null, logCost: async (...a: unknown[]) => void h.costs.push(a) }));
vi.mock("@/lib/jawad/server/access", () => ({ freeFor: async () => false }));
vi.mock("@/lib/jawad/server/free-image", () => ({ signupFreeImageAvailable: async () => h.freeLeft }));
vi.mock("@/lib/jawad/server/runtime", () => ({
  JAWAD_BUCKET: "jawad",
  loadRuntime: async () => ({ generators: [{ id: "openai-gpt-image-2", live: true, sectionId: "images" }], sections: [{ id: "images", path: "/jawad-ai/images" }] }),
}));
vi.mock("@/lib/jawad/server/providers/openai", () => ({ openaiImage: async () => (h.images++, h.image!()) }));
vi.mock("@/lib/storage", () => ({
  storage: {
    from: () => ({
      upload: async (p: string, b: unknown) => (h.files.set(p, b), { data: {}, error: null }),
      copy: async (a: string, b: string) => (h.files.has(a) ? (h.files.set(b, h.files.get(a)), { error: null }) : { error: { message: "gone" } }),
      remove: async (ps: string[]) => (ps.forEach((p) => h.files.delete(p)), { error: null }),
      createSignedUrl: async (p: string) => ({ data: h.files.has(p) ? { signedUrl: `https://f/${p}` } : null, error: null }),
    }),
  },
}));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: (table: string) => {
      const eq: Record<string, unknown> = {};
      let op = "select";
      let payload: Row = {};
      const run = async () => {
        await Promise.resolve();
        if (table === "jawad_jobs") return (Object.assign(h.jobs.at(-1)!, payload), { data: null, error: null });
        if (table === "jawad_outputs") return (h.outputs.push(payload), { data: null, error: null });
        const key = String(eq.key ?? payload.key);
        const cur = h.rows.get(key);
        if (op === "insert") {
          if (cur) return { data: null, error: { code: "23505" } };
          h.rows.set(key, structuredClone({ value: payload.value }) as never);
          return { data: null, error: null };
        }
        if (op === "update") {
          if (!cur || String(cur.value.rev) !== eq["value->>rev"]) return { data: [], error: null };
          h.rows.set(key, structuredClone({ value: payload.value }) as never);
          return { data: [{ key }], error: null };
        }
        return { data: cur ? structuredClone(cur) : null, error: null };
      };
      const q: Record<string, unknown> = {
        select: () => q,
        eq: (k: string, v: unknown) => ((eq[k] = v), q),
        in: () => q,
        insert: (v: Row) => ((op = "insert"), (payload = v), q),
        update: (v: Row) => ((op = "update"), (payload = v), q),
        upsert: (v: Row) => ((payload = v), q),
        maybeSingle: () => run(),
        then: (a: never, b: never) => run().then(a, b),
      };
      return q;
    },
    rpc: async (name: string, args: Row) => {
      h.rpc.push({ name, args });
      if (name === "jawad_finish_job") return (Object.assign(h.jobs.at(-1)!, { status: "succeeded" }), { data: true, error: null });
      const job = args.p_job as { idempotency_key: string; inputs: { signupFreeImage?: boolean } };
      if (job.inputs.signupFreeImage && h.freeUsed) return { data: null, error: { message: "JAWAD_FREE_IMAGE_USED" } };
      const old = h.jobs.find((j) => j.key === job.idempotency_key);
      if (!old) h.jobs.push({ id: `job${h.jobs.length}`, key: job.idempotency_key, status: "queued" });
      const j = old ?? h.jobs.at(-1)!;
      return { data: [{ job_id: j.id, created: !old, job_status: j.status }], error: null };
    },
  }),
}));

const { claimTry, guestTryView, markSaved, readTryCookie, readTryHandoff, startTry, tryCookie, tryHandoff } = await import("@/lib/jawad/server/guest-try");
const { ProviderError } = await import("@/lib/jawad/server/providers/common");

const NOW = Date.UTC(2026, 11, 25, 9);
const gid = (n: number, day = "20261225") => `${day}${String(n).padStart(24, "0")}`;
const one = (n: number, o: Partial<Try> = {}): Try => ({ t: `t${n}`, id: gid(n), ip: `ip${n}`, at: new Date(NOW - 60_000).toISOString(), s: "ready", prompt: "x", ...o });
const day = (...tries: Try[]): TryDay => ({ rev: 1, tries });
const flush = async () => {
  for (const f of h.after.splice(0)) await f();
};

beforeEach(() => {
  process.env.JAWAD_WEBHOOK_SECRET = "test";
  h.rows.clear();
  h.files.clear();
  h.after.length = h.costs.length = h.jobs.length = h.outputs.length = h.rpc.length = 0;
  h.images = 0;
  h.freeLeft = true;
  h.freeUsed = false;
  h.image = async () => ({ images: [Buffer.from("png")], costUsd: 0.04 });
});

describe("the rules", () => {
  it("cleans the idea: one line, no control or direction characters, at most 400 characters", () => {
    expect(cleanIdea("  قطة\n\n صغيرة\u202e\u0000 ")).toBe("قطة صغيرة");
    expect([...cleanIdea("ب".repeat(900))!].length).toBe(GUEST_TRY.chars);
    for (const bad of ["", "  \n", "!!", "؟", null, 5, {}]) expect(cleanIdea(bad)).toBeNull();
    for (const i of GUEST_IDEAS) expect(cleanIdea(i.text)).toBe(i.text);
  });

  it("the day is Riyadh's, and a visitor's id carries it", () => {
    expect(riyadhDay(Date.UTC(2026, 11, 25, 20, 59))).toBe("2026-12-25");
    expect(riyadhDay(Date.UTC(2026, 11, 25, 21))).toBe("2026-12-26");
    expect(dayKey("2026-12-25")).toBe("guest-try:2026-12-25");
    expect(isGuestId(gid(1))).toBe(true);
    expect(isGuestId("x")).toBe(false);
    expect(dayOfGuest(gid(1))).toBe("2026-12-25");
  });

  it("one per visitor and per address; a refused or failed one burns nothing until there are too many", () => {
    const me = { id: gid(1), ip: "ip1" };
    expect(tryStop(null, me, NOW)).toBeNull();
    expect(tryStop(day(one(1)), me, NOW)).toBe("used");
    // an address has a few (a phone network puts many people behind one), then it is asked to sign in
    const others = (n: number) => Array.from({ length: n }, (_, i) => one(i + 2, { ip: "ip1" }));
    expect(tryStop(day(...others(GUEST_TRY.perIpDay - 1)), me, NOW)).toBeNull();
    expect(tryStop(day(...others(GUEST_TRY.perIpDay)), me, NOW)).toBe("day");
    expect(tryStop(day(one(1, { s: "refused" })), me, NOW)).toBeNull();
    expect(tryStop(day(one(1, { s: "failed", lost: true })), me, NOW)).toBeNull();
    expect(tryStop(day(one(1, { s: "making" })), me, NOW)).toBe("used");
    expect(tryStop(day(one(1, { s: "making", at: new Date(NOW - GUEST_TRY.staleMs - 1).toISOString() })), me, NOW)).toBeNull();
    expect(tryStop(day(...Array.from({ length: GUEST_TRY.missesPerIpDay }, () => one(1, { s: "refused" }))), me, NOW)).toBe("day");
  });

  it("the day's cap counts what we paid for (or may have), not refusals", () => {
    const me = { id: gid(999), ip: "me" };
    const many = (n: number, o: Partial<Try> = {}) => Array.from({ length: n }, (_, i) => one(i, o));
    expect(tryStop(day(...many(GUEST_TRY.perDay - 1)), me, NOW)).toBeNull();
    expect(tryStop(day(...many(GUEST_TRY.perDay)), me, NOW)).toBe("day");
    expect(tryStop(day(...many(GUEST_TRY.perDay, { s: "failed", lost: true })), me, NOW)).toBe("day");
    expect(tryStop(day(...many(GUEST_TRY.perDay, { s: "refused" })), me, NOW)).toBeNull();
  });

  it("the owner's numbers", () => {
    const d = day(one(1, { saved: true, user: "u", usd: 0.04 }), one(2, { usd: 0.04 }), one(3, { s: "refused" }), one(4, { at: "2026-12-01T00:00:00.000Z" }));
    expect(tallyTries([d], "2026-12-20T00:00:00.000Z", NOW)).toEqual({ tries: 3, shown: 2, refused: 1, failed: 0, saved: 1, kept: 1, usd: 0.08 });
  });

  it("has its own flood limit", () => {
    expect(rulesFor(GUEST_TRY.api, "POST").some((r) => r.key === "guest-try")).toBe(true);
    expect(rulesFor(GUEST_TRY.api, "GET").some((r) => r.key === "guest-try")).toBe(false);
  });
});

describe("the server", () => {
  it("signs the cookie and the link: a changed or late one is nothing", () => {
    const id = gid(7);
    expect(readTryCookie(tryCookie(id))).toBe(id);
    expect(readTryCookie(`${gid(8)}.${tryCookie(id).split(".")[1]}`)).toBeNull();
    expect(readTryCookie(undefined)).toBeNull();
    const link = tryHandoff(id, NOW);
    expect(readTryHandoff(link, NOW + 1000)).toBe(id);
    expect(readTryHandoff(link, NOW + GUEST_TRY.handoffMs + 1)).toBeNull();
    expect(readTryCookie(link)).toBeNull();
  });

  it("makes one picture, records its cost, shows it, and never a second one", async () => {
    const a = await startTry(null, "1.2.3.4", "قطة صغيرة");
    expect(a.view.state).toBe("making");
    await flush();
    const v = await guestTryView(a.id);
    expect(v).toMatchObject({ state: "ready", prompt: "قطة صغيرة" });
    expect(h.costs[0]).toEqual([null, expect.stringMatching(/^guest-try:/), expect.stringMatching(/^JAWAD AI/), 0.04]);
    // the same visitor from another address, then a new cookie from the same address
    expect((await startTry(a.id, "9.9.9.9", "كلب صغير")).view.state).toBe("ready");
    // new cookies from the same address: the address's few, then no more today
    for (let i = 1; i < GUEST_TRY.perIpDay; i++) {
      expect((await startTry(null, "1.2.3.4", "كلب صغير")).view.state).toBe("making");
      await flush();
    }
    expect((await startTry(null, "1.2.3.4", "كلب صغير")).view).toEqual({ state: "over", why: "day" });
    expect(h.images).toBe(GUEST_TRY.perIpDay);
    expect(JSON.stringify([...h.rows])).not.toContain("1.2.3.4");
  });

  it("many at the same moment never pass the day's cap", async () => {
    const all = await Promise.all(Array.from({ length: 6 }, (_, i) => startTry(null, `5.5.5.${i}`, "قطة صغيرة")));
    expect(all.every((x) => x.view.state === "making")).toBe(true);
    const row = [...h.rows.values()][0].value;
    expect(row.tries.length).toBe(6);
    while (row.tries.length < GUEST_TRY.perDay - 1) row.tries.push({ ...row.tries[0], id: gid(row.tries.length), ip: `z${row.tries.length}` });
    const two = await Promise.all([startTry(null, "7.7.7.1", "قطة صغيرة"), startTry(null, "7.7.7.2", "قطة صغيرة")]);
    expect(two.map((x) => x.view.state).sort()).toEqual(["making", "over"]);
  });

  it("a content refusal says so kindly and leaves the visitor their try", async () => {
    h.image = async () => {
      throw new ProviderError("rejected", "x", "400 moderation_blocked safety system");
    };
    const a = await startTry(null, "1.2.3.4", "فكرة مرفوضة");
    await flush();
    expect(await guestTryView(a.id)).toMatchObject({ state: "again", prompt: "فكرة مرفوضة" });
    h.image = async () => ({ images: [Buffer.from("png")], costUsd: 0.04 });
    expect((await startTry(a.id, "1.2.3.4", "قطة صغيرة")).view.state).toBe("making");
    await flush();
    expect((await guestTryView(a.id)).state).toBe("ready");
  });

  const user = { id: "u1", email: "a@b.c", created_at: "2026-12-25T00:00:00Z" };
  const ready = async () => {
    const a = await startTry(null, "1.2.3.4", "قطة صغيرة");
    await flush();
    await markSaved(a.id!);
    return a.id!;
  };

  it("goes into the works once, as the free first picture, and into one account only", async () => {
    const id = await ready();
    expect(await claimTry(user, false, id)).toBe("/jawad-ai/images?tab=works");
    expect(await claimTry(user, false, id)).toBe("/jawad-ai/images?tab=works");
    expect(await claimTry({ ...user, id: "u2" }, false, id)).toBeNull();
    expect(h.jobs).toHaveLength(1);
    expect(h.outputs).toHaveLength(1);
    expect(h.files.has(`u1/outputs/${h.jobs[0].id}/0.png`)).toBe(true);
    const made = h.rpc.find((r) => r.name === "jawad_create_job")!.args;
    expect(made).toMatchObject({ p_charge: false, p_job: { price_coins: 0, inputs: { signupFreeImage: true } } });
    // its cost is in site_costs already
    expect(h.rpc.find((r) => r.name === "jawad_finish_job")!.args.p_cost_usd).toBe(0);
    expect(await guestTryView(id)).toEqual({ state: "over", why: "used" });
  });

  it("an account whose free picture is gone still keeps it", async () => {
    const id = await ready();
    h.freeUsed = true;
    expect(await claimTry(user, false, id)).toBe("/jawad-ai/images?tab=works");
    expect((h.rpc.filter((r) => r.name === "jawad_create_job").at(-1)!.args.p_job as { inputs: object }).inputs).not.toHaveProperty("signupFreeImage");
  });
});
