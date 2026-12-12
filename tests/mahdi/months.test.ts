import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { prayerMinutes } from "@/lib/mahdi/engine/day-start";
import { CURRENT, dateOfDay, isWhiteDay, lastDay, momentOf, moonPhase, type Season } from "@/lib/mahdi/months/season";
import { byId, CONTENT, GUIDE_LIST, INDEX, itemsOn, occasionsOfMonth, fastDays, refsOf } from "@/lib/mahdi/months/content";
import { itemsOnIn } from "@/lib/mahdi/months/catalog";
import { applyLevel, cleanPlan, COUNTERS, dailyShare, emptyPlan, fastingSummary, HABITS, habitsFor, LEVELS, ONCE, targetOf, toggleDone } from "@/lib/mahdi/months/plan";
import { monthsAlertFor, occasionNights } from "@/lib/mahdi/months/alerts";
import { parseDay, monthsViewOf, readHref } from "@/lib/mahdi/months/route";

const riyadh = { timeZone: "Asia/Riyadh" };
/** a Riyadh wall-clock time as an instant (UTC+3) */
const at = (date: string, hm: string) => new Date(`${date}T${hm}:00+03:00`);

describe("the season's clock (Rajab 1448: first night Thu 10 Dec 2026, first day Fri 11 Dec)", () => {
  it("before, the first night, its small hours, the first day, the second night", () => {
    expect(momentOf(CURRENT, riyadh, at("2026-12-10", "15:00")).phase).toBe("before");
    expect(momentOf(CURRENT, riyadh, at("2026-12-10", "15:00")).toStart).toBe(1);
    expect(momentOf(CURRENT, riyadh, at("2026-12-10", "18:30"))).toMatchObject({ phase: "in", day: 1, time: "night", date: "2026-12-11", daysLeft: 30 });
    expect(momentOf(CURRENT, riyadh, at("2026-12-11", "03:00"))).toMatchObject({ phase: "in", day: 1, time: "night" });
    expect(momentOf(CURRENT, riyadh, at("2026-12-11", "10:00"))).toMatchObject({ phase: "in", day: 1, time: "day" });
    expect(momentOf(CURRENT, riyadh, at("2026-12-11", "18:30"))).toMatchObject({ phase: "in", day: 2, time: "night" });
  });
  it("the person's own crescent shifts everything by a day", () => {
    expect(momentOf(CURRENT, riyadh, at("2026-12-11", "10:00"), 1).phase).toBe("before");
    expect(momentOf(CURRENT, riyadh, at("2026-12-11", "10:00"), -1)).toMatchObject({ day: 2, time: "day" });
    expect(dateOfDay(CURRENT, 1, -1)).toBe("2026-12-10");
  });
  it("the end of the month", () => {
    const last = dateOfDay(CURRENT, 30);
    expect(last).toBe("2027-01-09");
    expect(momentOf(CURRENT, riyadh, at(last, "12:00"))).toMatchObject({ phase: "in", day: 30, daysLeft: 1 });
    expect(momentOf(CURRENT, riyadh, at(last, "19:00")).phase).toBe("after");
    expect(lastDay(CURRENT)).toBe(30);
  });
  it("white days and the moon", () => {
    expect([12, 13, 15, 16].map(isWhiteDay)).toEqual([false, true, true, false]);
    expect(moonPhase(1)).toBeLessThan(0.05);
    expect(Math.abs(moonPhase(15) - 0.5)).toBeLessThan(0.03);
  });
});

