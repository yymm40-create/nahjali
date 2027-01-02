// «الاشتراكات» (the owner, 29 November 2026): weekly / monthly plans of generations with a daily share that starts again
// at midnight Riyadh time, then a free slow lane — and never a loss on someone who uses the whole share every day.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { filmPlanGives, GPT2, GPT26, nextDayAt, PERIOD_DAYS, robotDailyUsd, S20, S25, secondsText, SUB_PLANS, subDay, subPass, subPassKeys, subPlan, subUnits, WAN, type SubPeriod } from "@config/jawad/subscriptions";
import { passCovers, unlimitedPass } from "@config/jawad/unlimited";
import { generatorById } from "@config/jawad/generators";
import { evaluate, priceTable } from "@/lib/jawad/engine";
import { getPricing } from "@config/coins";
import { CLAUDE_MODELS, typicalReplyUsd } from "@config/claude-models";

const read = (p: string) => readFileSync(p, "utf8");

describe("the carousel plan works only in the content maker", () => {
  it("is limited to «صانع المحتوى», with a clear notice", () => {
    const c = subPlan("carousel")!;
    expect(c.only).toBe("content");
    expect(c.notice).toContain("صانع المحتوى");
    expect(SUB_PLANS.filter((p) => p.only === "content").map((p) => p.key)).toEqual(["carousel"]);
  });
  it("the server asks for the scope before it covers a use", () => {
    const src = read("src/lib/jawad/server/subscriptions.ts");
    expect(src).toContain("inScope(s.plan, scope)");
    expect(read("src/lib/jawad/server/jobs.ts")).toContain("server.via");
    expect(read("src/app/api/content/chat/route.ts")).toContain('scope: "content"');
  });
});

describe("«باقات صانع الأفلام» work only in the film maker", () => {
  const film = SUB_PLANS.filter((p) => p.group === "film");
  it("three plans, each limited to «صانع الأفلام» with a clear notice", () => {
    expect(film.map((p) => p.key)).toEqual(["film-start", "film-director", "film-studio"]);
    for (const p of film) {
      expect(p.only).toBe("film");
      expect(p.notice).toContain("صانع الأفلام");
    }
    expect(film.filter((p) => p.basic).map((p) => p.key)).toEqual(["film-director"]);
  });
  it("the number of videos leads (10 seconds each, the share and the slow lane together)", () => {
    const t = Object.fromEntries(film.map((p) => { const f = filmPlanGives(p); return [p.key, [f.videosDay, f.videosWeek, f.videosMonth, f.picturesDay]]; }));
    expect(t).toEqual({ "film-start": [6, 42, 180, 20], "film-director": [12, 84, 360, 30], "film-studio": [12, 84, 360, 60] });
    for (const p of film) expect(p.line).toContain(`حتى ${filmPlanGives(p).videosDay}`.replace(/\d+/g, (d) => d.replace(/\d/g, (x) => "٠١٢٣٤٥٦٧٨٩"[+x])));
  });
  it("the film's 2K sheet is covered and takes two pictures; a general plan still covers standard size only", () => {
    const p = subPass(`sub:film-director:${GPT2}`)!;
    expect(passCovers(p, GPT2, { quality: "medium", resolution: "hi" })).toBe(true);
    expect(subUnits(subPlan("film-director")!, "image", { resolution: "hi", count: 1 })).toBe(2);
    expect(subUnits(subPlan("film-director")!, "image", { resolution: "std", count: 1 })).toBe(1);
    expect(subUnits(subPlan("img")!, "image", { resolution: "hi", count: 1 })).toBe(1);
    expect(passCovers(subPass(`sub:img:${GPT2}`)!, GPT2, { quality: "medium", resolution: "hi" })).toBe(false);
  });
  it("the film maker asks with its scope, and the offers page shows the plans with their terms", () => {
    expect(read("src/lib/film/usage.ts")).toContain('"hold" : "free", undefined, "film")');
    expect(read("src/lib/film/director.ts")).toContain('undefined, "film").catch(() => null)');
    expect(read("src/lib/jawad/server/unlimited.ts")).toContain("unlimitedTicket(userId, generatorId, settings, now, scope)");
    expect(read("src/app/api/film/intake/route.ts")).toContain('scope: "film"');
    expect(read("src/app/jawad-ai/offers/page.tsx")).toContain("<FilmPlans now={now} />");
    expect(read("src/app/jawad-ai/offers/FilmPlans.tsx")).toContain("FILM_TERMS.map");
    expect(read("src/app/jawad-ai/subscriptions/PlanPicker.tsx")).toContain("FILM_TERMS.map");
  });
});

