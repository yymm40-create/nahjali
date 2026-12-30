import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_SETTINGS, opensAt, readCoursePage } from "@config/course";
import type { Order } from "@/lib/course/orders";

// A course's own page (30 December 2026, «دورة أفلام الأنمي»: sold a day before its lessons are up): its picture, the day the lessons
// open told before anyone pays, what the student does in it, what he needs, and the price for two without its code.
type Row = Record<string, unknown>;
const tables: Record<string, Row[]> = {};
const removed: string[] = [];
function builder(table: string) {
  const st = { op: "select", filters: [] as ((r: Row) => boolean)[], patch: {} as Row, limit: 1e9 };
  const run = () => {
    const rows = (tables[table] ??= []);
    if (st.op === "upsert") {
      const old = rows.find((r) => r.key === st.patch.key);
      if (old) Object.assign(old, st.patch);
      else rows.push({ ...st.patch });
      return { data: [st.patch], error: null };
    }
    const hit = rows.filter((r) => st.filters.every((f) => f(r)));
    if (st.op === "delete") tables[table] = rows.filter((r) => !hit.includes(r));
    return { data: hit.slice(0, st.limit), error: null };
  };
  const q: Record<string, unknown> = {
    select: () => q,
    upsert: (p: Row) => ((st.op = "upsert"), (st.patch = p), q),
    delete: () => ((st.op = "delete"), q),
    eq: (k: string, v: unknown) => (st.filters.push((r) => r[k] === v), q),
    in: (k: string, v: unknown[]) => (st.filters.push((r) => v.includes(r[k])), q),
    limit: (n: number) => ((st.limit = n), q),
    maybeSingle: async () => ({ data: run().data[0] ?? null, error: null }),
    then: (res: (v: unknown) => unknown) => Promise.resolve(run()).then(res),
  };
  return q;
}
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: () => ({ from: (t: string) => builder(t) }) }));
vi.mock("@/lib/jawad/server/admin", () => ({ checkPublicFile: async (_: string, path: string) => { if (path.includes("bad")) throw new Error("bad file"); } }));
vi.mock("@/lib/jawad/server/runtime", () => ({ JAWAD_PUBLIC_BUCKET: "jawad-public", publicUrl: (p: string) => `/files/jawad-public/${p}` }));
vi.mock("@/lib/storage", () => ({ storage: { from: () => ({ remove: async (p: string[]) => void removed.push(...p) }) } }));
vi.mock("@/lib/credits/settings", () => ({ loadCreditSettings: async () => ({ whatsapp: "+966500000000" }) }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => undefined }) }));

const A = "11111111-1111-4111-8111-111111111111";
const B = "22222222-2222-4222-8222-222222222222";
const COVER = "course/33333333-3333-4333-8333-333333333333.jpg";
const COVER2 = "course/44444444-4444-4444-8444-444444444444.webp";
const THU = "الخميس ٣١ ديسمبر ٢٠٢٦ إن شاء الله";
const WROTE = { cover: COVER, opens: THU, points: ["تكتب قصة قصيرة", "تصمم المكان وإضاءته"], needs: "تحتاج حساب ورصيد في الجواد الذكي", pairCode: "for-two", pairLater: 75 };
const lesson = (status: "draft" | "ready") => ({ id: "l", dayId: "d", courseId: A, title: "درس", position: 1, status, duration: 60 });
const course = (lessons: ReturnType<typeof lesson>[] = []) => ({ id: A, title: "دورة أفلام الأنمي", days: lessons.length ? [{ id: "d", courseId: A, title: "يوم", position: 1, lessons }] : [] });

beforeEach(() => {
  for (const k of Object.keys(tables)) delete tables[k];
  removed.length = 0;
  tables.learn_codes = [{ course_id: A, code: "FOR-TWO", price_sar: 35 }];
});

