// «الأشهر الثلاثة» · the season's clock. A Hijri day N is its NIGHT first (from Maghrib of the Gregorian day before) and
// then its DAY (Fajr → Maghrib): after Maghrib it is already the night of the next day, and between midnight and Fajr it
// is still that night. Maghrib and Fajr are the person's own (their time zone and «بداية يومي» place, Ja'fari angles).
// Pure: no React, no database.

import { addDays, diffDays, weekday, type ISODate } from "../engine/dates";
import { localClock, prayerMinutes, type Clock } from "../engine/day-start";

export type MonthId = "rajab" | "shaban" | "ramadan";
/**
 * How ليلة الرغائب is found (THE OWNER STILL HAS TO CONFIRM — one constant in SEASONS):
 *  "first-friday-night"   the first Friday night of the month, whatever its date;
 *  "after-first-thursday" the Friday night that follows the first Thursday of the month — the form of the deed in
 *                         Mafatih starts from it («أن يصوم أول خميس من رجب ثم يصلي بين صلاتي المغرب والعشاء»).
 * In 1448 the month's first night is itself a Friday night, so the two differ: night 1 vs night 8.
 */
export type RaghaibRule = "first-friday-night" | "after-first-thursday";

export interface Season {
  id: string;
  month: MonthId;
  hijriYear: number;
  /** the Gregorian date of the month's first DAY (its first night is the evening before) */
  first: ISODate;
  length: 29 | 30;
  raghaib: RaghaibRule;
}

/**
 * The owner's date: he wrote on Thu 10 Dec 2026 at 18:27 Riyadh time that Rajab entered that night, so the first NIGHT is
 * Thu 10 Dec and the first DAY is Fri 11 Dec 2026 (Umm al-Qura is one day earlier: not used here). `length` stays 30
 * until the Sha'ban crescent is known — one constant to change. `raghaib` is the owner's choice to confirm (see above).
 */
export const SEASONS: readonly Season[] = [{ id: "rajab-1448", month: "rajab", hijriYear: 1448, first: "2026-12-11", length: 30, raghaib: "after-first-thursday" }];

export const CURRENT: Season = SEASONS[0];
export const seasonById = (id: unknown): Season | null => SEASONS.find((s) => s.id === id) ?? null;

export type Adjust = -1 | 0 | 1;
export const cleanAdjust = (v: unknown): Adjust => (v === -1 || v === 1 ? v : 0);

export type DayTime = "night" | "day";

export interface Moment {
  phase: "before" | "in" | "after";
  /** 1..length (1 before the season, length after it) */
  day: number;
  time: DayTime;
  /** the Gregorian date of that Hijri DAY */
  date: ISODate;
  /** days left in the month, this one included (0 after the season) */
  daysLeft: number;
  /** before the season: days until its first DAY (1 = the first night is tonight or now) */
  toStart?: number;
}

const firstOf = (s: Season, adjust: Adjust = 0) => addDays(s.first, adjust);

/** The Gregorian date of Hijri day n (its DAY; its night is the evening before). */
export const dateOfDay = (s: Season, n: number, adjust: Adjust = 0): ISODate => addDays(firstOf(s, adjust), n - 1);
/** 0 = Sunday … 6 = Saturday, of the DAY of n. */
export const weekdayOfDay = (s: Season, n: number, adjust: Adjust = 0) => weekday(dateOfDay(s, n, adjust));
export const lastDay = (s: Season) => s.length;
/** the white days (and their nights): 13, 14, 15 */
export const isWhiteDay = (n: number) => n >= 13 && n <= 15;

/** The night of ليلة الرغائب, as a day number, by the season's rule. */
export function raghaibNight(s: Season, adjust: Adjust = 0, rule: RaghaibRule = s.raghaib): number {
  for (let n = 1; n <= s.length; n++) {
    const wd = weekdayOfDay(s, n, adjust);
    if (rule === "first-friday-night" && wd === 5) return n; // the night before a Friday DAY is a Friday night
    if (rule === "after-first-thursday" && wd === 4) return n + 1;
  }
  return 1;
}

/** The moon's age as a share of its cycle on the night of n: 0 = new, 0.5 = full. For the drawing only. */
export function moonPhase(n: number): number {
  const p = (Math.max(1, Math.min(30, n)) - 0.5) / 29.53;
  return Math.min(0.999, Math.max(0, p));
}

const MAGHRIB_FALLBACK = 18 * 60;
const FAJR_FALLBACK = 5 * 60;

/** Where «now» is in the season for this person. */
export function momentOf(s: Season, clock: Clock, now: Date | number = Date.now(), adjust: Adjust = 0): Moment {
  const { date, minute } = localClock(clock.timeZone, now);
  const pm = prayerMinutes(clock.timeZone, date, clock.dayStart);
  const maghrib = pm.maghrib ?? MAGHRIB_FALLBACK;
  const fajr = pm.fajr ?? FAJR_FALLBACK;
  let dayDate: ISODate;
  let time: DayTime;
  if (minute >= maghrib) {
    dayDate = addDays(date, 1);
    time = "night";
  } else if (minute < fajr) {
    dayDate = date;
    time = "night";
  } else {
    dayDate = date;
    time = "day";
  }
  const n = diffDays(dayDate, firstOf(s, adjust)) + 1;
  if (n < 1) return { phase: "before", day: 1, time, date: dayDate, daysLeft: s.length, toStart: 1 - n };
  if (n > s.length) return { phase: "after", day: s.length, time, date: dayDate, daysLeft: 0 };
  return { phase: "in", day: n, time, date: dayDate, daysLeft: s.length - n + 1 };
}

/** Arabic-Indic digits for the person's eye. */
export const arNum = (n: number) => String(n).replace(/\d/g, (d) => "٠١٢٣٤٥٦٧٨٩"[Number(d)]);

export const MONTH_NAMES: Record<MonthId, string> = { rajab: "رجب", shaban: "شعبان", ramadan: "شهر رمضان" };
export const WEEKDAYS = ["الأحد", "الاثنين", "الثلاثاء", "الأربعاء", "الخميس", "الجمعة", "السبت"] as const;

/** «ليلة ١٣ رجب» / «يوم ١٣ رجب» */
export const momentTitle = (s: Season, day: number, time: DayTime) => `${time === "night" ? "ليلة" : "يوم"} ${arNum(day)} ${MONTH_NAMES[s.month]}`;