describe("the plans, as the owner approved them", () => {
  it("prices and daily shares", () => {
    const t = Object.fromEntries(SUB_PLANS.map((p) => [p.key, [p.price.week, p.price.month, p.images?.daily ?? 0, p.video?.daily ?? 0, p.robots?.replies ?? 0]]));
    expect(t).toEqual({
      img: [19, 79, 10, 0, 0],
      "img-pro": [59, 229, 30, 0, 0],
      "vid-wan": [99, 389, 0, 60, 0],
      "vid-s20": [139, 549, 0, 60, 0],
      "vid-s25": [209, 829, 0, 60, 0],
      all: [245, 959, 30, 60, 0],
      "bot-lite": [19, 55, 0, 0, 8],
      "bot-sonnet": [39, 159, 0, 0, 20],
      "bot-opus": [79, 309, 0, 0, 20],
      "bot-pro-sonnet": [99, 389, 0, 0, 50],
      "bot-pro-opus": [199, 779, 0, 0, 50],
      carousel: [59, 219, 10, 0, 20],
      "film-start": [95, 399, 10, 30, 20],
      "film-director": [219, 899, 15, 60, 20],
      "film-studio": [379, 1549, 30, 60, 40],
    });
    // the basic ones of pictures and robots are the smaller plans
    expect(SUB_PLANS.filter((p) => p.basic).map((p) => p.key)).toEqual(expect.arrayContaining(["img", "bot-sonnet", "bot-opus"]));
    expect(subPlan("img-pro")?.basic).toBeFalsy();
    // «الشامل» covers the three video branches, and the slow lane is on the cheaper ones
    expect(subPlan("all")!.video).toEqual({ daily: 60, fast: [S25, S20, WAN], slow: [S20, WAN] });
    expect(subPlan("vid-s25")!.video!.slow).not.toContain(S25);
  });

  it("the day starts at midnight Riyadh time (21:00 UTC)", () => {
    const before = Date.parse("2026-11-29T20:59:59Z");
    const after = Date.parse("2026-11-29T21:00:00Z");
    expect(subDay(after)).toBe(subDay(before) + 1);
    expect(nextDayAt(before)).toBe(after);
  });

  it("video past 100 seconds is written in minutes", () => {
    expect(secondsText(60)).toBe("60 ثانية");
    expect(secondsText(100)).toBe("100 ثانية");
    expect(secondsText(420)).toBe("7 دقيقة");
    expect(secondsText(1800)).toBe("30 دقيقة");
  });
});

