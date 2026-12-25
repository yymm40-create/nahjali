import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({ rows: new Map<string, unknown>(), calls: [] as { url: string; method: string; body: Record<string, unknown> | null; auth: string }[], answer: (() => ({ status: 200, body: {} })) as (url: string, method: string) => { status: number; body: unknown } }));
vi.mock("@/lib/supabase/admin", () => ({
  createAdminClient: () => ({
    from: () => ({
      insert: async (r: { key: string; value: unknown }) => (h.rows.has(r.key) ? { error: { code: "23505" } } : (h.rows.set(r.key, r.value), { error: null })),
      delete: () => ({ eq: async (_: string, k: string) => (h.rows.delete(k), { error: null }) }),
      select: () => ({ eq: (_: string, k: string) => ({ maybeSingle: async () => ({ data: h.rows.has(k) ? { value: h.rows.get(k) } : null, error: null }) }) }),
    }),
  }),
}));
import { bnplFor, bnplPayment, bnplRefused, ensureBnplWebhook, saudiMobile, startBnpl } from "@/lib/credits/bnpl";
import { formPaymentPaid, landing, type Ticket } from "@/lib/credits/checkout";
import { rulesFor } from "@/lib/rate-limit";
import { OWNER_EMAILS } from "@config/site";

const PID = "11111111-1111-4111-8111-111111111111";
const T: Ticket = { k: "credits", ref: "22222222-2222-4222-8222-222222222222", a: 11900, d: "رصيد", back: "/jawad-ai/credits?cancelled=1", exp: Date.now() + 1e6 };
const buyer = { name: "سارة أحمد علي", phone: "500000001", email: "a@b.co" };
const start = (p: "tabby" | "tamara") => startBnpl(p, T, "tok", buyer, "https://x.test", false);
const ourId = () => [...h.rows.keys()].find((k) => k.startsWith("bnpl:"))!.slice(5);

beforeEach(() => {
  h.rows.clear();
  h.calls.length = 0;
  vi.unstubAllEnvs();
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.stubEnv("TABBY_SECRET_KEY", "sk_live");
  vi.stubEnv("TABBY_MERCHANT_CODE", "JW");
  vi.stubEnv("TAMARA_API_TOKEN", "tok");
  vi.stubEnv("TAMARA_ENV", "live");
  vi.stubGlobal("fetch", async (url: string, i: { method: string; body?: string; headers: Record<string, string> }) => {
    h.calls.push({ url, method: i.method, body: i.body ? JSON.parse(i.body) : null, auth: i.headers.authorization });
    const a = h.answer(url, i.method);
    return new Response(JSON.stringify(a.body), { status: a.status });
  });
});

