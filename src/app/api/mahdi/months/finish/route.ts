import { NextResponse } from "next/server";
import { maxDate, todayFor } from "@/lib/mahdi/engine";
import { finishIds } from "@/lib/mahdi/months/plan";
import { cleanAdjust, momentOf, seasonById } from "@/lib/mahdi/months/season";
import { t } from "@/lib/mahdi/i18n";
import { check, mahdiRoute, readJson, requireProfile, UserError } from "@/lib/mahdi/server/api";
import type { VersionRow } from "@/lib/mahdi/server/rows";
import { loadSnapshot } from "@/lib/mahdi/server/snapshot";

/**
 * «انتهى رجب: أرشف عاداته»: habits have no end date, so after the season the habits made from it are archived the way
 * «أرشف» on a habit does it (a new version from today with the state archived; the history stays). «عمل كل يوم وليلة في
 * الأشهر الثلاثة» is left as it is: it continues through Sha'ban and Ramadan. The counters' habits and «أعمال رجب الخاصة» are archived too.
 */
export const POST = mahdiRoute(async (req: Request) => {
  const { supabase, user, profile } = await requireProfile(req);
  const body = await readJson(req);
  const season = seasonById(body.season);
  if (!season) throw new UserError(t.errors.invalid, 400);
  if (momentOf(season, profile, Date.now(), cleanAdjust(body.adjust)).phase !== "after") throw new UserError("رجب ما خلص للحين.", 409);
  const raw = body.links && typeof body.links === "object" ? (body.links as Record<string, unknown>) : {};
  // the daily deeds, the month counters and «أعمال رجب الخاصة» (not the one that continues)
  const ids = finishIds(raw).slice(0, 50);
  let archived = 0;
  for (const id of ids) {
    // RLS: only the person's own habits are found
    const versions = (await supabase.from("mahdi_habit_versions").select("*").eq("habit_id", id).order("effective_from", { ascending: true })).data as VersionRow[] | null;
    const latest = versions?.[versions.length - 1];
    if (!versions || !latest || latest.state === "archived") continue;
    const from = maxDate(todayFor(profile), versions[0].effective_from);
    check(
      await supabase.from("mahdi_habit_versions").upsert(
        { habit_id: id, user_id: user.id, effective_from: from, measure: latest.measure, target: Number(latest.target), unit: latest.unit, freq: latest.freq, days: latest.days, state: "archived", reason: "", prev_state: null },
        { onConflict: "habit_id,effective_from" },
      ),
    );
    archived++;
  }
  return NextResponse.json({ archived, snapshot: await loadSnapshot(supabase, profile) });
});