describe("what a plan covers (the same check as «لامحدود»'s passes)", () => {
  it("pictures at medium or low quality and standard size, on GPT Image 2 and 2.6 (pictures, not SVG)", () => {
    const p = subPass(`sub:img:${GPT2}`)!;
    expect(passCovers(p, GPT2, { quality: "medium", resolution: "std" })).toBe(true);
    expect(passCovers(p, GPT2, { quality: "high", resolution: "std" })).toBe(false);
    expect(passCovers(p, GPT2, { quality: "medium", resolution: "hi" })).toBe(false);
    const q = subPass(`sub:img:${GPT26}`)!;
    expect(passCovers(q, GPT26, { quality: "medium", resolution: "std", variant: "flare" })).toBe(true);
    expect(passCovers(q, GPT26, { quality: "medium", resolution: "std", format: "svg" })).toBe(false);
  });

  it("videos at 480p up to 10 seconds", () => {
    const p = subPass(`sub:vid-s20:${S20}`)!;
    expect(passCovers(p, S20, { resolution: "480p", duration: 10 })).toBe(true);
    expect(passCovers(p, S20, { resolution: "480p", duration: 11 })).toBe(false);
    expect(passCovers(p, S20, { resolution: "720p", duration: 5 })).toBe(false);
    // a generator outside the plan is not covered
    expect(subPass(`sub:vid-wan:${S25}`)).toBeNull();
  });

  it("every page that reads passes reads the plans too", () => {
    expect(unlimitedPass(`sub:all:${WAN}`)?.sub).toBe(true);
    expect(unlimitedPass(`sub:all:${WAN}`, true)).toBeNull();
    expect(subPassKeys(subPlan("all")!)).toEqual(expect.arrayContaining([`sub:all:${GPT2}`, `sub:all:${GPT26}`, `sub:all:${S25}`, `sub:all:${S20}`, `sub:all:${WAN}`]));
  });
});

describe("never a loss on someone who uses the whole daily share every day", () => {
  const sar = (centi: number) => (centi / 100 / 100) * (3.75 / getPricing().usdToSar); // hundredths of a halala of cost → riyals
  const costOf = (id: string, settings: Record<string, unknown>) => {
    const g = generatorById(id)!;
    const e = evaluate(g, { settings, prompt: "x".repeat(400), instructions: "", refStyle: "none", refs: [] } as never, priceTable(g, undefined));
    if (!e.price.ok) throw new Error(`${id}: ${e.price.reason}`);
    return sar(e.price.lines.reduce((n, l) => n + l.centi, 0));
  };
  const picture = Math.max(costOf(GPT2, { quality: "medium", resolution: "std", aspect: "1:1", count: 1 }), costOf(GPT26, { quality: "medium", resolution: "std", aspect: "1:1", count: 1, variant: "sunburst", format: "png" }));
  const second = (id: string) => costOf(id, { resolution: "480p", duration: 5, ratio: "9:16", audio: true }) / 5;

  it.each(SUB_PLANS.map((p) => [p.key, p] as const))("%s", (_k, p) => {
    for (const period of ["week", "month"] as SubPeriod[]) {
      const days = PERIOD_DAYS[period];
      let day = 0;
      if (p.images) day += p.images.daily * picture;
      if (p.video) day += p.video.daily * Math.max(...p.video.fast.map(second));
      // (the film plans count replies by number: this is their day when the replies are typical, not a ceiling — the owner's choice)
      if (p.robots) day += robotDailyUsd(p.robots) * 3.75;
      // the plan's price covers the full share every day of the period (and a margin on the weekly one)
      expect(p.price[period], `${p.key} ${period}: ${(day * days).toFixed(1)}`).toBeGreaterThan(day * days * (period === "week" ? 1.1 : 1));
    }
  });

  it("a robots plan's day is its replies × one typical reply of its mind", () => {
    const opus = CLAUDE_MODELS.find((m) => m.key === "opus")!;
    expect(robotDailyUsd(subPlan("bot-opus")!.robots!)).toBeCloseTo(20 * typicalReplyUsd(opus), 6);
  });
});

