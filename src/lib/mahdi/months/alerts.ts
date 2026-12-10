// «الأشهر الثلاثة» · the one push of an occasion night: at the person's Maghrib on the nights that have an occasion
// (the first night, ليلة الرغائب, 13, 15, 27 and the last night). Pure: which alert at which minute. The dispatcher
// (server/months.ts) claims each send in mahdi_push_log (kind "months", day = the local date), so it goes once.

import { addDays, diffDays, type ISODate } from "../engine/dates";
import { localClock, prayerMinutes, type Clock } from "../engine/day-start";
import { lastDay, raghaibNight, type Adjust, type Season } from "./season";

export const MONTHS_PUSH_KIND = "months";
/** The cron may run a little late: the alert stays due this many minutes after Maghrib (the claim keeps it to one). */
export const MONTHS_WINDOW_MIN = 10;

export interface MonthsAlert {
  title: string;
  body: string;
  url: string;
  tag: string;
  /** the local Gregorian date it was sent on (the claim's day) */
  day: ISODate;
  /** the Hijri night it is about */
  night: number;
}

/** The occasion nights of a season and their line (our words: no ruling, no reward). */
export function occasionNights(s: Season, adjust: Adjust = 0): Map<number, string> {
  const m = new Map<number, string>();
  m.set(1, "الليلة أول ليلة من رجب");
  m.set(13, "الليلة أول الليالي البيض");
  m.set(15, "الليلة ليلة النصف من رجب");
  m.set(27, "الليلة ليلة المبعث");
  m.set(lastDay(s), "الليلة آخر ليلة من رجب");
  // ليلة الرغائب wins its night (in 1448 under one of the rules it is the first night)
  m.set(raghaibNight(s, adjust), "الليلة ليلة الرغائب");
  return m;
}

/** The push due at this minute for this person, or null. */
export function monthsAlertFor(s: Season, clock: Clock, now: Date | number, adjust: Adjust = 0, windowMin = MONTHS_WINDOW_MIN): MonthsAlert | null {
  const { date, minute } = localClock(clock.timeZone, now);
  const maghrib = prayerMinutes(clock.timeZone, date, clock.dayStart).maghrib;
  if (maghrib === null || minute < maghrib || minute >= maghrib + windowMin) return null;
  const night = diffDays(addDays(date, 1), addDays(s.first, adjust)) + 1;
  if (night < 1 || night > s.length) return null;
  const title = occasionNights(s, adjust).get(night);
  if (!title) return null;
  return { title, body: "افتح أعمال الليلة", url: "/mahdi/months/rajab", tag: `mahdi-months-${night}`, day: date, night };
}
