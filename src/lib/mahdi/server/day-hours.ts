// SERVER ONLY. «نظام اليوم»: a reminder when each thing in the person's hours starts (the owner, 30 December 2026: «ابدأ التنبيهات»). Runs
// in the per-minute tick. Only people with a device, with the reminders of their hours on, outside their quiet hours; what is done, silenced,
// or has a bell of its own at that minute gets none. Every send is CLAIMED first in `mahdi_push_log` (one row per thing and start time
// in a day), so a second tick or server sends nothing twice, and a thing moved to a later time is told again at its new one.
import { createHash } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { blocksOn, cleanDay, cleanRoutine, clockText, EMPTY_DAY, EMPTY_ROUTINE, marksWith, ringsOn, startsNow, type Block, type DayDoc, type HabitState, type Routine } from "../day-plan";
import { addDays, buildTimeline, dayGoals, dayStartMinute, inQuietHours, minuteOfDayIn, todayFor, todayIn, toMinutes, type ISODate } from "../engine";
import { toItems } from "../client/derive";
import { t } from "../i18n";
import { addChallenges, chunks, loadHabitData } from "./bulk";
import { clockOfRow, profilesWithClock } from "./clock";
import { pushToUser, type SubRow } from "./notify";
import { selectAll } from "./snapshot";

/** The log's `kind` of these reminders starts with this (kept out of the count of «تنبيهات تجيبك للتطبيق»). */
export const HOURS_KIND = "day:";
/** A run that was missed is made up for within these minutes; later than that the reminder is no use. */
const LATE = 3;
/** How long the log keeps them. */
const KEEP_DAYS = 2;

/** One claim per thing and start time: 26 characters (the log's `kind` holds 30). */
export const hourKind = (b: Pick<Block, "id" | "from">) => HOURS_KIND + createHash("sha256").update(`${b.id}@${b.from}`).digest("base64url").slice(0, 22);

interface Due {
  user: string;
  today: ISODate;
  startMin: number;
  doc: DayDoc;
  routine: Routine;
  starting: Block[];
  habitBells: boolean;
}