describe("تابي وتمارا", () => {
  it("shows a way only with its keys, and test keys to the owners and named testers only", () => {
    expect(bnplFor(null)).toEqual(["tabby", "tamara"]);
    vi.stubEnv("TABBY_SECRET_KEY", "sk_test_1");
    vi.stubEnv("TAMARA_ENV", "");
    vi.stubEnv("BNPL_TEST_EMAILS", "qa@tabby.ai");
    expect(bnplFor(null)).toEqual([]);
    expect(bnplFor("buyer@x.co")).toEqual([]);
    expect(bnplFor("QA@tabby.ai")).toEqual(["tabby", "tamara"]);
    expect(bnplFor(OWNER_EMAILS[0])).toEqual(["tabby", "tamara"]);
    vi.stubEnv("TABBY_MERCHANT_CODE", "");
    vi.stubEnv("TAMARA_API_TOKEN", "");
    expect(bnplFor(OWNER_EMAILS[0])).toEqual([]);
  });

  it("reads a Saudi mobile however it is written", () => {
    for (const x of ["0500000001", "٠٥٠٠٠٠٠٠٠١", "+966 50 000 0001", "00966500000001", "500000001"]) expect(saudiMobile(x), x).toBe("500000001");
    for (const x of ["+96512345678", "0400000001", "", null]) expect(saudiMobile(x)).toBeNull();
  });

  it("tabby: a paid payment is captured once, in full, and settles as this purchase only", async () => {
    h.answer = () => ({ status: 200, body: { status: "created", payment: { id: PID }, configuration: { available_products: { installments: [{ web_url: "https://checkout.tabby.sa/x" }] } } } });
    expect(await start("tabby")).toEqual({ url: "https://checkout.tabby.sa/x" });
    const id = ourId();
    const sent = h.calls[0].body as { payment: { amount: string; order: { reference_id: string } } };
    expect(h.calls[0].url).toBe("https://api.tabby.sa/api/v2/checkout");
    expect([sent.payment.amount, sent.payment.order.reference_id]).toEqual(["119.00", id]);
    expect(JSON.stringify([...h.rows.values()])).not.toContain(buyer.phone); // the buyer's details are not kept

    const pay = { id: PID, status: "AUTHORIZED", amount: "119", currency: "SAR", order: { reference_id: id }, captures: [] as unknown[], refunds: [] };
    h.answer = (url, m) => {
      if (m === "POST" && url.endsWith("/captures")) Object.assign(pay, { status: "CLOSED", captures: [{ amount: "119.00" }] });
      return { status: 200, body: pay };
    };
    const p = (await bnplPayment(id))!;
    expect(formPaymentPaid(p, "credits", T.ref, 11900)).toBe(true);
    expect(formPaymentPaid(p, "credits", "another", 11900)).toBe(false);
    await bnplPayment(id);
    expect(h.calls.filter((c) => c.url.endsWith("/captures")).map((c) => c.body)).toEqual([{ amount: "119.00", reference_id: `capture-${id}` }]);
  });

  it("tabby: unfinished, cancelled, refunded, or another payment's data is never paid", async () => {
    h.answer = () => ({ status: 200, body: { status: "created", payment: { id: PID }, configuration: { available_products: { installments: [{ web_url: "https://c.x/" }] } } } });
    await start("tabby");
    const id = ourId();
    const good = { id: PID, status: "CLOSED", amount: "119.00", currency: "SAR", order: { reference_id: id }, captures: [{ amount: "119.00" }], refunds: [] };
    for (const bad of [{ status: "CREATED", captures: [] }, { status: "REJECTED", captures: [] }, { captures: [] }, { captures: [{ amount: "50" }] }, { refunds: [{ amount: "119.00" }] }, { amount: "1.00" }, { currency: "AED" }, { id: "x" }, { order: { reference_id: "x" } }]) {
      h.answer = () => ({ status: 200, body: { ...good, ...bad } });
      expect((await bnplPayment(id))!.status, JSON.stringify(bad)).toBe("unpaid");
    }
    expect(await bnplPayment("33333333-3333-4333-8333-333333333333")).toBeNull();
    // approved but the capture failed: an error, so the webhook is sent again
    h.answer = (_u, m) => (m === "POST" ? { status: 500, body: {} } : { status: 200, body: { ...good, status: "AUTHORIZED", captures: [] } });
    await expect(bnplPayment(id)).rejects.toThrow("not captured");
  });

  it("tamara: approved → authorised → captured", async () => {
    h.answer = () => ({ status: 200, body: { order_id: PID, checkout_url: "https://checkout.tamara.co/x" } });
    await start("tamara");
    const id = ourId();
    expect(h.calls[0].url).toBe("https://api.tamara.co/checkout");
    const o = { order_id: PID, order_reference_id: id, status: "approved", total_amount: { amount: 119, currency: "SAR" } };
    h.answer = (url, m) => {
      if (m === "POST") o.status = url.endsWith("/authorise") ? "authorised" : "fully_captured";
      return { status: 200, body: o };
    };
    expect((await bnplPayment(id))!.status).toBe("paid");
    o.status = "declined";
    expect((await bnplPayment(id))!.status).toBe("unpaid");
  });

  it("a refusal has the provider's words, and a provider that does not answer never hides the way", async () => {
    h.answer = () => ({ status: 200, body: { status: "rejected", configuration: { available_products: {}, products: { installments: { rejection_reason: "order_amount_too_low" } } } } });
    expect(await start("tabby")).toMatchObject({ refused: expect.stringContaining("الحد الأدنى") });
    expect(h.rows.size).toBe(0);
    expect(await bnplRefused("tabby", 100, buyer)).toContain("الحد الأدنى");
    h.answer = () => ({ status: 500, body: {} });
    expect(await bnplRefused("tabby", 100, buyer)).toBeNull();
  });

  it("registers its webhook once per key, and tries again after a failure", async () => {
    h.answer = () => ({ status: 500, body: {} });
    await ensureBnplWebhook("tabby", "https://x.test");
    h.answer = () => ({ status: 200, body: {} });
    await ensureBnplWebhook("tabby", "https://x.test");
    await ensureBnplWebhook("tabby", "https://x.test");
    expect(h.calls.length).toBe(2);
  });

  it("lands the free-amount payer on a page that reads this gateway, and limits the routes", () => {
    expect(landing("pay", true, { paymentId: PID, bnpl: true })).toBe(`/jawad-ai/pay/done?bnpl=${PID}`);
    expect(rulesFor("/api/checkout/bnpl", "POST").some((r) => r.key === "bnpl")).toBe(true);
    expect(rulesFor("/api/checkout/bnpl/webhook", "POST").some((r) => r.key === "bnpl-hook")).toBe(true);
  });
});