describe("the content file", () => {
  const ids = new Set(CONTENT.items.map((i) => i.id));
  it("every id the code names exists", () => {
    for (const h of Object.values(HABITS)) expect(ids.has(h.itemId), h.itemId).toBe(true);
    for (const c of Object.keys(COUNTERS)) expect(ids.has(c), c).toBe(true);
    for (const o of ONCE) expect(ids.has(o), o).toBe(true);
    for (const l of LEVELS) for (const p of l.picks) expect(ids.has(HABITS[p]?.itemId ?? p), p).toBe(true);
    for (const g of GUIDE_LIST) expect(ids.has(g.itemId), g.itemId).toBe(true);
    for (const id of ["intro-fadl-sawm-rajab", "intro-sawm-akhir-rajab"]) expect(ids.has(id), id).toBe(true);
  });
  it("the white nights' prayer on night 13, the last-day items on the last day", () => {
    expect(itemsOn(13, "night").some((i) => /البيض/.test(i.occasion ?? "") && i.kind === "salat")).toBe(true);
    const lastIds = CONTENT.items.filter((i) => i.lastDay).map((i) => i.id);
    expect(lastIds.length).toBeGreaterThan(0);
    const onLast = itemsOn(30, "day").map((i) => i.id);
    for (const id of lastIds) expect(onLast).toContain(id);
    const short: Season = { ...CURRENT, length: 29 };
    expect(itemsOnIn(CONTENT.items, 29, "day", short).map((i) => i.id)).toEqual(expect.arrayContaining(lastIds));
    // the owner (11 Dec 2026): «لاتحط ليلة الرغائب خير شر» — it is nowhere in the branch
    expect(JSON.stringify(CONTENT).includes("الرغائب")).toBe(false);
  });
  it("occasions and the named fasting days", () => {
    const occ = occasionsOfMonth();
    expect(occ[13]?.day.join(" ")).toContain("أمير المؤمنين");
    expect(occ[27]?.night.length).toBeGreaterThan(0);
    expect(fastDays()).toEqual(expect.arrayContaining([1, 13, 14, 15, 27, 30]));
  });
  it("no ﷺ anywhere, and every ref the reader gets exists", () => {
    expect(JSON.stringify(CONTENT)).not.toContain("ﷺ");
    for (const i of CONTENT.items) expect(refsOf(i).length, i.id).toBe(i.refs.length);
    expect(INDEX.length).toBe(CONTENT.items.length);
    expect(JSON.stringify(INDEX)).not.toContain('"instruction"');
    expect(byId("dua-ya-man-arjuhu")?.recite.length).toBeGreaterThan(0);
  });
});