export async function dispatchDayHours(db: SupabaseClient, now: Date = new Date()): Promise<{ checked: number; sent: number }> {
  const result = { checked: 0, sent: 0 };
  // once an hour the old claims go
  if (now.getUTCMinutes() === 17) await db.from("mahdi_push_log").delete().like("kind", `${HOURS_KIND}%`).lt("day", addDays(todayIn("Etc/GMT+12", now), -KEEP_DAYS));

  const subs = await selectAll<SubRow>((a, b) => db.from("mahdi_push_subscriptions").select("id, user_id, endpoint, p256dh, auth, failures").order("id").range(a, b));
  const subsOf = new Map<string, SubRow[]>();
  for (const s of subs) (subsOf.get(s.user_id) ?? subsOf.set(s.user_id, []).get(s.user_id)!).push(s);

  // who has something starting now, by the clock alone
  const due: Due[] = [];
  for (const ids of chunks([...subsOf.keys()])) {
    const [pr, st, days, routines] = await Promise.all([
      profilesWithClock(db, "user_id, time_zone", ids),
      db.from("mahdi_notification_settings").select("user_id, quiet_start, quiet_end, habit_reminders").in("user_id", ids),
      db.from("mahdi_day_plans").select("user_id, day, data").in("user_id", ids).gte("day", addDays(todayIn("Etc/GMT+12", now), -1)).lte("day", todayIn("Etc/GMT-14", now)),
      db.from("mahdi_day_routines").select("user_id, data").in("user_id", ids),
    ]);
    if (days.error || routines.error) return result; // before SQL 0147 there are no hours on the account
    const setOf = new Map((st.data ?? []).map((s) => [s.user_id as string, s]));
    const docOf = new Map((days.data ?? []).map((d) => [`${d.user_id}|${d.day}`, d.data as unknown]));
    const routineOf = new Map((routines.data ?? []).map((r) => [r.user_id as string, r.data as unknown]));
    for (const p of pr.data ?? []) {
      const user = p.user_id as string;
      const clock = clockOfRow(p);
      const today = todayFor(clock, now);
      const [rawDoc, rawRoutine] = [docOf.get(`${user}|${today}`), routineOf.get(user)];
      if (!rawDoc && !rawRoutine) continue;
      result.checked++;
      const doc = rawDoc ? cleanDay(rawDoc) : EMPTY_DAY;
      const routine = rawRoutine ? cleanRoutine(rawRoutine) : EMPTY_ROUTINE;
      if (!routine.ring) continue;
      const startMin = dayStartMinute(clock.timeZone, today, clock.dayStart);
      const minute = minuteOfDayIn(clock.timeZone, now);
      const s = setOf.get(user);
      const starting = blocksOn(routine, doc, today, startMin).filter((b) => startsNow(b, minute, startMin, LATE) && !inQuietHours(b.from, s?.quiet_start ?? "23:00", s?.quiet_end ?? "07:00"));
      if (starting.length) due.push({ user, today, startMin, doc, routine, starting, habitBells: s?.habit_reminders !== false });
    }
  }
  if (!due.length) return result;

  // is it done already, from the habits or from the lists? (read only for the habits and tasks that start now)
  const habitUsers = due.filter((d) => d.starting.some((b) => b.habitId)).map((d) => d.user);
  const earliest = addDays(todayIn("Etc/GMT+12", now), -2);
  const habitData = habitUsers.length ? await loadHabitData(db, habitUsers, earliest) : new Map<string, never>();
  if (due.some((d) => d.starting.some((b) => b.habitId?.startsWith("c:")))) await addChallenges(db, habitData, earliest);
  const taskIds = due.flatMap((d) => d.starting.flatMap((b) => d.doc.links[b.id]?.id ?? []));
  const tasks = new Map<string, { at: number | null; done: boolean }>();
  for (const ids of chunks(taskIds)) {
    const { data } = await db.from("mahdi_day_tasks").select("id, at_time, done_at").in("id", ids);
    for (const x of data ?? []) tasks.set(x.id, { at: toMinutes(x.at_time?.slice(0, 5)), done: Boolean(x.done_at) });
  }

  for (const batch of chunks(due, 10)) {
    await Promise.all(
      batch.map(async (d) => {
        const mine = habitData.get(d.user);
        const goals = mine ? dayGoals(buildTimeline(toItems(mine.habits, mine.logs), d.today, d.today, { asOf: d.today, weekStart: 6 }), d.today) : [];
        const goalOf = (id: string) => goals.find((i) => i.itemId === id);
        const habit = (id: string): HabitState => {
          const goal = goalOf(id);
          if (!goal) return null;
          return (mine?.logs[id]?.[d.today] ?? 0) <= 0 ? "none" : goal.progress >= 1 ? "full" : "some";
        };
        const marks = marksWith(blocksOn(d.routine, d.doc, d.today, d.startMin), d.doc, habit, (id) => tasks.get(id)?.done ?? false);
        const rings = ringsOn({ doc: d.doc, routine: d.routine }, d.today, d.startMin, marks, (b, link) => {
          if (link && tasks.get(link.id)?.at === b.from) return true;
          const h = b.habitId && d.habitBells ? mine?.habits.find((x) => x.id === b.habitId) : null;
          return Boolean(h && toMinutes(h.reminderTime) === b.from && (goalOf(h.id)?.progress ?? 1) < 1);
        });
        const starting = new Set(d.starting.map((b) => b.id));
        for (const b of rings) {
          if (!starting.has(b.id)) continue;
          const kind = hourKind(b);
          // claim first (before SQL 0102 nothing can be claimed, so nothing is sent)
          if ((await db.from("mahdi_push_log").insert({ user_id: d.user, kind, day: d.today })).error) continue;
          // its own tag: one that takes the place of another comes without a sound
          const n = await pushToUser(db, subsOf.get(d.user)!, { title: t.alert.hours, body: t.alert.hoursBody(b.title, clockText(b.to)), url: "/mahdi/day-plan", tag: `mahdi-${kind}-${d.today}` });
          if (n > 0) result.sent++;
        }
      }),
    );
  }
  return result;
}