describe("a course's own page, as the owner writes it", () => {
  it("is checked: a strange picture path, an endless list or a code that can't be one is dropped", () => {
    const p = readCoursePage({ ...WROTE, cover: "../secret.png", points: [" أ ", "", 5, ...Array(30).fill("ب")], pairCode: "كود", pairLater: "x" });
    expect(p.cover).toBeNull();
    expect(p.points).toHaveLength(12);
    expect(p.points[0]).toBe("أ");
    expect([p.pairCode, p.pairLater]).toEqual(["", 0]);
    expect(readCoursePage(null)).toEqual({ cover: null, opens: "", points: [], needs: "", risks: [], pairCode: "", pairLater: 0 });
    expect(readCoursePage(WROTE)).toMatchObject({ cover: COVER, opens: THU, pairCode: "FOR-TWO", pairLater: 75 });
  });

  it("tells the day only while no lesson is up", () => {
    expect(opensAt(readCoursePage(WROTE), 0)).toBe(THU);
    expect(opensAt(readCoursePage(WROTE), 1)).toBe("");
    expect(opensAt(null, 0)).toBe("");
  });

  it("is saved a part at a time, each course on its own, and a new picture takes the old one away", async () => {
    const { savePage, saveCover, dropPage } = await import("@/lib/course/pages");
    const { loadPages } = await import("@/lib/course/page-store");
    await savePage(A, { opens: THU, points: ["أ"] }, "owner");
    await savePage(A, { needs: "رصيد" }, "owner");
    await savePage(B, { opens: "بكرة" }, "owner");
    await saveCover(A, COVER, "owner");
    const pages = await loadPages([A, B, "x"]);
    expect(pages.get(A)).toMatchObject({ opens: THU, points: ["أ"], needs: "رصيد", cover: COVER });
    expect(pages.get(B)).toMatchObject({ opens: "بكرة", cover: null });
    expect(removed).toEqual([]);
    await saveCover(A, COVER2, "owner");
    expect(removed).toEqual([COVER]);
    await dropPage(A);
    expect(removed).toEqual([COVER, COVER2]);
    expect([...(await loadPages([A, B])).keys()]).toEqual([B]);
    await expect(savePage("x", {}, "owner")).rejects.toThrow(/اختر الدورة/);
  });
});

