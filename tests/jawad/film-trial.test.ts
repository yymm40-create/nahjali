import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { FILM_TRIAL_MAX_MS, FILM_TRIAL_PLAN, filmTrialCode, SUB_PLANS, subPass, subPlan, WAN } from "@config/jawad/subscriptions";

describe("«تجربة صانع الأفلام» by a code", () => {
  it("is known but never on sale or shown", () => {
    expect(subPlan("film-trial")).toBe(FILM_TRIAL_PLAN);
    expect(SUB_PLANS.some((p) => p.key === "film-trial")).toBe(false);
    expect(FILM_TRIAL_PLAN.hidden).toBe(true);
    expect(FILM_TRIAL_PLAN.once).toBe(true);
    expect(FILM_TRIAL_PLAN.only).toBe("film");
  });
  it("gives 30 s of Wan 3.0 at 480p in one share, any split, no slow lane", () => {
    expect(FILM_TRIAL_PLAN.video).toEqual({ daily: 30, fast: [WAN], slow: [], maxSec: 30 });
    const pass = subPass(`sub:film-trial:${WAN}`)!;
    expect(pass.maxSec).toBe(30);
    expect(pass.quality).toBe("480p");
  });
  it("writes with «الرشيق»", () => {
    expect(FILM_TRIAL_PLAN.robots?.per).toBe("sonnet");
    expect(FILM_TRIAL_PLAN.robots?.models).not.toContain("opus");
  });
  it("opens with ali14 (any case) and nothing else", () => {
    expect(filmTrialCode(" ALI14 ")).toEqual({ code: "ali14", hours: 24, dailyCap: 30 });
    expect(filmTrialCode("ali15")).toBeNull();
  });
  it("lasts 24 hours from the activation, for the code and for any trial stored with a longer end", () => {
    expect(FILM_TRIAL_MAX_MS).toBe(24 * 3_600_000);
    expect(filmTrialCode("ali14")!.hours * 3_600_000).toBeLessThanOrEqual(FILM_TRIAL_MAX_MS);
    const src = readFileSync(new URL("../../src/lib/jawad/server/subscriptions.ts", import.meta.url), "utf8");
    expect(src).toContain("Date.parse(x.start) + FILM_TRIAL_MAX_MS");
    expect(src).toContain("Math.min(code.hours * 3_600_000, FILM_TRIAL_MAX_MS)");
  });
});
