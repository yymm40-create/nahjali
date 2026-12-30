import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, firstName, pairMark, readOrderCode, readSettings, type CourseSettings } from "@config/course";
import { SITE_URL } from "@config/site";

// «ادفع عن الاثنين» (30 December 2026): one of the two pays for both in one order, and the other takes their place from a link — the
// price is the page's own code for two (which never leaves the server), one person per link, and nobody pays twice for a course they
// have. Against a small in-memory database that refuses a second row with the same key, as the real one does.
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const UNIQUE: Record<string, (r: Row) => string> = { jawad_settings: (r) => String(r.key), learn_grants: (r) => `${r.course_id}|${r.email}` };
/** the next write to this table fails (the database was away for a moment) */
let failOnce = "";
let seq = 0;

function builder(table: string) {
  const st = { op: "select", filters: [] as ((r: Row) => boolean)[], patch: {} as Row, limit: 1e9, desc: "" };
  const run = (): { data: Row[]; error: null | { code: string; message: string } } => {
    const rows = (tables[table] ??= []);
    if (st.op !== "select" && failOnce === table) {
      failOnce = "";
      return { data: [], error: { code: "57P01", message: "terminating connection" } };
    }
    const same = UNIQUE[table] ? rows.find((r) => UNIQUE[table](r) === UNIQUE[table](st.patch)) : undefined;
    if (st.op === "insert" && same) return { data: [], error: { code: "23505", message: "duplicate key value violates unique constraint" } };
    if (st.op === "upsert" && same) return { data: [Object.assign(same, st.patch)], error: null };
    if (st.op === "insert" || st.op === "upsert") {
      const made = table === "course_orders" ? { id: `0000000a-0000-4000-8000-${String(++seq).padStart(12, "0")}`, created_at: new Date(1_800_000_000_000 + seq).toISOString(), status: "started", note: "", code: "", bonus_granted_at: null, transferred_at: null, confirmed_at: null } : {};
      const r = { ...made, ...structuredClone(st.patch) };
      rows.push(r);
      return { data: [r], error: null };
    }
    let hit = rows.filter((r) => st.filters.every((f) => f(r)));
    if (st.op === "update") hit.forEach((r) => Object.assign(r, structuredClone(st.patch)));
    if (st.desc) hit = [...hit].sort((a, b) => (String(a[st.desc]) < String(b[st.desc]) ? 1 : -1));
    return { data: hit.slice(0, st.limit), error: null };
  };
  const one = async () => {
    const { data, error } = run();
    return { data: data[0] ?? null, error };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    insert: (p: Row) => ((st.op = "insert"), (st.patch = p), q),
    upsert: (p: Row) => ((st.op = "upsert"), (st.patch = p), q),
    update: (p: Row) => ((st.op = "update"), (st.patch = p), q),
    eq: (k: string, v: unknown) => (st.filters.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => (st.filters.push((r) => v.includes(r[k])), q),
    is: (k: string, v: unknown) => (st.filters.push((r) => (r[k] ?? null) === v), q),
    like: (k: string, v: string) => (st.filters.push((r) => String(r[k]).startsWith(v.replace(/%$/, ""))), q),
    order: (k: string, o?: { ascending?: boolean }) => ((st.desc = o?.ascending === false ? k : ""), q),
    range: () => q,
    limit: (n: number) => ((st.limit = n), q),
    single: one,
    maybeSingle: one,
    then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
  };
  return q;
}

let settings: CourseSettings;
const notifyPaid = vi.fn(async () => true);
/** who is signed in, for the two routes */
let signed: { id: string; email: string } | null = null;
vi.mock("@/lib/supabase/server", () => ({ createClient: async () => ({ auth: { getUser: async () => ({ data: { user: signed } }) } }) }));
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }));
vi.mock("@/lib/coins", () => ({ grantCoins: async () => 0 }));
vi.mock("@/lib/course/settings", () => ({ loadSettings: async () => settings }));
vi.mock("@/lib/course/telegram", () => ({ notifyTransfer: async () => true, notifyPaid: (...a: unknown[]) => notifyPaid(...(a as [])) }));
vi.mock("@/lib/jawad/server/admin", () => ({ checkPublicFile: async () => undefined }));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_PUBLIC_BUCKET: "jawad-public", publicUrl: (p: string) => `/files/jawad-public/${p}` }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({}) } }));
vi.mock("@/lib/credits/settings", () => ({ loadCreditSettings: async () => ({ whatsapp: "+966500000000" }) }));