describe("the plan", () => {
  it("cleanPlan keeps only what it knows", () => {
    const p = cleanPlan({
      season: "rajab-1448",
      level: "mid",
      picks: ["dua-ya-man-arjuhu", "nope", "tahlil-1000", "dua-ya-man-arjuhu", "sawm-khamis-jumua-sabt"],
      targets: { "dua-ya-man-arjuhu": 2, "intro-istighfar-asaluhu-tawba": 77, "qiraat-altawhid": 1000, x: 5 },
      links: { "dua-ya-man-arjuhu": "0f8e7d6c-5b4a-4321-9abc-def012345678", "dua-khaba-alwafidun": "nope" },
      counters: { "tahlil-1000": 12.7, nope: 3 },
      done: { n13: ["white-nights-salat", "white-nights-salat", "BAD ID"], zz: ["x"], once: ["salat-10-rakaat"] },
      fasts: [1, 1, 31, 13],
      adjust: 4,
    })!;
    expect(p.picks).toEqual(["dua-ya-man-arjuhu", "tahlil-1000", "sawm-khamis-jumua-sabt"]);
    expect(p.targets).toEqual({ "dua-ya-man-arjuhu": 2, "qiraat-altawhid": 1000 });
    expect(Object.keys(p.links)).toEqual(["dua-ya-man-arjuhu"]);
    expect(p.counters).toEqual({ "tahlil-1000": 12 });
    expect(p.done).toEqual({ n13: ["white-nights-salat"], once: ["salat-10-rakaat"] });
    expect(p.fasts).toEqual([1, 13]);
    expect(p.adjust).toBe(0);
    expect(cleanPlan({ season: "other" })).toBeNull();
    expect(cleanPlan({ season: "rajab-1448", done: { n1: ["night1-ghusl", "made-up"] } }, new Set(["night1-ghusl"]))!.done).toEqual({ n1: ["night1-ghusl"] });
  });
  it("habitsFor follows the chosen targets and skips linked habits", () => {
    const plan = { ...emptyPlan("rajab-1448"), picks: ["intro-istighfar-asaluhu-tawba", "dua-ya-man-arjuhu", "salat-jumua-4-rakaat", "qiraat-altawhid:friday", "tahlil-1000"], targets: { "intro-istighfar-asaluhu-tawba": 300 }, links: { "dua-ya-man-arjuhu": "0f8e7d6c-5b4a-4321-9abc-def012345678" } };
    const specs = habitsFor(plan);
    expect(specs.map((s) => s.key)).toEqual(["intro-istighfar-asaluhu-tawba", "salat-jumua-4-rakaat", "qiraat-altawhid:friday"]);
    expect(specs[0]).toMatchObject({ measure: "count", target: 300, unit: "مرة", freq: "daily" });
    expect(specs[1]).toMatchObject({ measure: "check", target: 1, freq: "days", days: [5] });
    expect(specs[2]).toMatchObject({ itemId: "qiraat-altawhid", target: 100, days: [5] });
    expect(targetOf(plan, "dua-ya-man-arjuhu")).toBe(5);
    for (const s of specs) expect(s.notes).toContain("مفاتيح الجنان");
  });
  it("the levels are nested: light ⊂ mid ⊂ full", () => {
    const [l, m, f] = LEVELS.map((x) => new Set(x.picks));
    for (const x of l) expect(m.has(x), x).toBe(true);
    for (const x of m) expect(f.has(x), x).toBe(true);
    expect(f.size).toBe(Object.keys(HABITS).length + Object.keys(COUNTERS).length);
    expect(applyLevel({ ...emptyPlan("rajab-1448"), picks: ["salat-10-rakaat"] }, "light").picks).toContain("salat-10-rakaat");
  });
  it("«حصة اليوم», fasting and ticks", () => {
    expect(dailyShare(0, 1000, 30)).toBe(34);
    expect(dailyShare(990, 1000, 1)).toBe(10);
    expect(dailyShare(1200, 1000, 5)).toBe(0);
    expect(fastingSummary([1, 13, 2], [1, 13, 14, 15])).toEqual({ count: 3, named: 4, namedDone: 2 });
    const p = toggleDone(emptyPlan("rajab-1448"), "n13", "white-nights-salat");
    expect(p.done.n13).toEqual(["white-nights-salat"]);
    expect(toggleDone(p, "n13", "white-nights-salat").done.n13).toBeUndefined();
  });
});

describe("the occasion-night push", () => {
  it("at Maghrib of night 15 once; nothing at other minutes or on plain nights", () => {
    const date = dateOfDay(CURRENT, 14); // the evening of day 14 = night 15
    const maghrib = prayerMinutes("Asia/Riyadh", date).maghrib!;
    const hm = (m: number) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
    const a = monthsAlertFor(CURRENT, riyadh, at(date, hm(maghrib)));
    expect(a).toMatchObject({ title: "الليلة ليلة النصف من رجب", body: "افتح أعمال الليلة", url: "/mahdi/months/rajab", day: date, night: 15 });
    expect(monthsAlertFor(CURRENT, riyadh, at(date, hm(maghrib - 1)))).toBeNull();
    expect(monthsAlertFor(CURRENT, riyadh, at(date, hm(maghrib + 30)))).toBeNull();
    expect(monthsAlertFor(CURRENT, riyadh, at(date, "12:00"))).toBeNull();
    // one claim key for the whole window: the same day and kind
    const all = Array.from({ length: 1440 }, (_, m) => monthsAlertFor(CURRENT, riyadh, at(date, hm(m)))).filter(Boolean);
    expect(new Set(all.map((x) => x!.day)).size).toBe(1);
    const plain = dateOfDay(CURRENT, 4);
    expect(monthsAlertFor(CURRENT, riyadh, at(plain, hm(prayerMinutes("Asia/Riyadh", plain).maghrib!)))).toBeNull();
    expect([...occasionNights(CURRENT).keys()].sort((x, y) => x - y)).toEqual([1, 13, 15, 27, 30]);
  });
});

