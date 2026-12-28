import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { HISTORY_DAYS } from "@config/mahdi";
import { GROWTH_FROM, HOUSE_NEWS, houseImage, PLANT_NAMES, plantImage } from "@config/mahdi-growth";
import { addDays, buildTimeline, excusedDays, GROWTH_YEAR, growthDay, growthOf, growthStart, HOUSE_STEPS, isISODate, PLANT_STEPS, type DayMark, type Item, type Version } from "@/lib/mahdi/engine";
import { growthWords } from "@/components/mahdi/GrowthCard";
import { DEFAULT_WIDGETS, arrangedWidgets, homeWidgets, savedWidgets } from "@/lib/mahdi/home-widgets";

// «نرجستي وبيتي»: the owner's rules, 28 December 2026.

const FROM = "2027-01-02";
const v = (o: Partial<Version> = {}): Version => ({ effectiveFrom: FROM, measure: "check", target: 1, unit: "", freq: "daily", days: [], state: "active", ...o });
const habit = (id: string, logs: Record<string, number>, o: Partial<Version> = {}): Item => ({ id, projectId: "p", versions: [v(o)], logs });

/** One letter a day from FROM: y = done, n = missed, e = missed with an excuse. The last letter is today (n = still open). */
function at(days: string, extra: Item[] = []) {
  const logs: Record<string, number> = {};
  const marks: DayMark[] = [];
  [...days].forEach((c, i) => {
    const d = addDays(FROM, i);
    if (c === "y") logs[d] = 1;
    if (c === "e") marks.push({ day: d, kind: "travel" });
  });
  const today = addDays(FROM, days.length - 1);
  const items = [habit("h", logs), ...extra];
  const tl = buildTimeline(items, FROM, today, { asOf: today, weekStart: 6, excused: excusedDays(marks) });
  return growthOf(tl, items, FROM);
}
const plant = (days: string) => {
  const { done, dry } = at(days).plant;
  return `${done}${dry ? " dry" : ""}`;
};
const house = (days: string) => {
  const { done, dry } = at(days).house;
  return `${done}${dry ? " dry" : ""}`;
};

const read = (p: string) => readFileSync(new URL(`../../${p}`, import.meta.url), "utf8");

describe("the narcissus of the week", () => {
  it("starts as a healthy bulb and grows one step for each day done", () => {
    expect(plant("n")).toBe("0");
    expect(plant("y")).toBe("1");
    expect(plant("yyy")).toBe("3");
    // today is still open: nothing is lost before it ends
    expect(plant("yyyn")).toBe("3");
  });
  it("the first missed day: thirsty at the same step; each further one in a row: a step back, never below the bulb", () => {
    expect(plant("yyynn")).toBe("3 dry");
    expect(plant("yyynnn")).toBe("2 dry");
    expect(plant("yyynnnn")).toBe("1 dry");
    expect(plant("yyynnnnnnnn")).toBe("0 dry");
    expect(plant("nn")).toBe("0 dry");
  });
  it("the first day done after a miss only brings the water back; the next one grows", () => {
    expect(plant("yyny")).toBe("2");
    expect(at("yyny").plant.today).toBe("back");
    expect(plant("yynyy")).toBe("3");
    // a new miss after the recovery is a first miss again
    expect(plant("yynynn")).toBe("2 dry");
  });
  it("seven days complete it for the rest of that day; the next day starts a new bulb", () => {
    expect(at("yyyyyyy").plant).toMatchObject({ done: 7, full: true, finished: 1, today: "grew" });
    expect(at("yyyyyyyn").plant).toMatchObject({ done: 0, dry: false, full: false, finished: 1 });
    expect(at("yyyyyyyy").plant).toMatchObject({ done: 1, finished: 1 });
    expect(at("y".repeat(14)).plant.finished).toBe(2);
  });
  it("an excused day changes nothing, even between two missed ones; a habit done on it still counts", () => {
    expect(plant("yyen")).toBe("2");
    expect(plant("yynen")).toBe("2 dry");
    expect(plant("yynenn")).toBe("1 dry");
    const logs = { [FROM]: 1 };
    const items = [habit("h", logs)];
    const tl = buildTimeline(items, FROM, FROM, { asOf: FROM, weekStart: 6, excused: new Set([FROM]) });
    expect(growthDay(tl, items, FROM)).toBe("done");
  });
  it("a day made up later counts as if it had never been missed", () => {
    expect(plant("yynyn")).toBe("2");
    expect(plant("yyyyn")).toBe("4");
  });
});

describe("the house of thirty days", () => {
  it("stops and dims on missed days and never goes back", () => {
    expect(house("yyyynn")).toBe("4 dry");
    expect(house("yyyynnnnnnn")).toBe("4 dry");
    expect(house("yyyynnny")).toBe("4");
    expect(house("yyyynnnyy")).toBe("5");
  });
  it("is complete after thirty days done, then a new one starts the next day", () => {
    expect(at("y".repeat(30)).house).toMatchObject({ done: 30, full: true, finished: 1 });
    expect(at("y".repeat(30) + "n").house).toMatchObject({ done: 0, dry: false, finished: 1 });
  });
});