const T0 = Date.parse("2026-12-30T12:00:00Z");
const H = 3_600_000;
const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const THU = "الخميس ٣١ ديسمبر ٢٠٢٦ إن شاء الله";
const COVER = "course/33333333-3333-4333-8333-333333333333.jpg";
const BUYER = { id: "u-buyer", email: "Buyer@Example.com" };
const FRIEND = { id: "u-friend", email: "Friend@Example.com" };
const THIRD = { id: "u-third", email: "third@example.com" };
const who = { name: "عبد الله حسن علي", phone: "0501234567" };
const pay = { gateway: "moyasar" };
const paid = (order: string, halalas: number) => ({ id: "p1", status: "paid", amount: halalas, currency: "SAR", metadata: { kind: "course", ref: order, ...pay } }) as never;

const orders = () => import("@/lib/course/orders");
const friend = () => import("@/lib/course/friend");
const link = () => import("@/lib/course/friend-link");
const emails = () => tables.learn_grants.map((g) => `${g.course_id}|${g.email}`).sort();

/** one of the two pays for both, and Moyasar says it is paid */
async function paidForTwo() {
  const { startOrder, settleCourseFormPayment } = await orders();
  const { order } = await startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false);
  await settleCourseFormPayment(order.id, paid(order.id, 7000));
  return { order, token: (await link()).friendToken(order.id) };
}

beforeEach(() => {
  process.env.SUPABASE_SERVICE_ROLE_KEY = "test-service-key";
  delete process.env.JAWAD_WEBHOOK_SECRET;
  failOnce = "";
  signed = null;
  notifyPaid.mockClear();
  for (const k of Object.keys(tables)) delete tables[k];
  tables.course_orders = [];
  tables.learn_grants = [];
  tables.learn_lessons = [];
  tables.learn_codes = [{ course_id: A, code: "DUO1234", price_sar: 35 }, { course_id: B, code: "OTHER", price_sar: 20 }];
  tables.learn_courses = [{ id: A, title: "دورة أفلام الأنمي", published: true, price_sar: 50, was_sar: 100 }, { id: B, title: "الدورة الثانية", published: true, price_sar: 90 }];
  tables.jawad_settings = [{ key: `course-page:${A}`, value: { cover: COVER, opens: THU, pairCode: "DUO1234", pairLater: 75 } }];
  settings = readSettings({ ...DEFAULT_SETTINGS });
});

