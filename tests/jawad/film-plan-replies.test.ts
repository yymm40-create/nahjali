import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

// the film plans' replies are counted by NUMBER, whatever each one costs (the owner, 2 January 2027: «لاتحده بشي، ٢٠ رد
// يعني ٢٠ رد»): they were counted by an estimate, ended after 3-4 and the rest came off the wallet. Every other plan
// counts real usage, so a reply's estimate gives its place to what it really cost.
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
import { withClaude } from "@/lib/film/claude-model";
import { CLAUDE_MODELS, type ClaudeModelKey } from "@config/claude-models";
import { FILM_TERMS, robotDailyUsd, SUB_PLANS, subPlan } from "@config/jawad/subscriptions";

const user = { id: "u1" };
const reply = (n: string, side = false) => startJob({ projectId: "p1", user, service: "anthropic", operation: "director", idempotencyKey: `director:${n}`, estimateUsd: 1, units: 0, unit: "tokens", side });
const claudeId = (key: ClaudeModelKey) => CLAUDE_MODELS.find((m) => m.key === key)!.id;
const own = (plan: string) => {
  const day = 86_400_000;
  h.settings = { "subs:u1": { bought: [{ plan, period: "week", start: new Date(Date.now() - day).toISOString(), end: new Date(Date.now() + 5 * day).toISOString(), paymentId: "pay1" }] } };
};
const left = async () => (await subsToday("u1"))[0].robots!.repliesLeft;
const extras = () => ((h.settings["unlimited:u1"] as { extra?: { units: number }[] } | undefined)?.extra ?? []).map((x) => x.units);

beforeEach(() => {
  own("film-director");
  h.jobs = [];
  h.usage = [];
  h.reserved = [];
  h.refunded = [];
});

describe("the film plans: 20 replies are 20 replies", () => {
  it.each([["film-start", 20], ["film-director", 20], ["film-studio", 40]] as const)("%s: exactly %i, however long, then the wallet", async (plan, n) => {
    own(plan);
    // «المبتدئ» answers with «الرشيق»; the other two with «الأصيل» too
    const run = (k: string) => withClaude(claudeId(plan === "film-start" ? "sonnet" : "opus"), () => reply(k));
    for (let i = 0; i < n; i++) {
      expect(await left()).toBe(n - i);
      const { job } = await run(`r${i}`);
      await succeedJob(job.id, { costUsd: i % 2 ? 2.5 : 0.01 });
    }
    expect(h.reserved).toEqual([]);
    expect(await left()).toBe(0);
    await run("after");
    expect(h.reserved).toHaveLength(1);
  });

  it("a failed reply is not counted", async () => {
    const { job } = await reply("bad");
    expect(await left()).toBe(19);
    await failJob(job.id, new Error("cut off"), 0.3);
    expect(await left()).toBe(20);
  });

  it("a small step of ours around a reply is free and never one of the 20", async () => {
    const { job } = await reply("likeness", true);
    await succeedJob(job.id, { costUsd: 0.03 });
    expect(h.reserved).toEqual([]);
    expect(await left()).toBe(20);
  });

  it("said as a number, without «حوالي»", () => {
    for (const p of SUB_PLANS) {
      expect(!!p.robots?.exact).toBe(p.group === "film");
      if (p.group === "film") expect(p.line).not.toContain("حوالي");
    }
    expect(FILM_TERMS.join(" ")).toContain("كل رد ينحسب رد واحد");
  });
});

describe("a plan counted by real usage", () => {
  beforeEach(() => own("bot-opus"));

  it("a reply is counted at its real cost once it is done", async () => {
    const { job } = await reply("a");
    expect(extras()).toEqual([1_000_000]);
    await succeedJob(job.id, { costUsd: 0.12 });
    expect(extras()).toEqual([120_000]);
    expect(await left()).toBe(19);
  });

  it("a reply paid from the wallet never touches the share", async () => {
    const { job } = await reply("share");
    await succeedJob(job.id, { costUsd: robotDailyUsd(subPlan("bot-opus")!.robots!) });
    const before = extras();
    const paid = await reply("paid");
    await succeedJob(paid.job.id, { costUsd: 0.2 });
    expect(extras()).toEqual(before);
  });
});

it("the pages say the film replies are paid after the share", () => {
  const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");
  for (const p of ["src/app/jawad-ai/subscriptions/page.tsx", "src/components/jawad/SubsOffer.tsx"])
    for (const line of read(p).split("\n").filter((l) => l.includes("تكمل مجانًا"))) expect(line).toContain("صانع الأفلام");
  expect(read("src/app/jawad-ai/subscriptions/PlanPicker.tsx")).toContain("والردود بالسعر العادي من رصيدك");
  expect(read("src/components/robots/useRobotPlan.ts")).toContain('scope === "film" ? 0');
});
