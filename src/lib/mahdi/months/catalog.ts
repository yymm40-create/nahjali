// «الأشهر الثلاثة» · the shape of the month's content (config/mahdi/months/rajab.json, built by script from Mafatih
// al-Jinan) and what can be worked out from a light index of it. Pure and JSON-free, so client screens can use it with
// the light index the server page hands them (the whole file never goes into a client bundle).

import { lastDay, raghaibNight, type Adjust, type DayTime, type Season } from "./season";

export type ItemKind = "dua" | "dhikr" | "istighfar" | "salat" | "sawm" | "ziyara" | "ghusl" | "sadaqa" | "info";

export interface Recite {
  text: string;
  count: number | null;
}

export interface Item {
  id: string;
  order: number;
  scope: "general" | "dated" | "ref";
  day: number | null;
  lastDay: boolean;
  time: "night" | "day" | "both" | null;
  days: number[];
  rule: "first-friday-night" | null;
  occasion: string | null;
  number: string | null;
  title: string;
  kind: ItemKind;
  instruction: string;
  recite: Recite[];
  note: string | null;
  footnotes: { after: string; note: string }[];
  variants: { part: number; here: string; other: string; source: string }[];
  refs: string[];
  page: string;
}

export interface Content {
  month: string;
  version: number;
  sources: { label: string; url: string }[];
  items: Item[];
}

export interface Guide {
  itemId: string;
  rakaat: number;
  salamEvery: number | null;
  perRakaa: { what: string; times: number }[];
  after: { recite: number | null; what: string | null; times: number | null; posture: "sitting" | "sujud" | "raised-hands" | null }[];
  quote: string;
}

/** What a list needs of an item (no long texts). */
export type IndexItem = Pick<Item, "id" | "order" | "scope" | "day" | "lastDay" | "time" | "days" | "rule" | "occasion" | "number" | "title" | "kind"> & {
  /** has recited text (the reader opens big type) */
  recites: boolean;
  /** has a prayer guide */
  guide: boolean;
};

export const lightIndex = (items: readonly Item[], guides: readonly Guide[] = []): IndexItem[] => {
  const g = new Set(guides.map((x) => x.itemId));
  return items.map((i) => ({
    id: i.id,
    order: i.order,
    scope: i.scope,
    day: i.day,
    lastDay: i.lastDay,
    time: i.time,
    days: i.days,
    rule: i.rule,
    occasion: i.occasion,
    number: i.number,
    title: i.title,
    kind: i.kind,
    recites: i.recite.length > 0,
    guide: g.has(i.id),
  }));
};

type Dated = Pick<Item, "scope" | "day" | "lastDay" | "time" | "days" | "rule">;

/** The days a dated item falls on, with the month's last day put where it really is (29 or 30). */
export function daysOf(i: Dated, s: Season, adjust: Adjust = 0): number[] {
  if (i.scope !== "dated") return [];
  if (i.rule === "first-friday-night") return [raghaibNight(s, adjust)];
  if (i.lastDay) return [lastDay(s)];
  const days = i.days.length ? i.days : i.day ? [i.day] : [];
  return [...new Set(days.map((d) => (d === 30 ? lastDay(s) : d)).filter((d) => d >= 1 && d <= lastDay(s)))];
}

const timeMatches = (i: Dated, time: DayTime) => (i.rule ? time === "night" : i.time === time || i.time === "both");

/** The dated items of the night or the day of `day` (spans, the last day and ليلة الرغائب included), in Mafatih order. */
export function itemsOnIn<T extends Dated & { order: number }>(list: readonly T[], day: number, time: DayTime, s: Season, adjust: Adjust = 0): T[] {
  return list.filter((i) => i.scope === "dated" && timeMatches(i, time) && daysOf(i, s, adjust).includes(day)).sort((a, b) => a.order - b.order);
}

/** Occasion names that are not just «الليلة الأولى…/اليوم الأول…» headings. */
const realOccasion = (o: string | null): o is string => !!o && !/^(الليلة|اليوم) /.test(o);

export interface DayOccasions {
  night: string[];
  day: string[];
}

/** day → the occasions of its night and its day (for the calendar and the header). */
export function occasionsIn(list: readonly (Dated & Pick<Item, "occasion" | "order">)[], s: Season, adjust: Adjust = 0): Record<number, DayOccasions> {
  const out: Record<number, DayOccasions> = {};
  for (const i of [...list].sort((a, b) => a.order - b.order)) {
    if (i.scope !== "dated" || !realOccasion(i.occasion)) continue;
    for (const d of daysOf(i, s, adjust)) {
      const o = (out[d] ??= { night: [], day: [] });
      const times: DayTime[] = i.rule ? ["night"] : i.time === "both" ? ["night", "day"] : i.time === "night" ? ["night"] : ["day"];
      for (const t of times) if (!o[t].includes(i.occasion)) o[t].push(i.occasion);
    }
  }
  return out;
}

/** The days Mafatih names for fasting (from its dated fasting items). */
export function fastDaysIn(list: readonly (Dated & Pick<Item, "kind">)[], s: Season, adjust: Adjust = 0): number[] {
  return [...new Set(list.filter((i) => i.kind === "sawm" && i.scope === "dated").flatMap((i) => daysOf(i, s, adjust)))].sort((a, b) => a - b);
}

export const KIND_LABEL: Record<ItemKind, string> = {
  dua: "دعاء",
  dhikr: "ذكر",
  istighfar: "استغفار",
  salat: "صلاة",
  sawm: "صيام",
  ziyara: "زيارة",
  ghusl: "غسل",
  sadaqa: "صدقة",
  info: "",
};

/** The library's groups («الأعمال»). */
export type Group = "daily" | "counters" | "prayers" | "fasting" | "ziyarat" | "dated";
export const GROUPS: { id: Group; label: string }[] = [
  { id: "daily", label: "اليومية" },
  { id: "counters", label: "عدّادات الشهر" },
  { id: "prayers", label: "الصلوات" },
  { id: "fasting", label: "الصيام" },
  { id: "ziyarat", label: "الزيارات" },
  { id: "dated", label: "الليالي والأيام" },
];

/** The library group of an item: month counters, prayers, fasting, ziyarat, the dated nights and days, else the daily. */
export function groupOf(i: Pick<Item, "id" | "scope" | "kind">, counterIds: readonly string[]): Group {
  if (i.scope === "dated") return "dated";
  if (i.scope === "ref" || i.kind === "ziyara") return "ziyarat";
  if (counterIds.includes(i.id)) return "counters";
  if (i.kind === "sawm") return "fasting";
  if (i.kind === "salat") return "prayers";
  return "daily";
}

/** «الليلة ١٣» / «اليوم ١٣» / Mafatih's ordinal — when an item is. */
export function whenOf(i: Pick<Item, "scope" | "day" | "days" | "time" | "rule" | "lastDay" | "number" | "occasion">, arNum: (n: number) => string): string {
  if (i.rule) return "ليلة الرغائب";
  if (i.lastDay) return "آخر يوم من الشهر";
  if (i.scope === "dated" && i.day) {
    const span = i.days.length > 1 ? `${arNum(i.days[0])}–${arNum(i.days[i.days.length - 1])}` : arNum(i.day);
    return `${i.time === "night" ? "الليلة" : i.time === "day" ? "اليوم" : ""} ${span}`.trim();
  }
  return i.number ?? "";
}