describe("paying for both in one order", () => {
  it("costs the code's price twice, beside what two would pay today, and is marked as an order for two", async () => {
    const { startOrder } = await orders();
    const { order } = await startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false);
    expect(order).toMatchObject({ amount: 70, was: 100, product: "recorded", seats: 2, code: "DUO1234", status: "started" });
    expect(tables.course_orders[0].code).toBe("DUO1234+2");
    // the owner changes the code on Thursday: the price for two follows it, with nothing else to change
    tables.learn_codes[0].price_sar = 75;
    tables.learn_courses[0].price_sar = 100;
    expect((await startOrder(THIRD, { courseId: A, pair: true, ...who }, T0, false)).order).toMatchObject({ amount: 150, was: 200 });
  });

  it("the mark can never be somebody's typed code, and an ordinary order is for one", async () => {
    const { startOrder, codePrice } = await orders();
    expect(readOrderCode(pairMark("DUO1234"))).toEqual({ code: "DUO1234", seats: 2 });
    expect(readOrderCode("DUO1234")).toEqual({ code: "DUO1234", seats: 1 });
    expect(readOrderCode("")).toEqual({ code: "", seats: 1 });
    expect(await codePrice(A, "DUO1234+2")).toBeNull();
    await expect(startOrder(BUYER, { courseId: A, code: "DUO1234+2", ...who }, T0, false)).rejects.toThrow(/كود الخصم/);
    expect((await startOrder(BUYER, { courseId: A, code: "duo1234", ...who }, T0, false)).order).toMatchObject({ amount: 35, seats: 1 });
    expect((await startOrder(THIRD, { courseId: A, ...who }, T0, false)).order).toMatchObject({ amount: 50, seats: 1, code: "" });
  });

  it("only a real `true` asks for two; a code typed beside it changes nothing", async () => {
    const { startOrder } = await orders();
    for (const [i, pair] of ["true", 1, {}, null].entries()) expect((await startOrder({ id: `u${i}`, email: `u${i}@x.com` }, { courseId: A, pair, ...who }, T0, false)).order).toMatchObject({ amount: 50, seats: 1 });
    expect((await startOrder(BUYER, { courseId: A, pair: true, code: "WRONG", ...who }, T0, false)).order).toMatchObject({ amount: 70, seats: 2 });
  });

  it("is not sold where the page has no price for two, once its code is deleted, nor on the clock course", async () => {
    const { startOrder } = await orders();
    await expect(startOrder(BUYER, { courseId: B, pair: true, ...who }, T0, false)).rejects.toThrow(/سعر الاثنين/);
    settings = readSettings({ ...DEFAULT_SETTINGS, ladderCourseId: A, launchAt: new Date(T0 - H).toISOString() });
    await expect(startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false)).rejects.toThrow(/غير متاح/);
    settings = readSettings({ ...DEFAULT_SETTINGS });
    tables.learn_codes = [];
    await expect(startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false)).rejects.toThrow(/سعر الاثنين/);
    tables.learn_courses[0].published = false;
    await expect(startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false)).rejects.toThrow(/غير معروضة/);
    expect(tables.course_orders).toHaveLength(0);
  });

  it("an order for one and an order for two stay apart: the payment page already open for one still opens the course at its own price", async () => {
    const { startOrder, settleCourseFormPayment } = await orders();
    const one = await startOrder(BUYER, { courseId: A, ...who }, T0, false);
    const two = await startOrder(BUYER, { courseId: A, pair: true, ...who }, T0 + 1000, false);
    expect(two.order.id).not.toBe(one.order.id);
    // pressing either again is the same order again, at its own price
    expect((await startOrder(BUYER, { courseId: A, ...who }, T0 + 2000, false)).order).toMatchObject({ id: one.order.id, amount: 50, seats: 1 });
    expect((await startOrder(BUYER, { courseId: A, pair: true, ...who }, T0 + 3000, false)).order).toMatchObject({ id: two.order.id, amount: 70, seats: 2 });
    expect(tables.course_orders).toHaveLength(2);
    // 50 paid on the first page opens it for one; 50 never opens the order for two
    expect((await settleCourseFormPayment(two.order.id, paid(two.order.id, 5000)))?.paid).toBe(false);
    expect((await settleCourseFormPayment(one.order.id, paid(one.order.id, 5000)))?.paid).toBe(true);
    expect(emails()).toEqual([`${A}|buyer@example.com`]);
  });

  it("Moyasar's page says it is for two, and the owner is told an order for two", async () => {
    const { settleCourseFormPayment, startOrder } = await orders();
    const { order } = await startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false);
    await settleCourseFormPayment(order.id, paid(order.id, 7000));
    await settleCourseFormPayment(order.id, paid(order.id, 7000));
    expect(notifyPaid).toHaveBeenCalledTimes(1);
    expect((notifyPaid.mock.calls as unknown[][])[0][0]).toMatchObject({ id: order.id, seats: 2, amount: 70, status: "confirmed", courseTitle: "دورة أفلام الأنمي" });
  });
});

