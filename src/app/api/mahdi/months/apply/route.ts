import { NextResponse } from "next/server";
import { MAHDI_LIMITS, PROJECT_COLORS } from "@config/mahdi";
import { maxDate, todayFor } from "@/lib/mahdi/engine";
import { cleanPlan, habitsFor, specsFor, type HabitSpec } from "@/lib/mahdi/months/plan";
import { cleanAdjust, dateOfDay, momentOf, seasonById } from "@/lib/mahdi/months/season";
import { t } from "@/lib/mahdi/i18n";
import { check, mahdiRoute, readJson, requireId, requireProfile, UserError } from "@/lib/mahdi/server/api";
import { loadSnapshot } from "@/lib/mahdi/server/snapshot";

const PROJECT = { name: "شهر رجب", icon: "🌙", color: "lapis" } as const;

/**
 * «أدخلها في عاداتي»: makes the habits of the picked deeds (daily duas and dhikr, the Friday prayer…) in a new project
 * «شهر رجب» or one of the person's projects. The specs are rebuilt here from the ids (names, units, frequencies and the
 * allowed numbers only), never taken from the page. Deeds already linked to a habit that still exists are skipped.
 *
 * `keys` (the auto-add, right after a pick): only those keys — picked daily deeds, picked month counters (a count habit,
 * its goal today's share) and «أعمال رجب الخاصة» — go in, into the plan's project «شهر رجب» (made when missing), and only
 * while the season has not ended. `added` = the links made now.
 */
export const POST = mahdiRoute(async (req: Request) => {
  const { supabase, user, profile } = await requireProfile(req);
  const body = await readJson(req);
  const season = seasonById(body.season);
  if (!season) throw new UserError(t.errors.invalid, 400);
  // the links the page knows about count only for habits of this person that still exist (RLS: own rows only)
  const rawLinks = body.links && typeof body.links === "object" ? (body.links as Record<string, unknown>) : {};
  const linkIds = Object.values(rawLinks).filter((v): v is string => typeof v === "string");
  const alive = new Set<string>();
  if (linkIds.length) {
    // alive = still there and its latest version is not archived (a habit taken out of «عاداتي» frees its deed)
    const { data } = await supabase.from("mahdi_habit_versions").select("habit_id, effective_from, state").in("habit_id", linkIds.slice(0, 50));
    const last = new Map<string, { from: string; state: string }>();
    for (const v of (data ?? []) as { habit_id: string; effective_from: string; state: string }[]) {
      const cur = last.get(v.habit_id);
      if (!cur || v.effective_from >= cur.from) last.set(v.habit_id, { from: v.effective_from, state: v.state });
    }
    for (const [id, v] of last) if (v.state !== "archived") alive.add(id);
  }
  const plan = cleanPlan({
    season: season.id,
    picks: body.picks,
    targets: body.targets,
    counters: body.counters,
    done: body.done,
    adjust: body.adjust,
    links: Object.fromEntries(Object.entries(rawLinks).filter(([, v]) => alive.has(v as string))),
  });
  if (!plan) throw new UserError(t.errors.invalid, 400);
  const auto = Array.isArray(body.keys);
  let specs: HabitSpec[];
  if (auto) {
    const moment = momentOf(season, profile, Date.now(), cleanAdjust(body.adjust));
    if (moment.phase === "after") throw new UserError("رجب خلص.", 409);
    const keys = (body.keys as unknown[]).filter((k): k is string => typeof k === "string").slice(0, 40);
    specs = specsFor(plan, keys, moment.phase === "in" ? moment.daysLeft : season.length);
    if (!specs.length) return NextResponse.json({ made: 0, added: {}, links: plan.links, projectId: plan.projectId, snapshot: null });
  } else {
    specs = habitsFor(plan);
    if (!specs.length) throw new UserError("اختر عمل يومي واحد على الأقل يدخل في عاداتك.", 400);
  }

  const [{ count: habits }, { count: projects }] = await Promise.all([
    supabase.from("mahdi_habits").select("id", { count: "exact", head: true }),
    supabase.from("mahdi_projects").select("id", { count: "exact", head: true }),
  ]);
  if ((habits ?? 0) + specs.length > MAHDI_LIMITS.maxHabits) throw new UserError(t.errors.tooMany, 403);

  let projectId: string | null = null;
  if (auto) {
    // the plan's project when it is still there, else a living «شهر رجب», else a new one
    const known = typeof body.projectId === "string" && /^[0-9a-f-]{36}$/i.test(body.projectId) ? body.projectId : null;
    if (known) projectId = (await supabase.from("mahdi_projects").select("id").eq("id", known).is("archived_at", null).maybeSingle()).data?.id ?? null;
    if (!projectId) projectId = (await supabase.from("mahdi_projects").select("id").eq("name", PROJECT.name).is("archived_at", null).limit(1).maybeSingle()).data?.id ?? null;
  }
  if (projectId) {
    /* found above */
  } else if (body.where === "existing") {
    projectId = requireId(body.projectId);
    const p = (await supabase.from("mahdi_projects").select("id, archived_at").eq("id", projectId).maybeSingle()).data;
    if (!p) throw new UserError(t.errors.notFound, 404);
    if (p.archived_at) throw new UserError(t.errors.archivedProject, 409);
  } else {
    if ((projects ?? 0) + 1 > MAHDI_LIMITS.maxProjects) throw new UserError(t.errors.tooMany, 403);
    const color = PROJECT_COLORS.includes(PROJECT.color) ? PROJECT.color : PROJECT_COLORS[0];
    projectId = (
      check(await supabase.from("mahdi_projects").insert({ user_id: user.id, name: PROJECT.name, icon: PROJECT.icon, color, sort_order: projects ?? 0 }).select("id").single()) as { id: string }
    ).id;
  }

  // the person's today, or the season's first day when it has not begun
  const start = maxDate(todayFor(profile), dateOfDay(season, 1));
  const links: Record<string, string> = { ...plan.links };
  const added: Record<string, string> = {};
  let made = 0;
  for (const s of specs) {
    links[s.key] = added[s.key] = check(
      await supabase.rpc("mahdi_create_habit", {
        p_project: projectId,
        p_name: s.name.slice(0, MAHDI_LIMITS.habitNameMax),
        p_icon: s.icon,
        p_category: "شهر رجب",
        p_notes: s.notes.slice(0, MAHDI_LIMITS.notesMax),
        p_reminder: null,
        p_start: start,
        p_measure: s.measure,
        p_target: s.target,
        p_unit: s.unit.slice(0, MAHDI_LIMITS.unitMax),
        p_freq: s.freq,
        p_days: s.days,
      }),
    ) as string;
    made++;
  }
  return NextResponse.json({ made, added, links, projectId, snapshot: await loadSnapshot(supabase, profile) });
});
