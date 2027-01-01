import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

// «كود فتح الدورة» (1 January 2027): whoever writes the owner's code has the course on his account exactly as a buyer has, and the
// course's other codes work for him. Against small tables in memory. (The codes here are made up: the real ones are only in /admin.)
type Row = Record<string, unknown>;
const h = vi.hoisted(() => ({ tables: {} as Record<string, Row[]>, signed: null as { id: string; email: string } | null }));

vi.mock("@/lib/supabase/admin", () => ({
  listAllUsers: async () => [{ id: "u1", email: "New@Example.com", user_metadata: { full_name: "سالم", jw_phone: "0500000000" } }],
  createAdminClient: () => ({
    from: (table: string) => {
      const rows = () => (h.tables[table] ??= []);
      const key = (r: Row) => (table === "learn_grants" ? `${r.course_id}|${r.email}` : String(r.key ?? r.id));
      const tests: ((r: Row) => boolean)[] = [];
      let op = "select";
      let v: Row = {};
      let skip = false;
      const run = () => {
        const old = rows().find((r) => key(r) === key(v));
        if (op === "insert" && old) return { data: null, count: 0, error: { code: "23505", message: "duplicate" } };
        if (op === "insert" || (op === "upsert" && !old)) rows().push({ ...v });
        else if (op === "upsert" && old && !skip) Object.assign(old, v);
        if (op !== "select") return { data: null, count: 1, error: null };
        const hit = rows().filter((r) => tests.every((t) => t(r)));
        return { data: hit, count: hit.length, error: null };
      };
      const one = async () => ((r) => ({ ...r, data: (r.data as Row[] | null)?.[0] ?? null }))(run());
      const q: Record<string, unknown> = {
        select: () => q, order: () => q, limit: () => q, range: () => q, gte: () => q,
        insert: (x: Row) => ((op = "insert"), (v = x), q),
        upsert: (x: Row, o?: { ignoreDuplicates?: boolean }) => ((op = "upsert"), (v = x), (skip = !!o?.ignoreDuplicates), q),
        eq: (k: string, x: unknown) => (tests.push((r) => r[k] === x), q),
        in: (k: string, x: unknown[]) => (tests.push((r) => x.includes(r[k])), q),
        like: (k: string, x: string) => (tests.push((r) => String(r[k]).startsWith(x.replace("%", ""))), q),
        maybeSingle: one, single: one,
        then: (ok: (x: unknown) => unknown, no?: (e: unknown) => unknown) => Promise.resolve(run()).then(ok, no),
      };
      return q;
    },
  }),
}));
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: h.signed } }) } }) }));
vi.mock("@/lib/access", () => ({ unlimitedFor: async () => false, hasAnyAccess: async () => false, forgetAccess: () => {}, codeFromRow: (r: Row) => r }));
vi.mock("@/lib/coins", () => ({ grantCoins: async () => 0, giftCoinsOnce: async () => false, atCostFor: async () => false, loadPricing: async () => ({}) }));
vi.mock("@/lib/jawad/server/unlimited", () => ({ unlimitedStatus: async () => [] }));
vi.mock("@/lib/course/settings", () => ({ loadSettings: async () => ({}) }));
vi.mock("@/lib/course/telegram", () => ({ notifyTransfer: async () => true, notifyPaid: async () => true }));
vi.mock("@/lib/course/page-store", () => ({ loadPages: async () => new Map(), opensOf: async () => "" }));

const { default: CourseOpenSwitch } = await import("@/app/admin/CourseOpenSwitch");
const { openByCode, openCodeAdmin, setOpenCode } = await import("@/lib/course/open-code");
const { inCourse } = await import("@/lib/course/orders");
const trial = await import("@/lib/film/course-trial");
const price = await import("@/lib/film/course-price");
const { redeemCode } = await import("@/lib/redeem-code");
const route = await import("@/app/api/course/code/route");

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const WORD = "test-open-5";
const U = { id: "u1", email: "New@Example.com" };
const open = (on = true, word = WORD) => setOpenCode({ on, word, course: A }, "owner");
const said = (p: Promise<unknown>) => p.then(() => "ok", (e: { status?: number }) => e.status);
const ask = (code: string) => route.POST(new Request("https://x/api/course/code", { method: "POST", body: JSON.stringify({ courseId: A, code }) }));

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  h.signed = null;
  h.tables = { learn_courses: [{ id: A, title: "الدورة", unlock: [] }, { id: B, title: "غيرها", unlock: [] }], learn_codes: [{ id: "c1", course_id: A, code: "SALE10", price_sar: 70 }] };
});