describe("the two addresses the pages call", () => {
  const post = (body: unknown) => new Request("https://www.aljawadai.app/api/x", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

  it("paying for two answers with the payment page only: the owner's code is nowhere in it", async () => {
    process.env.MOYASAR_SECRET_KEY = "sk_test_x";
    process.env.NEXT_PUBLIC_MOYASAR_PUBLISHABLE_KEY = "pk_test_x";
    const { POST } = await import("@/app/api/course/moyasar/route");
    const { readTicket } = await import("@/lib/credits/checkout");
    signed = BUYER;
    const res = await POST(post({ courseId: A, pair: true, ...who }));
    const j = (await res.json()) as { url: string };
    expect(Object.keys(j)).toEqual(["url"]);
    const ticket = readTicket(new URL(j.url).searchParams.get("t") ?? "");
    expect(ticket).toMatchObject({ k: "course", a: 7000, ref: tables.course_orders[0].id });
    expect(ticket!.d).toMatch(/لشخصين$/);
    expect(JSON.stringify([j, ticket])).not.toMatch(/DUO1234/i);
    signed = null;
    expect((await POST(post({ courseId: A, pair: true, ...who }))).status).toBe(401);
    delete process.env.MOYASAR_SECRET_KEY;
    delete process.env.NEXT_PUBLIC_MOYASAR_PUBLISHABLE_KEY;
  });

  it("taking the place needs an account, and a bad link is a plain refusal", async () => {
    const { POST } = await import("@/app/api/course/friend/route");
    const { token } = await paidForTwo();
    expect((await POST(post({ token }))).status).toBe(401);
    signed = FRIEND;
    expect((await POST(post({ token: "x" }))).status).toBe(404);
    expect((await POST(post({}))).status).toBe(404);
    const res = await POST(post({ token }));
    expect([res.status, await res.json()]).toEqual([200, { courseId: A }]);
    signed = THIRD;
    expect((await POST(post({ token }))).status).toBe(409);
  });
});

describe("the link", () => {
  const ID = "0000000a-0000-4000-8000-000000000001";
  it("is the order's own, in letters and digits, and cannot be made up or changed", async () => {
    const { friendToken, friendUrl, readFriendToken } = await link();
    const t = friendToken(ID);
    expect(t).toMatch(/^[0-9a-f]{56}$/);
    expect(friendUrl(ID)).toBe(`${SITE_URL}/jawad-ai/course/friend/${t}`);
    expect(readFriendToken(t)).toBe(ID);
    expect(readFriendToken(` ${t.toUpperCase()} `)).toBe(ID);
    const other = friendToken(ID.replace(/1$/, "2"));
    for (const bad of [`${other.slice(0, 32)}${t.slice(32)}`, t.slice(0, -1), `${t}0`, `${t.slice(0, -1)}${t.endsWith("0") ? "1" : "0"}`, ID, "", null, 5]) expect(readFriendToken(bad)).toBeNull();
    process.env.SUPABASE_SERVICE_ROLE_KEY = "another-site";
    expect(readFriendToken(t)).toBeNull();
  });
});

describe("taking the second place", () => {
  it("shows a stranger whose gift it is, and opening the link takes nothing", async () => {
    const { friendPlace } = await friend();
    const { token } = await paidForTwo();
    for (let i = 0; i < 3; i++) expect(await friendPlace(token, null)).toMatchObject({ state: "guest", taken: false, from: "عبد الله", course: { id: A, title: "دورة أفلام الأنمي", cover: `/files/jawad-public/${COVER}`, opens: THU } });
    expect(await friendPlace(token, FRIEND)).toMatchObject({ state: "free" });
    expect(emails()).toEqual([`${A}|buyer@example.com`]);
    expect(tables.jawad_settings).toHaveLength(1);
  });

  it("opens the course on the account that pressed, once: again changes nothing, and nobody else gets in", async () => {
    const { friendPlace, takePlace, friendLink } = await friend();
    const { token, order } = await paidForTwo();
    expect((await friendLink(order.id)).taken).toBe(false);
    expect(await takePlace(token, FRIEND)).toEqual({ courseId: A });
    expect(emails()).toEqual([`${A}|buyer@example.com`, `${A}|friend@example.com`]);
    expect(await friendPlace(token, FRIEND)).toMatchObject({ state: "mine" });
    expect(await takePlace(token, FRIEND)).toEqual({ courseId: A });
    await expect(takePlace(token, THIRD)).rejects.toThrow(/أخذه شخص ثاني/);
    expect(await friendPlace(token, THIRD)).toMatchObject({ state: "used" });
    expect(await friendPlace(token, null)).toMatchObject({ state: "used" });
    expect(emails()).toHaveLength(2);
    expect((await friendLink(order.id)).taken).toBe(true);
  });

  it("two people pressing at the same moment: one of them gets it", async () => {
    const { takePlace } = await friend();
    const { token } = await paidForTwo();
    const r = await Promise.allSettled([takePlace(token, FRIEND), takePlace(token, THIRD), takePlace(token, FRIEND)]);
    expect(r.filter((x) => x.status === "fulfilled").length).toBeGreaterThan(0);
    expect(emails().filter((e) => !e.endsWith("buyer@example.com"))).toHaveLength(1);
  });

  it("the buyer cannot spend it on himself, whatever account of that e-mail he is on", async () => {
    const { friendPlace, takePlace } = await friend();
    const { token } = await paidForTwo();
    expect(await friendPlace(token, BUYER)).toMatchObject({ state: "buyer", taken: false });
    await expect(takePlace(token, BUYER)).rejects.toThrow(/للشخص الثاني/);
    expect(await friendPlace(token, { id: "u-else", email: "buyer@example.com" })).toMatchObject({ state: "buyer" });
    expect(tables.jawad_settings).toHaveLength(1);
  });

  it("whoever has the course already doesn't use the link up", async () => {
    const { friendPlace, takePlace } = await friend();
    const { token } = await paidForTwo();
    tables.learn_grants.push({ course_id: A, email: "third@example.com" });
    expect(await friendPlace(token, THIRD)).toMatchObject({ state: "has", taken: false });
    await expect(takePlace(token, THIRD)).rejects.toThrow(/من قبل/);
    expect(await friendPlace(token, FRIEND)).toMatchObject({ state: "free" });
  });

  it("does not work before the money is in, for an order for one, nor for a course that was deleted", async () => {
    const { friendPlace, takePlace } = await friend();
    const { startOrder, confirmOrder } = await orders();
    const { friendToken } = await link();
    const { order } = await startOrder(BUYER, { courseId: A, pair: true, ...who }, T0, false);
    const token = friendToken(order.id);
    expect(await friendPlace(token, FRIEND)).toBeNull();
    await expect(takePlace(token, FRIEND)).rejects.toThrow(/ما يشتغل/);
    const one = await startOrder(THIRD, { courseId: A, ...who }, T0, false);
    await confirmOrder(one.order.id, "owner");
    expect(await friendPlace(friendToken(one.order.id), FRIEND)).toBeNull();
    await confirmOrder(order.id, "owner");
    expect(await friendPlace(token, FRIEND)).toMatchObject({ state: "free" });
    tables.learn_courses = [];
    expect(await friendPlace(token, FRIEND)).toBeNull();
    expect(await friendPlace("not-a-link", FRIEND)).toBeNull();
  });

  it("stops with the buyer's own place (his money went back), and a person the owner took out does not come back by it", async () => {
    const { friendPlace, takePlace } = await friend();
    const { token } = await paidForTwo();
    const all = [...tables.learn_grants];
    tables.learn_grants = [];
    expect(await friendPlace(token, FRIEND)).toBeNull();
    await expect(takePlace(token, FRIEND)).rejects.toThrow(/ما يشتغل/);
    tables.learn_grants = all;
    await takePlace(token, FRIEND);
    tables.learn_grants = tables.learn_grants.filter((g) => g.email !== "friend@example.com");
    expect(await friendPlace(token, FRIEND)).toBeNull();
    await expect(takePlace(token, FRIEND)).rejects.toThrow(/ما يشتغل/);
    expect(emails()).toEqual([`${A}|buyer@example.com`]);
  });

  it("cut off half-way, the place stays theirs and the next press finishes it", async () => {
    const { friendPlace, takePlace } = await friend();
    const { token } = await paidForTwo();
    failOnce = "learn_grants";
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    await expect(takePlace(token, FRIEND)).rejects.toThrow(/اضغط الزر مرة ثانية/);
    spy.mockRestore();
    expect(emails()).toEqual([`${A}|buyer@example.com`]);
    expect(await friendPlace(token, THIRD)).toMatchObject({ state: "used" });
    expect(await friendPlace(token, FRIEND)).toMatchObject({ state: "free" });
    await takePlace(token, FRIEND);
    expect(emails()).toContain(`${A}|friend@example.com`);
    expect(await friendPlace(token, FRIEND)).toMatchObject({ state: "mine" });
  });

  it("needs an account with an e-mail (the course opens by it)", async () => {
    const { takePlace } = await friend();
    const { token } = await paidForTwo();
    await expect(takePlace(token, { id: "u-no-mail", email: null })).rejects.toThrow(/إيميل/);
    expect(tables.jawad_settings).toHaveLength(1);
  });
});

describe("nobody pays for a course they are in", () => {
  it("the second person, or someone the owner added, is told so instead of a payment page", async () => {
    const { takePlace } = await friend();
    const { startOrder } = await orders();
    const { token } = await paidForTwo();
    await takePlace(token, FRIEND);
    await expect(startOrder(FRIEND, { courseId: A, ...who }, T0, false)).rejects.toThrow(/مفتوحة لك من قبل/);
    await expect(startOrder(FRIEND, { courseId: A, pair: true, ...who }, T0, false)).rejects.toThrow(/مفتوحة لك من قبل/);
    // another course is another purchase
    expect((await startOrder(FRIEND, { courseId: B, ...who }, T0, false)).order.amount).toBe(90);
  });

  it("the clock course still sells its live session to whoever has its recording, and the owner can still try the page", async () => {
    const { startOrder } = await orders();
    tables.learn_grants = [{ course_id: A, email: "friend@example.com" }];
    settings = readSettings({ ...DEFAULT_SETTINGS, ladderCourseId: A, launchAt: new Date(T0 - 60 * H).toISOString() });
    expect((await startOrder(FRIEND, { courseId: A, product: "live", ...who }, T0, false)).order.product).toBe("live");
    const { ADMIN_EMAILS } = await import("@config/site");
    tables.learn_grants = [{ course_id: B, email: ADMIN_EMAILS[0].toLowerCase() }];
    expect((await startOrder({ id: "u-owner", email: ADMIN_EMAILS[0] }, { courseId: B, ...who }, T0, false)).order.amount).toBe(90);
  });
});

describe("what the buyer and the owner see of it", () => {
  it("«دوراتي» keeps the link until somebody takes it", async () => {
    const { waitingPlaces, takePlace } = await friend();
    const { token } = await paidForTwo();
    const mine = [{ id: A, title: "دورة أفلام الأنمي" }];
    expect(await waitingPlaces(BUYER.id, mine)).toEqual([{ title: "دورة أفلام الأنمي", url: `${SITE_URL}/jawad-ai/course/friend/${token}` }]);
    expect(await waitingPlaces(BUYER.id, [])).toEqual([]);
    expect(await waitingPlaces(FRIEND.id, mine)).toEqual([]);
    await takePlace(token, FRIEND);
    expect(await waitingPlaces(BUYER.id, mine)).toEqual([]);
  });

  it("the owner's list has the link and who took it, for the paid orders for two only", async () => {
    const { friendsOf, takePlace } = await friend();
    const { startOrder, listOrders } = await orders();
    const { token, order } = await paidForTwo();
    await startOrder(THIRD, { courseId: A, pair: true, ...who }, T0, false);
    expect(await friendsOf(await listOrders())).toEqual({ [order.id]: { url: `${SITE_URL}/jawad-ai/course/friend/${token}`, email: "" } });
    await takePlace(token, FRIEND);
    expect((await friendsOf(await listOrders()))[order.id].email).toBe("friend@example.com");
    expect(await friendsOf([])).toEqual({});
  });

  it("calls people by what they are called by", () => {
    expect(["محمد علي حسن", "عبد الله حسن", "أبو علي الموسوي", "السيد أبو علي الموسوي", "  Yousef  Ali ", "زينب", ""].map(firstName)).toEqual(["محمد", "عبد الله", "أبو علي", "السيد أبو علي", "Yousef", "زينب", ""]);
  });
});
