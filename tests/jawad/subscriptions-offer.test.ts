// «مب عرض واحد عرضين!!» (the owner, 2 December 2026): 15% off every weekly and monthly plan for 3 days, decided by the server's clock —
// the amount charged, the check on the payment and the pages all go through the same functions, and it ends by itself.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { SUB_OFFER, SUB_PLANS, subOfferEnd, subOfferOn, subOfferPaidOk, subOfferStart, subPrice, subPlan } from "@config/jawad/subscriptions";

const read = (p: string) => readFileSync(p, "utf8");
const H = 3600_000;

describe("the offer's clock", () => {
  it("is 3 days (72 hours), 15%, and the headline is exactly the owner's", () => {
    expect(SUB_OFFER.hours).toBe(72);
    expect(SUB_OFFER.percent).toBe(15);
    expect(SUB_OFFER.headline).toBe("مب عرض واحد عرضين!!");
    expect(subOfferEnd() - subOfferStart()).toBe(72 * H);
  });
  it("is on from its start to its end, and not before or after", () => {
    expect(subOfferOn(subOfferStart() - 1)).toBe(false);
    expect(subOfferOn(subOfferStart())).toBe(true);
    expect(subOfferOn(subOfferEnd() - 1)).toBe(true);
    expect(subOfferOn(subOfferEnd())).toBe(false);
  });
});

describe("the price while it is on", () => {
  const mid = () => subOfferStart() + 10 * H;
  it("is exactly 15% less on every plan, weekly and monthly, with the full price kept to strike", () => {
    for (const p of SUB_PLANS)
      for (const period of ["week", "month"] as const) {
        const full = p.price[period] * 100;
        const x = subPrice(p, period, mid());
        expect(x.was).toBe(full);
        expect(x.halalas).toBe((full * 85) / 100);
        expect(Number.isInteger(x.halalas)).toBe(true);
        expect(x.halalas).toBeGreaterThanOrEqual(100);
      }
  });
  it("goes back to the usual price by itself, before and after", () => {
    const p = subPlan("img")!;
    expect(subPrice(p, "week", subOfferStart() - 1)).toEqual({ halalas: 1900, was: null });
    expect(subPrice(p, "month", subOfferEnd())).toEqual({ halalas: 7900, was: null });
    expect(subPrice(p, "week", mid()).halalas).toBe(1615);
  });
});

describe("a payment at the offer's price", () => {
  const p = subPlan("img")!;
  it("is accepted only at that price, made inside the offer (a few minutes of grace for the card)", () => {
    expect(subOfferPaidOk(p, "week", 1615, subOfferStart() + H)).toBe(true);
    expect(subOfferPaidOk(p, "week", 1615, subOfferEnd() + 5 * 60_000)).toBe(true);
    expect(subOfferPaidOk(p, "week", 1615, subOfferEnd() + SUB_OFFER.graceMs + 1)).toBe(false);
    expect(subOfferPaidOk(p, "week", 1615, subOfferStart() - 1)).toBe(false);
    expect(subOfferPaidOk(p, "week", 1900, subOfferStart() + H)).toBe(false);
    expect(subOfferPaidOk(p, "week", 1000, subOfferStart() + H)).toBe(false);
    expect(subOfferPaidOk(p, "week", 1615, NaN)).toBe(false);
  });
});

describe("the server, not the page, decides what is charged", () => {
  const src = read("src/lib/jawad/server/subscriptions.ts");
  it("the checkout amount comes from subPrice and the ticket ends with the offer", () => {
    expect(src).toContain("subPrice(plan, periodRaw, now)");
    expect(src).toContain("a: price.halalas");
    expect(src).toContain("subOfferEnd() - now");
  });
  it("a payment made at the offer's price is marked and checked against the offer", () => {
    expect(src).toContain('offer ? "|o" : ""');
    expect(src).toContain('flag === "o" ? subOfferPaidOk(');
  });
  it("the client never sends a price (the plan and the period only)", () => {
    const route = read("src/app/api/jawad/subscriptions/route.ts");
    expect(route).toContain("b.plan, b.period");
    expect(route).not.toMatch(/b\.(price|amount)/);
  });
});
