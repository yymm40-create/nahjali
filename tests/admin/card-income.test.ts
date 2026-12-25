import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({}) }));

import { rememberedPayments, sumOtherIncome } from "@/lib/credits/card-income";

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

describe("the card payments the profit page did not see", () => {
  it("adds «لامحدود», subscriptions, the annual plan, the offer and plain payments, a kind at a time", () => {
    const r = sumOtherIncome(
      [
        { kind: "unlim", amount: 10_900, at: "2026-12-10T10:00:00Z" },
        { kind: "unlim", amount: 1_900, at: "2026-12-12T10:00:00Z" },
        { kind: "sub", amount: 89_900, at: "2026-12-11T10:00:00Z" },
        { kind: "pay", amount: 10_000, at: "2026-12-20T10:00:00Z" },
      ],
      null,
    );
    expect(r.total).toBe(112_700);
    expect(r.kinds.map((k) => [k.kind, k.halalas, k.count])).toEqual([
      ["unlim", 12_800, 2],
      ["sub", 89_900, 1],
      ["pay", 10_000, 1],
    ]);
  });

  it("never counts a top-up or a course twice: those come from their own orders", () => {
    const r = sumOtherIncome(
      [
        { kind: "credits", amount: 5_000, at: "2026-12-10T10:00:00Z" },
        { kind: "course", amount: 9_900, at: "2026-12-10T10:00:00Z" },
        { kind: "sub", amount: 9_500, at: "2026-12-10T10:00:00Z" },
      ],
      null,
    );
    expect(r.total).toBe(9_500);
  });

  it("keeps to the range, and says how many amounts are not known", () => {
    const lines = [
      { kind: "unlim", amount: 4_900, at: "2026-11-26T10:00:00Z" },
      { kind: "unlim", amount: 6_900, at: "2026-12-20T10:00:00Z" },
    ];
    expect(sumOtherIncome(lines, "2026-12-01T00:00:00Z").total).toBe(6_900);
    expect(sumOtherIncome(lines, "2026-12-01T00:00:00Z", 3).unknown).toBe(3);
  });

  it("finds the old payments from what each purchase remembers, and leaves gifts and codes out", () => {
    const found = rememberedPayments({
      unlimited: [
        {
          key: "unlimited:u1",
          value: {
            bought: [
              { pass: "p", hours: 24, paidAt: "2026-12-01T00:00:00Z", paymentId: id(1) },
              { pass: "p", hours: 12, paidAt: "2026-12-02T00:00:00Z", paymentId: "gift:abc", gift: { hours: 5 } },
            ],
          },
        },
      ],
      subs: [{ key: "subs:u1", value: { bought: [{ plan: "x", period: "week", start: "2026-12-03T00:00:00Z", end: "2026-12-10T00:00:00Z", paymentId: id(2) }, { plan: "trial", period: "week", start: "2026-12-03T00:00:00Z", end: "2026-12-04T00:00:00Z", paymentId: "code:ali14" }] } }],
      annual: [{ key: "annual:u2", value: { bought: [{ paymentId: id(3), paidAt: "2026-12-04T00:00:00Z" }] } }],
      tgpaid: [
        { key: `tgpaid:${id(4)}`, value: { kind: "pay", at: "2026-12-05T00:00:00Z" } },
        { key: `tgpaid:${id(5)}`, value: { kind: "credits", at: "2026-12-05T00:00:00Z" } },
        { key: `tgpaid:${id(1)}`, value: { kind: "unlim", at: "2026-12-01T00:00:05Z" } },
      ],
    });
    expect([...found].map(([k, v]) => [k, v.kind])).toEqual([
      [id(1), "unlim"],
      [id(2), "sub"],
      [id(3), "annual"],
      [id(4), "pay"],
    ]);
    expect(found.get(id(1))!.at).toBe("2026-12-01T00:00:00Z");
  });
});