describe("wired wherever a generation or a reply is made", () => {
  it("the engine every place asks («لامحدود»'s) answers for the plans", () => {
    const u = read("src/lib/jawad/server/unlimited.ts");
    expect(u).toContain("return subTicket(userId, generatorId, settings, now, scope)");
    expect(u).toContain("return subFit(userId, generatorId, settings, now, scope)");
    expect(u).toContain("plansStatus(userId, now)");
    expect(read("src/lib/jawad/server/jobs.ts")).toContain('unlim.pass.sub ? "اشتراك" : "لامحدود"');
  });

  it("the robots: every chat, حيدرة كت's حيدرا ماكس and the film maker's Claude work", () => {
    expect(read("src/lib/claude-run.ts")).toContain("robotSub(user.id, model.key, undefined, options.scope)");
    expect(read("src/lib/editor/pricing.ts")).toContain("robotSub(who.id, model.key)");
    expect(read("src/lib/film/usage.ts")).toContain('input.service === "anthropic" ? await robotSub(payer.id, currentClaude().key, undefined, "film")');
  });

  it("buying, the bar, the page, the dashboard and «مجاني» on the buttons", () => {
    expect(read("src/lib/credits/checkout.ts")).toContain('"sub"');
    expect(read("src/lib/credits/checkout-settle.ts")).toContain("settleSubPayment(ref, p)");
    expect(read("src/app/jawad-ai/layout.tsx")).toContain("<SubsBar />");
    expect(read("src/app/jawad-ai/subscriptions/page.tsx")).toContain("<PlanPicker");
    expect(read("src/components/jawad/admin/AdminNav.tsx")).toContain("/jawad-ai/admin/subscriptions");
    expect(read("src/components/jawad/studio/Studio.tsx")).toContain("📅 اشتراكك: هذا التوليد مجاني");
    expect(read("src/app/film/[id]/sheets/SheetsWorkspace.tsx")).toContain('planFree ? "مجاني ⚡"');
  });
});

describe("the robots picker tells what a plan makes free (not only a price)", async () => {
  const { planStatus } = await import("@/components/robots/useRobotPlan");
  const carousel = { models: ["sonnet"] as ("sonnet" | "opus" | "haiku" | "fable")[], repliesLeft: 12, slowLeft: 100 };

  it("a covered mind is free, an uncovered one is paid from the wallet, «الخفيف» is free", () => {
    expect(planStatus(carousel, "sonnet")).toBe("free");
    expect(planStatus(carousel, "opus")).toBe("paid");
    expect(planStatus(carousel, "haiku")).toBe("free");
    expect(planStatus(null, "sonnet")).toBe("paid");
  });

  it("after the day's share the covered mind answers with «الخفيف» for free, and then it is paid", () => {
    expect(planStatus({ ...carousel, repliesLeft: 0 }, "sonnet")).toBe("slow");
    expect(planStatus({ ...carousel, repliesLeft: 0, slowLeft: 0 }, "sonnet")).toBe("paid");
  });

  it("the page sends the plan's minds and part of the site, and the content maker asks for its scope", () => {
    expect(read("src/lib/jawad/server/subscriptions.ts")).toContain("per: r.per, models: r.models");
    expect(read("src/components/jawad/content/ContentChat.tsx")).toContain('scope="content"');
  });
});

describe("«حيدرا ماكس» inside «صانع المحتوى» is under the carousel plan too", () => {
  it("the slides it draws for the content maker carry the part of the site, so a plan that works only there covers them", () => {
    const pic = read("src/lib/claude-code/picture.ts");
    expect(pic).toContain('{ price: "max", scope }');
    expect(pic).toContain('b.from === "content" ? "content" : undefined');
    // every call of the picture's program (write, fix, review) passes it
    expect(pic.match(/scopeOf\(b\)\)/g)?.length).toBe(3);
    // the content maker draws with «الرشيق», the mind the carousel plan covers
    expect(read("src/components/jawad/content/ContentChat.tsx")).toContain('const HAIDARA_MODEL = "claude-sonnet-5-5"');
    expect(subPlan("carousel")!.robots!.models).toContain("sonnet");
    expect(subPlan("carousel")!.only).toBe("content");
  });
});

describe("the content maker's drawing goes on by itself after the network cut it", () => {
  it("a «تعذّر الاتصال» stop is taken up again on return (three times at most), and the screen stays awake while drawing", () => {
    const c = read("src/components/jawad/content/ContentChat.tsx");
    expect(c).toContain("autoTries.current.set(id, tries + 1)");
    expect(c).toContain("tries < 3");
    expect(c).toContain('document.addEventListener("visibilitychange", go)');
    expect(c).toContain('navigator.wakeLock.request("screen")');
    // only for the network, never for the person's stop or a wallet that ran out
    expect(c).toContain('e.name !== "AbortError" && /^تعذّر الاتصال/.test(e.message)');
  });
});
