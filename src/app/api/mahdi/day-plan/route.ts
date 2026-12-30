import { NextResponse } from "next/server";
import { addDays, todayFor } from "@/lib/mahdi/engine";
import { cleanDay, cleanRoutine, PLAN_MAX } from "@/lib/mahdi/day-plan";
import { t } from "@/lib/mahdi/i18n";
import { check, mahdiRoute, readJson, requireProfile, UserError } from "@/lib/mahdi/server/api";
import { parseDate } from "@/lib/mahdi/server/validate";

// «نظام اليوم»: a day's plan and what repeats, through the person's own session (RLS). Needs migration 0147; before it runs
// `ready` is false and the app keeps the plan on the device (src/lib/mahdi/client/day-plan.ts).

const MISSING = ["42P01", "42703", "PGRST204", "PGRST205"];
const missing = (e: unknown) => MISSING.includes((e as { code?: string } | null)?.code ?? "");
const noStore = { headers: { "Cache-Control": "private, no-store" } };

/** The day asked for: up to a month back and a month ahead. */
function dayOf(v: unknown, today: string) {
  const day = parseDate(v);
  if (day < addDays(today, -PLAN_MAX.back) || day > addDays(today, PLAN_MAX.ahead)) throw new UserError(t.errors.invalid, 400);
  return day;
}

/** ?day=YYYY-MM-DD → { ready, doc, routine } (null: nothing saved yet). */
export const GET = mahdiRoute(async (req: Request) => {
  const { supabase, user, profile } = await requireProfile(req);
  const day = dayOf(new URL(req.url).searchParams.get("day"), todayFor(profile));
  const [d, r] = await Promise.all([
    supabase.from("mahdi_day_plans").select("data").eq("user_id", user.id).eq("day", day).maybeSingle(),
    supabase.from("mahdi_day_routines").select("data").eq("user_id", user.id).maybeSingle(),
  ]);
  if (missing(d.error) || missing(r.error)) return NextResponse.json({ ready: false, doc: null, routine: null }, noStore);
  const doc = check(d)?.data;
  const routine = check(r)?.data;
  return NextResponse.json({ ready: true, doc: doc ? cleanDay(doc) : null, routine: routine ? cleanRoutine(routine) : null }, noStore);
});

/** Saves what changed: { day, doc? , routine? }. */
export const PUT = mahdiRoute(async (req: Request) => {
  const { supabase, user, profile } = await requireProfile(req);
  const body = await readJson(req, 192 * 1024);
  const day = dayOf(body.day, todayFor(profile));
  const updated_at = new Date().toISOString();
  const saves = [
    ...(body.doc ? [supabase.from("mahdi_day_plans").upsert({ user_id: user.id, day, data: cleanDay(body.doc), updated_at }, { onConflict: "user_id,day" })] : []),
    ...(body.routine ? [supabase.from("mahdi_day_routines").upsert({ user_id: user.id, data: cleanRoutine(body.routine), updated_at }, { onConflict: "user_id" })] : []),
  ];
  if (!saves.length) throw new UserError(t.errors.invalid, 400);
  for (const res of await Promise.all(saves)) {
    if (missing(res.error)) return NextResponse.json({ ready: false });
    check(res);
  }
  return NextResponse.json({ ready: true });
});