describe("what a day is", () => {
  const day = (items: Item[], d = FROM) => growthDay(buildTimeline(items, FROM, addDays(FROM, 9), { asOf: addDays(FROM, 9), weekStart: 6 }), items, d);
  it("one habit reached is enough; a part of one is not", () => {
    expect(day([habit("a", { [FROM]: 1 }), habit("b", {}), habit("c", {})])).toBe("done");
    expect(day([habit("a", { [FROM]: 40 }, { measure: "count", target: 100 })])).toBe("missed");
    expect(day([habit("a", { [FROM]: 100 }, { measure: "count", target: 100 })])).toBe("done");
  });
  it("a habit of the week counts on the day it is logged, and a day without it is not missed", () => {
    const weekly = habit("w", { [FROM]: 1 }, { freq: "weekly", target: 3 });
    expect(day([weekly])).toBe("done");
    expect(day([weekly], addDays(FROM, 1))).toBe("rest");
  });
  it("no habits yet: nothing is missed", () => {
    expect(day([])).toBe("rest");
  });
});

describe("the start", () => {
  it("is the feature's first day, renewed inside the days of logs kept on the device", () => {
    expect(isISODate(GROWTH_FROM)).toBe(true);
    expect(GROWTH_YEAR).toBeLessThan(HISTORY_DAYS);
    expect(growthStart(FROM, FROM)).toBe(FROM);
    expect(growthStart(FROM, addDays(FROM, 364))).toBe(FROM);
    expect(growthStart(FROM, addDays(FROM, 365))).toBe(addDays(FROM, 365));
    expect(growthStart(FROM, addDays(FROM, -5))).toBe(FROM);
  });
  it("before it, nothing counts", () => {
    const today = addDays(FROM, -1);
    const items = [habit("h", { [today]: 1 }, { effectiveFrom: addDays(FROM, -20) })];
    const tl = buildTimeline(items, addDays(FROM, -30), today, { asOf: today, weekStart: 6 });
    expect(growthOf(tl, items, FROM).plant).toMatchObject({ done: 0, dry: false, today: "none" });
  });
});

describe("the card", () => {
  const file = (p: string) => new URL(`../../public${p}`, import.meta.url);
  it("has a picture for every step", () => {
    expect(PLANT_NAMES).toHaveLength(PLANT_STEPS);
    expect(HOUSE_NEWS).toHaveLength(HOUSE_STEPS + 1);
    for (let n = 0; n <= PLANT_STEPS; n++) for (const dry of [false, true]) expect(existsSync(file(plantImage(n, dry))), plantImage(n, dry)).toBe(true);
    for (let n = 0; n <= HOUSE_STEPS; n++) expect(existsSync(file(houseImage(n))), houseImage(n)).toBe(true);
  });
  it("is on the standard home, and its pictures are kept on the device after first use", () => {
    expect(DEFAULT_WIDGETS).toContain("growth");
    expect(readFileSync(file("/mahdi/sw.js"), "utf8")).toContain("(icons|shrines|growth)");
  });
  it("never blames: it says what one habit brings back", () => {
    for (const s of ["yynn", "yynnn", "nn", "yyyyyynn"]) {
      const g = at(s);
      expect(growthWords("plant", g.plant, g.today)[1]).toContain("ترجّع ماءها");
      expect(growthWords("house", g.house, g.today)[1]).toContain("ما ضاع شي");
    }
    const rest = at("yye");
    expect(growthWords("plant", rest.plant, rest.today)[1]).toContain("راحة");
  });
});

describe("«نرجستي وبيتي» in a home arranged before it came", () => {
  it("comes first, with the person's own cards after it in their order", () => {
    expect(homeWidgets(["priorities", "daily", "quick", "week"])).toEqual(["growth", "priorities", "daily", "quick", "week"]);
  });
  it("turned off, it stays off: on the account and on the device", () => {
    const off = arrangedWidgets(["priorities", "quick"]);
    expect(homeWidgets(savedWidgets(off))).toEqual(["priorities", "quick"]);
    expect(homeWidgets(JSON.parse(JSON.stringify(off)))).toEqual(["priorities", "quick"]);
  });
  it("moved, it stays where the person put it; an emptied home stays empty", () => {
    expect(homeWidgets(savedWidgets(arrangedWidgets(["quick", "growth"])))).toEqual(["quick", "growth"]);
    expect(homeWidgets(["quick", "growth"])).toEqual(["quick", "growth"]);
    expect(homeWidgets([])).toEqual([]);
    expect(homeWidgets(savedWidgets(arrangedWidgets([])))).toEqual([]);
  });
  it("a page opened before the card came does not count as a choice, and nothing unknown is saved", () => {
    expect(savedWidgets(["quick", "week"])).toEqual(["quick", "week"]);
    expect(homeWidgets(savedWidgets(["quick", "week"]))).toEqual(["growth", "quick", "week"]);
    expect(savedWidgets(["quick", "nope", "knows:growth", "knows:growth"])).toEqual(["quick", "knows:growth"]);
  });
  it("the home saves what the person arranged with the mark, and the server keeps it", () => {
    expect(read("src/components/mahdi/HomeBoard.tsx")).toContain("json: { homeWidgets: kept }");
    expect(read("src/app/api/mahdi/profile/route.ts")).toContain("savedWidgets(body.homeWidgets)");
  });
});
