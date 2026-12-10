// SERVER ONLY. «الأشهر الثلاثة»: the one push of an occasion night, at each person's Maghrib (the first night, ليلة
// الرغائب, 13, 15, 27 and the last night). Runs in the per-minute tick (and in the 15-minute one before SQL 0127). Only
// people with a device, with «مناسبات الأشهر الثلاثة» on, and not in their quiet hours; every send is CLAIMED first in
// `mahdi_push_log` (kind "months", day = their local date), so a second tick or server sends nothing.
import type { SupabaseClient } from "@supabase/supabase-js";
import { addDays, diffDays, inQuietHours, minuteOfDayIn, todayIn } from "../engine";
import { engageOn, parseEngage } from "../engage";
import { monthsAlertFor, MONTHS_PUSH_KIND, MONTHS_WINDOW_MIN, occasionNights } from "../months/alerts";
import { cleanAdjust, CURRENT, type Adjust } from "../months/season";
import { chunks } from "./bulk";
import { clockOfRow, profilesWithClock } from "./clock";
import { pushToUser, type SubRow } from "./notify";
import { selectAll } from "./snapshot";

/** Is any place on Earth near an occasion night's evening now? (most minutes of the year: no, and nothing is read) */
function nearOccasion(now: Date): boolean {
  const utc = todayIn("UTC", now);
  for (const n of occasionNights(CURRENT, 0).keys()) {
    // the evening of night n is the Gregorian day before day n; a crescent shift moves it a day either way
    const evening = addDays(CURRENT.first, n - 2);
    if (Math.abs(diffDays(utc, evening)) <= 2) return true;
  }
  return false;
}

export async function dispatchMonths(db: SupabaseClient, now: Date = new Date(), windowMin = MONTHS_WINDOW_MIN) {
  const result = { checked: 0, sent: 0 };
  if (!nearOccasion(now)) return result;
  const subs = await selectAll<SubRow>((a, b) => db.from("mahdi_push_subscriptions").select("id, user_id, endpoint, p256dh, auth, failures").order("id").range(a, b));
  const subsOf = new Map<string, SubRow[]>();
  for (const s of subs) (subsOf.get(s.user_id) ?? subsOf.set(s.user_id, []).get(s.user_id)!).push(s);
  const users = [...subsOf.keys()];
  result.checked = users.length;
  for (const ids of chunks(users)) {
    const [pr, st, mo] = await Promise.all([
      profilesWithClock(db, "user_id, time_zone", ids),
      db.from("mahdi_notification_settings").select("user_id, quiet_start, quiet_end, engage").in("user_id", ids),
      db.from("mahdi_months").select("user_id, plan").eq("season", CURRENT.id).in("user_id", ids),
    ]);
    const setOf = new Map((st.data ?? []).map((s) => [s.user_id as string, s]));
    // before SQL 0139 there is no table: everyone's crescent is the season's
    const adjustOf = new Map<string, Adjust>((mo.error ? [] : (mo.data ?? [])).map((m) => [m.user_id as string, cleanAdjust((m.plan as { adjust?: unknown } | null)?.adjust)]));
    for (const p of pr.data ?? []) {
      const u = p.user_id as string;
      const s = setOf.get(u);
      if (!engageOn(parseEngage(s?.engage), "months")) continue;
      const alert = monthsAlertFor(CURRENT, clockOfRow(p), now, adjustOf.get(u) ?? 0, windowMin);
      if (!alert) continue;
      if (inQuietHours(minuteOfDayIn(p.time_zone, now), s?.quiet_start ?? "23:00", s?.quiet_end ?? "07:00")) continue;
      // claim first (before SQL 0102 nothing is claimed, so nothing is sent)
      const claim = await db.from("mahdi_push_log").insert({ user_id: u, kind: MONTHS_PUSH_KIND, day: alert.day });
      if (claim.error) continue;
      if ((await pushToUser(db, subsOf.get(u)!, { title: alert.title, body: alert.body, url: alert.url, tag: alert.tag })) > 0) result.sent++;
    }
  }
  return result;
}
