import { NextResponse } from "next/server";
import { ITEMS } from "@/lib/mahdi/months/content";
import { cleanPlan } from "@/lib/mahdi/months/plan";
import { seasonById } from "@/lib/mahdi/months/season";
import { t } from "@/lib/mahdi/i18n";
import { mahdiRoute, readJson, requireProfile, UserError } from "@/lib/mahdi/server/api";
import { missingTable } from "@/lib/mahdi/server/inbox";

const KNOWN = new Set(ITEMS.map((i) => i.id));

/** «الأشهر الثلاثة»: my plan for a season (null when none). `ready` is false until SQL 0139 runs (the page keeps it on the device). */
export const GET = mahdiRoute(async (req: Request) => {
  const { supabase } = await requireProfile(req);
  const season = seasonById(new URL(req.url).searchParams.get("season"));
  if (!season) throw new UserError(t.errors.invalid, 400);
  const { data, error } = await supabase.from("mahdi_months").select("plan").eq("season", season.id).maybeSingle();
  if (error) {
    if (missingTable(error)) return NextResponse.json({ ready: false, plan: null });
    throw error;
  }
  return NextResponse.json({ ready: true, plan: data ? cleanPlan(data.plan, KNOWN) : null });
});

/** Saves the plan of a season (checked strictly: unknown ids are dropped). */
export const PUT = mahdiRoute(async (req: Request) => {
  const { supabase, user } = await requireProfile(req);
  const plan = cleanPlan((await readJson(req, 64_000)).plan, KNOWN);
  if (!plan) throw new UserError(t.errors.invalid, 400);
  const { error } = await supabase.from("mahdi_months").upsert({ user_id: user.id, season: plan.season, plan, updated_at: new Date().toISOString() });
  if (error) {
    if (missingTable(error)) return NextResponse.json({ ready: false, plan });
    throw error;
  }
  return NextResponse.json({ ready: true, plan });
});
