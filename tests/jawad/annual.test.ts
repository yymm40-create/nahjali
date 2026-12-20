import { describe, expect, it } from "vitest";
import { ANNUAL, ANNUAL_SAVE_PCT, ANNUAL_TOTAL_SAR, annualLeftover, annualMonthAt, annualMonthsDue } from "@config/jawad/annual";
import { UNLIMITED_PASSES, cycleFast, passScale, unlimitedPass } from "@config/jawad/unlimited";

describe("الخطة السنوية", () => {
  it("is 1200 for 1500 of balance, 125 a month", () => {
    expect(ANNUAL.priceSar).toBe(1200);
    expect(ANNUAL_TOTAL_SAR).toBe(1500);
    expect(ANNUAL_SAVE_PCT).toBe(20);
  });

  it("lands each month on the day of the purchase (the 31st on a short month's last day)", () => {
    const paid = Date.parse("2026-01-31T10:00:00Z");
    expect(new Date(annualMonthAt(paid, 0)).toISOString()).toBe("2026-01-31T10:00:00.000Z");
    expect(new Date(annualMonthAt(paid, 1)).toISOString()).toBe("2026-02-28T10:00:00.000Z");
    expect(new Date(annualMonthAt(paid, 2)).toISOString()).toBe("2026-03-31T10:00:00.000Z");
    expect(new Date(annualMonthAt(paid, 12)).toISOString()).toBe("2027-01-31T10:00:00.000Z");
  });

  it("counts the months that landed", () => {
    const paid = Date.parse("2026-12-21T12:00:00Z");
    expect(annualMonthsDue(paid, paid)).toBe(1);
    expect(annualMonthsDue(paid, Date.parse("2027-01-21T11:59:00Z"))).toBe(1);
    expect(annualMonthsDue(paid, Date.parse("2027-01-21T12:00:00Z"))).toBe(2);
    expect(annualMonthsDue(paid, Date.parse("2030-01-01T00:00:00Z"))).toBe(12);
  });

  it("takes back only what is left of the month, never more than the wallet", () => {
    expect(annualLeftover(12500, 0, 50000)).toBe(12500);
    expect(annualLeftover(12500, 4000, 50000)).toBe(8500);
    expect(annualLeftover(12500, 20000, 50000)).toBe(0);
    expect(annualLeftover(12500, 0, 3000)).toBe(3000);
    expect(annualLeftover(12500, -500, 50000)).toBe(12500);
  });

  it("gives the anime gift as a hidden pass: Kling 4.5 at 480p, 130 seconds a cycle, never sold", () => {
    const p = unlimitedPass(ANNUAL.giftPass);
    expect(p?.generatorId).toBe("kling-4.5");
    expect(p && cycleFast("video", ANNUAL.giftHours, passScale(p))).toBe(ANNUAL.giftFastSec);
    expect(UNLIMITED_PASSES.some((x) => x.key === ANNUAL.giftPass)).toBe(false);
    expect(unlimitedPass(ANNUAL.giftPass, true)).toBeNull();
  });
});