describe("the pages and the address", () => {
  const root = "src/app/mahdi/(app)/months";
  it("every page exists", () => {
    for (const p of ["page.tsx", "rajab/page.tsx", "rajab/calendar/page.tsx", "rajab/deeds/page.tsx", "rajab/plan/page.tsx", "rajab/majalis/page.tsx", "rajab/read/[id]/page.tsx", "rajab/count/[id]/page.tsx", "rajab/guide/[id]/page.tsx"]) expect(existsSync(`${root}/${p}`), p).toBe(true);
  });
  it("its stylesheet uses the design's tokens only", () => {
    const css = readFileSync("src/components/mahdi/months/months.css", "utf8");
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b/i);
    expect(css).not.toMatch(/rgba?\(/i);
  });
  it("links and views", () => {
    expect(readHref("dua-ya-man-arjuhu")).toBe("/mahdi/months/rajab/read/dua-ya-man-arjuhu");
    expect(monthsViewOf("/mahdi/months/rajab/plan")?.label).toBe("خطتي");
    expect(monthsViewOf("/mahdi/months/rajab/read/x")).toBeNull();
    expect(parseDay("13", 30)).toBe(13);
    expect(parseDay("31", 30)).toBeNull();
  });
});

describe("«الأشهر الثلاثة» in the five destinations", () => {
  it("lives under «عاداتي», with titles and «رجوع» up the path", async () => {
    const { DOORS, parentOf, tabOf, titleOf } = await import("@/components/mahdi/nav");
    expect(DOORS.habits[0]).toMatchObject({ href: "/mahdi/months", label: "أعمال الأشهر الثلاثة", icon: "moon" });
    for (const p of ["/mahdi/months", "/mahdi/months/rajab", "/mahdi/months/rajab/plan", "/mahdi/months/rajab/read/x"]) expect(tabOf(p)?.href, p).toBe("/mahdi/projects");
    expect(titleOf("/mahdi/months")).toBe("أعمال الأشهر الثلاثة");
    expect(titleOf("/mahdi/months/rajab/calendar")).toBe("شهر رجب");
    expect(titleOf("/mahdi/months/rajab/read/dua-ya-man-arjuhu")).toBe("العمل");
    expect(titleOf("/mahdi/months/rajab/count/tahlil-1000")).toBe("العدّاد");
    expect(titleOf("/mahdi/months/rajab/guide/night27-salat-12")).toBe("مرشد الصلاة");
    expect(parentOf("/mahdi/months/rajab/read/dua-ya-man-arjuhu")).toBe("/mahdi/months/rajab");
    expect(parentOf("/mahdi/months/rajab/deeds")).toBe("/mahdi/months/rajab");
    expect(parentOf("/mahdi/months/rajab")).toBe("/mahdi/months");
  });
});