describe("the owner's card", () => {
  // the first page filled (30 December 2026): «متى تفتح الدروس» was left for «وش بيسوي الطالب» at once, and only the second was kept
  it("saves the fields one after another, the picture too", () => {
    const src = readFileSync("src/app/admin/learn/LearnAdmin.tsx", "utf8");
    expect(src).toContain("chain.current = chain.current.then(() => act({ ...body, id }, ok))");
    expect(src).not.toMatch(/void act\(\{ action: "(page_save|cover)"/);
  });
});

describe("what a visitor sees", () => {
  it("the price for two is the code's own price (it follows the code), and the code never leaves the server", async () => {
    const { publicPage } = await import("@/lib/course/pages");
    const p = await publicPage(course(), readCoursePage(WROTE));
    expect(p).toMatchObject({ coverUrl: `/files/jawad-public/${COVER}`, opens: THU, pair: { price: 35, later: 75 } });
    expect(p!.pair!.ask).toMatch(/^https:\/\/wa\.me\/966500000000\?text=/);
    expect(JSON.stringify(p)).not.toMatch(/FOR-TWO/i);
    // Thursday: the lessons are up and the owner gave the code its new price
    tables.learn_codes[0].price_sar = 75;
    const after = await publicPage(course([lesson("ready")]), readCoursePage(WROTE));
    expect(after).toMatchObject({ opens: "", pair: { price: 75, later: 0 } });
    // a lesson still being uploaded opens nothing
    expect((await publicPage(course([lesson("draft")]), readCoursePage(WROTE)))!.opens).toBe(THU);
    // the code was deleted: no price for two
    tables.learn_codes = [];
    expect((await publicPage(course(), readCoursePage(WROTE)))!.pair).toBeNull();
    expect(await publicPage(course(), null)).toBeNull();
  });

  const html = async (own: unknown, extra: Row = {}) => {
    const { default: CourseLanding } = await import("@/components/jawad/course/CourseLanding");
    const s = { ...DEFAULT_SETTINGS, headline: "دورة أفلام الأنمي", subhead: "وصف", problem: "", days: [], terms: "", risks: own ? [] : DEFAULT_SETTINGS.risks, videoFileUrl: null, posterUrl: null, payable: true };
    return renderToStaticMarkup(createElement(CourseLanding, { s, own, courseId: A, title: "دورة أفلام الأنمي", price: 50, was: 100, serverNow: 1_798_580_000_000, user: { email: "a@b.com" }, orders: [], unlocked: null, buy: null, loginHref: "/login", back: null, ...extra } as never));
  };

  it("before the lessons are up, the day is told above the first pay button, in the payment sheet and in the steps", async () => {
    const { publicPage } = await import("@/lib/course/pages");
    const own = await publicPage(course(), readCoursePage(WROTE));
    const h = await html(own);
    expect(h.indexOf(`الدروس تفتح ${THU}`)).toBeGreaterThan(0);
    expect(h.indexOf(`الدروس تفتح ${THU}`)).toBeLessThan(h.indexOf("cr-cta"));
    expect(h).toContain("تسجيل مبكر");
    expect(h).toContain("تكتب قصة قصيرة");
    expect(h).toContain("تحتاج حساب ورصيد في الجواد الذكي");
    expect(h).toContain(`/files/thumb/jawad-public/${COVER}?w=960`);
    expect(h).not.toMatch(/for-two/i);
    // the shared promises of the other courses aren't made for this one
    expect(h).not.toContain("تشترك وأنت مطمّن");
    const sheet = await html(own, { buy: "recorded" });
    expect(sheet.slice(sheet.indexOf('role="dialog"'))).toContain(`الدروس تفتح ${THU}`);
    const bought = await html(own, { unlocked: { confirmed: true, products: ["recorded"], groupLink: "", recordedLink: "" } });
    expect(bought).toContain(`الدروس تفتح ${THU}، وتلقاها في «دوراتي»`);
    expect(bought).not.toContain("دورتك جاهزة");
  });

  it("one of the two can pay for both: the button says what they pay, and the sheet asks for it with no code", async () => {
    const { publicPage } = await import("@/lib/course/pages");
    const own = await publicPage(course(), readCoursePage(WROTE));
    const text = (h: string) => h.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]+>/g, "").replace(/\s+/g, " ");
    const h = await html(own);
    const box = text(h.slice(h.indexOf('class="cr-pair"')));
    expect(box).toMatch(/اثنين مع بعض؟ 35 للواحد/);
    expect(box).toMatch(/ادفع 70 عن الاثنين/);
    expect(box).toContain("ويطلع له رابط يرسله للثاني");
    expect(box).toContain("كل واحد يدفع عن نفسه؟ اطلبوا الكود بالواتساب");
    // back from signing in to pay for two: the sheet is open, 70 beside the 100 two would pay, and nowhere to type a code
    const h2 = await html(own, { buy: "recorded", two: true });
    const sheet = h2.slice(h2.indexOf('role="dialog"'));
    expect(text(sheet)).toMatch(/لشخصين/);
    expect(text(sheet)).toMatch(/100/);
    expect(text(sheet)).toMatch(/70/);
    expect(sheet).not.toContain("كود الخصم");
    const one = await html(own, { buy: "recorded" });
    expect(text(one.slice(one.indexOf('role="dialog"')))).not.toMatch(/لشخصين|70/);
    expect(one.slice(one.indexOf('role="dialog"'))).toContain("كود الخصم");
    expect(h2 + h).not.toMatch(/for-two/i);
    // the clock course keeps its WhatsApp button and no payment for two, whatever its address says
    const clock = await html(own, { buy: "combo", two: true, s: { ...DEFAULT_SETTINGS, ladderCourseId: A, launchAt: new Date(1_798_580_000_000 - 60 * 3_600_000).toISOString(), videoFileUrl: null, posterUrl: null, payable: true } });
    expect(clock).toContain("cr-pair");
    expect(clock).not.toMatch(/عن الاثنين|لشخصين/);
  });

  it("a payment for two that was only started leaves «اشترك الآن» for one, and each keeps its own words", async () => {
    const { publicPage } = await import("@/lib/course/pages");
    const own = await publicPage(course(), readCoursePage(WROTE));
    const order = (seats: 1 | 2) => ({ id: `o${seats}`, product: "recorded", seats, status: "started", amount: 50, bonus: 0, lockedUntil: "", name: "محمد", phone: "0501234567" });
    expect(await html(own, { orders: [order(2)] })).not.toContain("كمّل الدفع");
    expect(await html(own, { orders: [order(2), order(1)] })).toContain("كمّل الدفع");
  });

  it("whoever paid for two gets the link to send until it is taken; whoever is in the course is sold nothing", async () => {
    const { publicPage } = await import("@/lib/course/pages");
    const own = await publicPage(course(), readCoursePage(WROTE));
    const url = "https://www.aljawadai.app/jawad-ai/course/friend/0a0a";
    const inIt = { confirmed: true, products: ["recorded"], groupLink: "", recordedLink: "" };
    const h = await html(own, { unlocked: { ...inIt, friend: { url, taken: false } }, orders: [{ id: "o", product: "recorded", seats: 2, status: "confirmed", amount: 70, bonus: 0, lockedUntil: "", name: "محمد", phone: "0501234567" }] });
    expect(h).toContain("بقى الشخص الثاني");
    expect(h).toContain(`value="${url}"`);
    const wa = decodeURIComponent(/https:\/\/wa\.me\/\?text=([^"]+)/.exec(h)![1]);
    expect(wa).toMatch(/^السلام عليكم، دفعت عنك في «دورة أفلام الأنمي»/);
    expect(wa.endsWith(url)).toBe(true);
    const done = await html(own, { unlocked: { ...inIt, friend: { url, taken: true } } });
    expect(done).toContain("الشخص الثاني دخل الدورة ✅");
    expect(done).not.toContain(url);
    // the second person, or somebody the owner added: no order of theirs, and nothing for sale
    const given = await html(own, { unlocked: { ...inIt, friend: null }, buy: "recorded", two: true });
    expect(given).toContain("✅ اشتراكك مؤكد");
    expect(given).not.toMatch(/اشترك الآن<\/span>|عن الاثنين|role="dialog"|cr-friend|cr-sticky/);
  });

  it("once they are up nothing says early, and a course with no page of its own is as it always was", async () => {
    const { publicPage } = await import("@/lib/course/pages");
    const up = await html(await publicPage(course([lesson("ready")]), readCoursePage(WROTE)));
    expect(up).not.toMatch(/تسجيل مبكر|الدروس تفتح|بعد ما تنزل/);
    expect(up).toContain("سعر الدورة");
    const plain = await html(null);
    expect(plain).not.toMatch(/cr-cover|cr-early|cr-pair|cr-needs|cr-points/);
    expect(plain).toContain("تشترك وأنت مطمّن");
  });
});

describe("the owner's welcome message to a buyer", () => {
  const order = { name: "محمد", courseId: A, courseTitle: "دورة أفلام الأنمي", product: "recorded", bonus: 0 } as unknown as Order;
  const s = { ...DEFAULT_SETTINGS, groupLink: "https://chat.whatsapp.com/other" };
  it("says when the lessons open instead of «تلقاها الحين», without the other courses' group", async () => {
    const { opensOf } = await import("@/lib/course/page-store");
    const { savePage } = await import("@/lib/course/pages");
    const { welcomeText } = await import("@/lib/course/telegram");
    expect(await opensOf(A)).toBeNull();
    expect(welcomeText(order, s, await opensOf(A))).toMatch(/رابط المجموعة[\s\S]*تلقاها الحين/);
    await savePage(A, WROTE, "owner");
    const early = welcomeText(order, s, await opensOf(A));
    expect(early).toContain(`الدروس تفتح ${THU}`);
    expect(early).not.toMatch(/تلقاها الحين|رابط المجموعة/);
    tables.learn_lessons = [{ id: "l", course_id: A, status: "ready" }];
    const out = welcomeText(order, s, await opensOf(A));
    expect(out).toContain("تلقاها الحين");
    expect(out).not.toMatch(/الدروس تفتح|رابط المجموعة/);
  });
});
