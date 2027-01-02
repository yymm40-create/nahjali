import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// a film robot's reply under a plan takes its REAL cost from the day's share, not the estimate held while it runs
// (2 January 2027: «حوالي ٢٠ رد» ended after 3-4 replies and the rest came off the wallet)
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ settings: {} as Record<string, unknown>, jobs: [] as Row[], usage: [] as Row[], reserved: [] as string[], refunded: [] as string[] }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    auth: { admin: { getUserById: async () => ({ data: { user: null } }) } },
    from: (table: string) => {
      const where: [string, unknown][] = [];
      let patch: Row | null = null;
      let added: Row | null = null;
      const rows = (): Row[] => {
        const all = table === "film_jobs" ? h.jobs : table === "film_usage" ? h.usage : table === "film_projects" ? [{ id: "p1", user_id: "u1" }] : [];
        return all.filter((r) => where.every(([k, v]) => r[k] === v));
      };
      const one = () => {
        if (added) return added;
        if (table === "jawad_settings") {
          const key = String(where.find(([k]) => k === "key")?.[1]);
          return key in h.settings ? { value: h.settings[key] } : null;
        }
        return rows()[0] ?? null;
      };
      const q: Row = {};
      for (const m of ["select", "not", "like", "order", "limit", "in", "gte", "lte"]) q[m] = () => q;
      q.eq = (k: string, v: unknown) => (where.push([k, v]), q);
      q.insert = (r: Row) => {
        added = table === "film_jobs" ? { id: `job${h.jobs.length + 1}`, ...r } : { ...r };
        if (table === "film_jobs") h.jobs.push(added);
        if (table === "film_usage") h.usage.push(added);
        return q;
      };
      q.update = (r: Row) => ((patch = r), q);
      q.upsert = async (r: { key: string; value: unknown }) => ((h.settings[r.key] = r.value), { error: null });
      q.maybeSingle = async () => ({ data: one(), error: null });
      q.single = q.maybeSingle;
      q.then = (ok: (v: unknown) => unknown) => {
        if (patch) for (const r of rows()) Object.assign(r, patch);
        return Promise.resolve({ data: table === "jawad_settings" ? null : rows(), error: null }).then(ok);
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/film/team", () => ({ giveAttempt: async () => {}, teamPayment: async () => null, teamSeriesOf: async () => null }));
vi.mock("@/lib/film/admin-access", () => ({ hasAdminAccess: async () => false }));
vi.mock("@/lib/prompt-refund", () => ({ failureText: () => "", refundPromptOfFilmJob: async () => {} }));
vi.mock("@/lib/coins", async (real) => ({
  ...(await real<object>()),
  reserveCoins: async (_p: unknown, job: string) => void h.reserved.push(job),
  settleCoins: async () => 0,
  refundCoins: async (job: string) => void h.refunded.push(job),
}));

import { failJob, startJob, succeedJob } from "@/lib/film/usage";
import { subsToday } from "@/lib/jawad/server/subscriptions";
import { robotDailyUsd, subPlan } from "@config/jawad/subscriptions";

const user = { id: "u1" };
const reply = (n: string) => startJob({ projectId: "p1", user, service: "anthropic", operation: "director", idempotencyKey: `director:${n}`, estimateUsd: 1, units: 0, unit: "tokens" });
const left = async () => (await subsToday("u1"))[0].robots!.repliesLeft;
const extras = () => ((h.settings["unlimited:u1"] as { extra?: { units: number }[] } | undefined)?.extra ?? []).map((x) => x.units);

describe("a film robot's reply under a plan", () => {
  beforeEach(() => {
    const day = 86_400_000;
    h.settings = { "subs:u1": { bought: [{ plan: "film-director", period: "week", start: new Date(Date.now() - day).toISOString(), end: new Date(Date.now() + 5 * day).toISOString(), paymentId: "pay1" }] } };
    h.jobs = [];
    h.usage = [];
    h.reserved = [];
    h.refunded = [];
  });

  it("is counted at its real cost once it is done", async () => {
    const { job } = await reply("a");
    expect(extras()).toEqual([1_000_000]);
    await succeedJob(job.id, { costUsd: 0.12 });
    expect(extras()).toEqual([120_000]);
    expect(await left()).toBe(19);
  });

  it("the day's share lasts for its ~20 replies, and only then the wallet pays", async () => {
    for (let i = 0; i < 20; i++) {
      const { job } = await reply(`r${i}`);
      await succeedJob(job.id, { costUsd: 0.12 });
    }
    expect(h.reserved).toEqual([]);
    expect(await left()).toBe(0);
    await reply("after");
    expect(h.reserved).toHaveLength(1);
  });

  it("a reply dearer than its estimate takes its real cost too", async () => {
    const { job } = await reply("long");
    await succeedJob(job.id, { costUsd: 1.5 });
    expect(extras()).toEqual([1_500_000]);
  });

  it("a failed reply takes nothing", async () => {
    const { job } = await reply("bad");
    await failJob(job.id, new Error("cut off"), 0.3);
    expect(extras()).toEqual([]);
    expect(await left()).toBe(20);
  });

  it("a reply paid from the wallet never touches the share", async () => {
    const { job } = await reply("share");
    await succeedJob(job.id, { costUsd: robotDailyUsd(subPlan("film-director")!.robots!) });
    const before = extras();
    const paid = await reply("paid");
    await succeedJob(paid.job.id, { costUsd: 0.2 });
    expect(extras()).toEqual(before);
  });

  it("the pages say the film replies are paid after the share", () => {
    const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
    for (const p of ["src/app/jawad-ai/subscriptions/page.tsx", "src/components/jawad/SubsOffer.tsx"])
      for (const line of read(p).split("\n").filter((l) => l.includes("تكمل مجانًا"))) expect(line).toContain("صانع الأفلام");
    expect(read("src/app/jawad-ai/subscriptions/PlanPicker.tsx")).toContain("والردود بالسعر العادي من رصيدك");
    expect(read("src/components/robots/useRobotPlan.ts")).toContain('scope === "film" ? 0');
  });
});