describe("كود فتح الدورة", () => {
  it("opens the one course, and not another", async () => {
    await open();
    expect(await openByCode(U, " TEST-Open-٥ ")).toEqual({ title: "الدورة", link: `/jawad-ai/learn/${A}` });
    expect(await inCourse(A, U.email)).toBe(true);
    expect(await inCourse(B, U.email)).toBe(false);
  });
  it("makes the course's other codes work, as they do for a buyer", async () => {
    await open();
    await trial.setCourseOffer({ on: true, word: "test-trial-1", course: A }, "owner");
    await price.setPriceOffer({ on: true, word: "test-price-1", course: A }, "owner");
    expect(await said(price.enterCourseCode(U, "test-trial-1"))).toBe(403);
    expect(await price.enterCourseCode(U, WORD)).toMatchObject({ opened: { title: "الدورة" } });
    expect(await price.enterCourseCode(U, "test-trial-1")).toHaveProperty("until");
    expect(await price.enterCourseCode(U, "test-price-1")).toEqual({ price: true });
    expect(await price.hasCoursePrice(U)).toBe(true);
  });
  it("leaves a buyer as he is, and writing it twice adds nobody", async () => {
    await open();
    h.tables.learn_grants = [{ course_id: A, email: "buyer@x.com", granted_by: "شراء" }];
    await openByCode({ email: "buyer@x.com" }, WORD);
    await openByCode(U, WORD);
    await openByCode(U, WORD);
    expect(h.tables.learn_grants.map((g) => g.granted_by)).toEqual(["شراء", "كود الدورة"]);
    expect((await openCodeAdmin()).people.map((p) => p.email)).toEqual(["new@example.com"]);
  });
  it("shows the owner who wrote it, when, and which of the other codes they used", async () => {
    await open();
    expect((await openCodeAdmin()).people).toEqual([]);
    await openByCode(U, WORD);
    h.tables.learn_grants[0].created_at = "2027-01-01T10:00:00Z";
    await price.setPriceOffer({ on: true, word: "test-price-1", course: A }, "owner");
    await price.enterCourseCode(U, "test-price-1");
    const now = await openCodeAdmin();
    expect(now.people).toEqual([{ name: "سالم", phone: "0500000000", email: "new@example.com", at: "2027-01-01T10:00:00Z", course: "الدورة", trial: false, price: true }]);
    const page = renderToStaticMarkup(createElement(CourseOpenSwitch, { initial: now }));
    for (const t of ["سالم", "new@example.com", "0500000000", "فعّل سعر الدورة"]) expect(page).toContain(t);
    expect(page).not.toContain("فعّل التجربة المجانية");
  });
  it("stopped: new people are refused, and who has it keeps it", async () => {
    await open();
    await openByCode(U, WORD);
    await open(false);
    expect(await openByCode({ email: "late@x.com" }, WORD)).toBeNull();
    expect(await inCourse(A, "late@x.com")).toBe(false);
    expect(await inCourse(A, U.email)).toBe(true);
  });
  it("is refused with no sign-in, and a wrong or empty one opens nothing", async () => {
    expect(await openByCode(U, WORD)).toBeNull();
    await open();
    expect(await said(openByCode(null, WORD))).toBe(401);
    for (const w of ["", "x", "test-open-6", null]) expect(await openByCode(U, w)).toBeNull();
    expect(h.tables.learn_grants ?? []).toEqual([]);
  });
  it("is never the text of another code of the course", async () => {
    await price.setPriceOffer({ on: true, word: "test-price-1", course: A }, "owner");
    expect(await said(open(true, "test-price-1"))).toBe(400);
    expect(await said(open(true, "sale10"))).toBe(400);
  });
  it("works on the sale page beside the discount codes", async () => {
    await open();
    expect(await (await ask("sale10")).json()).toEqual({ code: "SALE10", price: 70 });
    expect((await ask(WORD)).status).toBe(401);
    h.signed = { id: U.id, email: U.email };
    expect(await (await ask(WORD)).json()).toEqual({ opened: { title: "الدورة", link: `/jawad-ai/learn/${A}` } });
    expect((await ask("nothing9")).status).toBe(400);
  });
  it("works in «عندي كود»", async () => {
    await open();
    const r = await redeemCode(U, WORD);
    expect(r.welcome).toHaveLength(2);
    expect(await inCourse(A, U.email)).toBe(true);
    expect(await said(redeemCode(U, "nothing9"))).toBe(403);
  });
});