describe("the home section «أعمال الأشهر الثلاثة»", () => {
  it("is always on the home screen and opens the three months, its live line goes to Rajab", () => {
    const src = readFileSync(new URL("../../src/components/mahdi/months/MonthsHomeStrip.tsx", import.meta.url), "utf8");
    expect(src).toContain("أعمال الأشهر الثلاثة");
    expect(src).toContain('href="/mahdi/months"');
    expect(src).toContain('href="/mahdi/months/rajab"');
    expect(src).not.toMatch(/if \(m\.phase === "after"[^\n]*return null/);
    expect(readFileSync(new URL("../../src/components/mahdi/HomeBoard.tsx", import.meta.url), "utf8")).toContain("<MonthsHomeStrip />");
  });
});

describe("the side menu", () => {
  it("has «أعمال الأشهر الثلاثة» under the five destinations", () => {
    const src = readFileSync(new URL("../../src/components/mahdi/AppShell.tsx", import.meta.url), "utf8");
    const side = src.slice(src.indexOf('<aside className="m-side'), src.indexOf("</aside>"));
    expect(side).toContain('href="/mahdi/months"');
    expect(side).toContain("أعمال الأشهر الثلاثة");
  });
});

describe("the phone bar", () => {
  it("has «أعمال الأشهر الثلاثة» after «عاداتي», six items in a row", () => {
    const src = readFileSync(new URL("../../src/components/mahdi/AppShell.tsx", import.meta.url), "utf8");
    const bar = src.slice(src.indexOf('className="m-bottom-nav'), src.indexOf("</nav>", src.indexOf('className="m-bottom-nav')));
    expect(bar).toContain('href="/mahdi/months"');
    expect(bar).toContain('aria-label="أعمال الأشهر الثلاثة"');
    expect(readFileSync(new URL("../../src/app/mahdi/mahdi.css", import.meta.url), "utf8")).toContain("grid-template-columns: repeat(7, minmax(0, 1fr));");
  });
});

describe("«المجالس» as pictures with titles", () => {
  it("shows each lecture as a YouTube-like card", () => {
    const src = readFileSync(new URL("../../src/components/mahdi/months/MajalisView.tsx", import.meta.url), "utf8");
    expect(src).toContain("<TubeThumb");
    expect(src).toContain('className="tube-grid"');
    expect(src).toContain('className="tube-card-title"');
    expect(src).not.toContain("<details");
  });
});

describe("stale habit links (a habit removed from «عاداتي»)", () => {
  it("only living, not archived habits keep their deed linked", async () => {
    const { liveLinks, habitsFor } = await import("@/lib/mahdi/months/plan");
    const habits = [
      { id: "a", versions: [{ state: "active" }] },
      { id: "b", versions: [{ state: "active" }, { state: "archived" }] },
    ];
    const links = { "dua-ya-man-arjuhu": "a", "intro-istighfar-asaluhu-tawba": "b", "dua-khaba-alwafidun": "gone" };
    expect(liveLinks(links, habits)).toEqual({ "dua-ya-man-arjuhu": "a" });
    const picks = Object.keys(links);
    const keys = habitsFor({ picks, targets: {}, links: liveLinks(links, habits) }).map((s) => s.key);
    expect(keys).not.toContain("dua-ya-man-arjuhu");
    expect(keys).toEqual(expect.arrayContaining(["intro-istighfar-asaluhu-tawba", "dua-khaba-alwafidun"]));
  });
});

describe("the deeds tied to «عاداتي»", () => {
  const U = (n: number) => `0f8e7d6c-5b4a-4321-9abc-def01234567${n}`;
  it("which keys need a habit: picked daily deeds and counters, and the special one once a dated/once deed is in play", async () => {
    const { habitKeysOf, missingHabitKeys, needsSpecial, SPECIAL } = await import("@/lib/mahdi/months/plan");
    const base = { ...emptyPlan("rajab-1448"), picks: ["dua-ya-man-arjuhu", "tahlil-1000"] };
    expect(habitKeysOf(base)).toEqual(["dua-ya-man-arjuhu", "tahlil-1000"]);
    expect(needsSpecial(base)).toBe(false);
    expect(habitKeysOf({ ...base, picks: [...base.picks, "ziyara-rajabiyya"] })).toContain(SPECIAL);
    expect(needsSpecial({ ...base, done: { n13: ["x"] } })).toBe(true);
    expect(needsSpecial({ ...base, done: { "g:2026-12-12": ["x"] } })).toBe(false);
    // a link (even to a removed habit) is never re-added by itself
    expect(missingHabitKeys({ ...base, links: { "dua-ya-man-arjuhu": U(1) } })).toEqual(["tahlil-1000"]);
  });
  it("cleanPlan keeps counter and special links", async () => {
    const { SPECIAL } = await import("@/lib/mahdi/months/plan");
    const p = cleanPlan({ season: "rajab-1448", links: { "tahlil-1000": U(1), [SPECIAL]: U(2), "nope-x": U(3) } })!;
    expect(p.links).toEqual({ "tahlil-1000": U(1), [SPECIAL]: U(2) });
  });
  it("a counter's habit: count, unit «مرة», daily, its goal today's share (1..1000)", async () => {
    const { counterSpec, specsFor, SPECIAL } = await import("@/lib/mahdi/months/plan");
    const s = counterSpec("tahlil-1000", 100, 1000, 30)!;
    expect(s).toMatchObject({ name: "لا إله إلا الله · عدّاد رجب", measure: "count", unit: "مرة", freq: "daily", target: 30 });
    expect(counterSpec("qiraat-altawhid", 0, 10000, 2)!.target).toBe(1000);
    expect(counterSpec("tahlil-1000", 1000, 1000, 5)!.target).toBe(1);
    expect(counterSpec("dua-ya-man-arjuhu", 0, 1, 1)).toBeNull();
    for (const k of Object.keys(COUNTERS)) expect(counterSpec(k, 0, 10000, 30)!.name.length).toBeLessThanOrEqual(60);
    const plan = { ...emptyPlan("rajab-1448"), picks: ["dua-ya-man-arjuhu", "tahlil-1000", "ziyara-rajabiyya"] };
    const specs = specsFor(plan, ["dua-ya-man-arjuhu", "tahlil-1000", SPECIAL, "istighfar-1000-dhaljalal"], 30);
    expect(specs.map((x) => x.key)).toEqual(["dua-ya-man-arjuhu", "tahlil-1000", SPECIAL]);
    expect(specs[2]).toMatchObject({ name: "أعمال رجب الخاصة", icon: "🌙", measure: "count", target: 1, unit: "عمل", freq: "daily" });
    // a linked key is never made twice
    expect(specsFor({ ...plan, links: { "tahlil-1000": U(1) } }, ["tahlil-1000"], 30)).toEqual([]);
  });
  it("the special deeds' delta", async () => {
    const { specialDelta, isSpecialDoneKey } = await import("@/lib/mahdi/months/plan");
    expect([specialDelta(false, true), specialDelta(true, false), specialDelta(true, true)]).toEqual([1, -1, 0]);
    expect(["n13", "d27", "once", "g:2026-12-12"].map(isSpecialDoneKey)).toEqual([true, true, true, false]);
  });
  it("unpicking drops the link and archives the habit (the special one stays)", async () => {
    const { droppedLinks, SPECIAL } = await import("@/lib/mahdi/months/plan");
    const links = { "dua-ya-man-arjuhu": U(1), "tahlil-1000": U(2), [SPECIAL]: U(3), "dua-khaba-alwafidun": U(4) };
    expect(droppedLinks({ picks: ["dua-khaba-alwafidun"], links })).toEqual([["dua-ya-man-arjuhu", U(1)], ["tahlil-1000", U(2)]]);
  });
  it("«انتهى رجب» archives the daily, counter and special habits, not the one that continues", async () => {
    const { finishIds, CONTINUES, SPECIAL } = await import("@/lib/mahdi/months/plan");
    expect(finishIds({ "dua-ya-man-arjuhu": "a", "tahlil-1000": "b", [SPECIAL]: "c", [CONTINUES]: "d", junk: "e" })).toEqual(["a", "b", "c"]);
  });
  it("monthsLinkOf: a habit opens its deed, its counter, or «الآن»", async () => {
    const { monthsLinkOf, SPECIAL } = await import("@/lib/mahdi/months/plan");
    const plan = { links: { "qiraat-altawhid:friday": "a", "tahlil-1000": "b", [SPECIAL]: "c" } };
    expect(monthsLinkOf("a", plan)?.href).toBe(readHref("qiraat-altawhid"));
    expect(monthsLinkOf("b", plan)?.href).toBe("/mahdi/months/rajab/count/tahlil-1000");
    expect(monthsLinkOf("c", plan)?.href).toBe("/mahdi/months/rajab");
    expect(monthsLinkOf("z", plan)).toBeNull();
    expect(monthsLinkOf("a", null)).toBeNull();
  });
  it("the finish route and the habit screens use them", () => {
    expect(readFileSync(new URL("../../src/app/api/mahdi/months/finish/route.ts", import.meta.url), "utf8")).toContain("finishIds(");
    expect(readFileSync(new URL("../../src/components/mahdi/HabitRow.tsx", import.meta.url), "utf8")).toContain("useMonthsLink(");
    const deeds = readFileSync(new URL("../../src/components/mahdi/months/useDeeds.ts", import.meta.url), "utf8");
    expect(deeds).toContain("addTo(SPECIAL");
  });
});
