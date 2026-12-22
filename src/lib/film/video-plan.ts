// «📐 تخطيط الفيديو» on the server (config/film-plan.ts has the plan's shape and rules): the director writes a generation's
// camera-and-blocking plan, the page draws and records it, and the recording goes with that generation's video.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { callClaudeJson, claudeCost, totalTokens } from "./anthropic";
import { forTask, withClaude } from "./claude-model";
import { failJob, startJob, succeedJob } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { cleanPlan, planKey, planLegendNote, PLAN_COLORS, PLAN_EDIT_SYSTEM, PLAN_SCHEMA, PLAN_SYSTEM, type VideoPlan } from "@config/film-plan";
import type { DirectorVersion } from "./director";

const db = () => createAdminClient();
const ESTIMATE_USD = 0.3;
/** An edit in words is cheap (the owner: «فلكسبل للتعديل المتكرر الرخيص جدا»): the plan and the note only, on the lightest mind. */
const EDIT_ESTIMATE_USD = 0.05;
const EDIT_MODEL = "claude-haiku-5-5";
/** The longest plan recording accepted (a minute at the stage's small size stays a few MB). */
const MAX_PLAN_BYTES = 60 * 1024 * 1024;

type User = { id: string; email?: string | null };

/** The generation's live plan (the latest that is not dropped), if any. */
export async function planOf(projectId: string, genId: string): Promise<FilmAsset | null> {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "upload").eq("ref_key", planKey(genId)).in("status", ["generated", "approved"]).order("created_at", { ascending: false }).limit(1).maybeSingle();
  return (data as FilmAsset | null) ?? null;
}

/** Every generation's live plan of a project (for the director's page). */
export async function plansOf(projectId: string): Promise<FilmAsset[]> {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "upload").like("ref_key", "GEN-%:P").in("status", ["generated", "approved"]).order("created_at", { ascending: true });
  const last = new Map<string, FilmAsset>();
  for (const a of (data ?? []) as FilmAsset[]) last.set(a.ref_key, a);
  return [...last.values()];
}

/** The live plans of an anime project's scenes (scene id → its plan). */
export async function scenePlansOf(projectId: string, sceneIds: string[]): Promise<Map<string, FilmAsset>> {
  const last = new Map<string, FilmAsset>();
  if (!sceneIds.length) return last;
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "upload").in("ref_key", sceneIds.map(planKey)).in("status", ["generated", "approved"]).order("created_at", { ascending: true });
  for (const a of (data ?? []) as FilmAsset[]) last.set(a.ref_key.slice(0, -2), a);
  return last;
}

/** «ارفع فيديو تخطيط جاهز»: a plan with no numbers, only the person's own recording (its file comes with confirmPlanVideo). */
export async function ownPlan(projectId: string, genId: string) {
  await dropPlan(projectId, genId);
  const { error } = await db().from("film_assets").insert({ project_id: projectId, kind: "upload", ref_key: planKey(genId), version_id: null, status: "generated", meta: { own: true, plan_for: genId } });
  if (error) throw error;
}

/** The recorded plan that goes with a generation's video (approved, with its file), else null. */
export async function planVideoOf(projectId: string, genId: string): Promise<{ path: string; seconds: number; legend: string } | null> {
  const p = await planOf(projectId, genId);
  if (!p || p.status !== "approved" || !p.storage_path) return null;
  const plan = p.meta?.plan as VideoPlan | undefined;
  return { path: p.storage_path, seconds: Math.max(1, Math.round(Number(p.meta?.seconds ?? plan?.duration ?? 10))), legend: plan ? planLegendNote(plan) : "" };
}

/** What a plan is written from: the director's generation, or an anime scene (no version of its own). */
export type PlanSource = Pick<DirectorVersion, "ref_key" | "body"> & { id: string | null; data: { duration_sec?: number; ratio?: string; prompt?: string } };

/**
 * The director writes (or corrects, with the person's note) a generation's plan. Charged like the director's other short
 * replies; the plan waits on the page for the person to watch and record.
 */
export async function makePlan(project: FilmProject, user: User, v: PlanSource, characters: { id: string; name: string }[], placeName: string, note = "") {
  const genId = v.ref_key;
  const before = await planOf(project.id, genId);
  const old = before?.meta?.plan as VideoPlan | undefined;
  const duration = Number(v.data.duration_sec ?? 10) || 10;
  const cast = characters.slice(0, PLAN_COLORS.length).map((c, i) => ({ mark: String.fromCharCode(65 + i), id: c.id, name: c.name, color: PLAN_COLORS[i] }));
  // an edit of an existing plan: only the plan and the correction go (no analysis, no prompt) to the lightest mind
  const edit = Boolean(old && note.trim());
  const ask = edit
    ? [`THE CURRENT PLAN (${duration} s):\n${JSON.stringify(old)}`, `CLIENT'S CORRECTION (apply exactly; keep everything else as it is):\n${note.trim().slice(0, 1500)}`].join("\n\n")
    : [
        `GENERATION ${genId}: ${duration} seconds, aspect ${v.data.ratio || "16:9"}. Place: ${placeName || "—"}.`,
        `CHARACTERS (use these marks, ids, names and colours exactly):\n${cast.map((c) => `- ${c.mark} = ${c.id} «${c.name}» ${c.color}`).join("\n") || "(none named)"}`,
        `THE DIRECTOR'S APPROVED ANALYSIS:\n${v.body.slice(0, 12000)}`,
        `THE FINAL VIDEO PROMPT:\n${String(v.data.prompt ?? "").slice(0, 6000)}`,
      ].join("\n\n");
  const { job } = await startJob({ projectId: project.id, user, service: "anthropic", operation: "director_plan", idempotencyKey: `plan:${genId}:${Date.now()}`, estimateUsd: edit ? EDIT_ESTIMATE_USD : ESTIMATE_USD, units: 0, unit: "tokens" });
  try {
    const call = () => callClaudeJson<VideoPlan>({ system: edit ? PLAN_EDIT_SYSTEM : PLAN_SYSTEM, turns: [{ role: "user", content: ask }], schema: PLAN_SCHEMA, maxTokens: 16000, effort: edit ? "low" : "medium" });
    const r = edit ? await withClaude(EDIT_MODEL, call) : await forTask("director.plan", call);
    const plan = cleanPlan(r.data, duration);
    if (!plan.actors.length && !plan.props.length) throw new UserError("ما طلعت خطة فيها شخصيات أو حركة. جرّب مرة ثانية أو اكتب وش تبي.", 409);
    await db().from("film_assets").update({ status: "rejected" }).eq("project_id", project.id).eq("kind", "upload").eq("ref_key", planKey(genId)).in("status", ["generated", "approved"]);
    const { error } = await db().from("film_assets").insert({ project_id: project.id, kind: "upload", ref_key: planKey(genId), version_id: v.id, status: "generated", meta: { plan, plan_for: genId, ...(note.trim() ? { note: note.trim().slice(0, 1500) } : {}) } });
    if (error) throw error;
    await succeedJob(job.id, { costUsd: claudeCost(r.usage), units: totalTokens(r.usage) });
    return plan;
  } catch (e) {
    await failJob(job.id, e);
    throw e;
  }
}

/**
 * «تعديل سريع» on the page (camera nearer / higher / wider, a shot's length…): the person's own change of the plan, saved
 * as it is — no Claude, nothing charged. The plan is checked the same way and has to be recorded and approved again.
 */
export async function savePlan(projectId: string, genId: string, plan: VideoPlan) {
  const cur = await planOf(projectId, genId);
  if (!cur) throw new UserError("اطلب تخطيط الفيديو أول.", 409);
  const old = cur.meta?.plan as VideoPlan | undefined;
  const clean = cleanPlan(plan, Number(plan?.duration) || old?.duration || 10);
  const { error } = await db().from("film_assets").update({ status: "generated", storage_path: null, meta: { ...(cur.meta ?? {}), plan: clean, seconds: undefined } }).eq("id", cur.id);
  if (error) throw error;
  return clean;
}

/** «📐 تخطيط الفيديو» off for a generation: its plan stops going with the video. */
export async function dropPlan(projectId: string, genId: string) {
  const { error } = await db().from("film_assets").update({ status: "rejected" }).eq("project_id", projectId).eq("kind", "upload").eq("ref_key", planKey(genId)).in("status", ["generated", "approved"]);
  if (error) throw error;
}

/** Where the page uploads the plan's recording (MP4). */
export async function planUploadUrl(project: FilmProject, genId: string) {
  if (!(await planOf(project.id, genId))) throw new UserError("اطلب تخطيط الفيديو أول.", 409);
  const path = `${projectDir(project)}/director/plan-${genId}-${Date.now()}.mp4`;
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return { path: data.path, token: data.token };
}

/** The recording is in: the plan is approved and goes with the generation's video from now on. */
export async function confirmPlanVideo(project: FilmProject, genId: string, path: string, seconds: number) {
  const plan = await planOf(project.id, genId);
  if (!plan) throw new UserError("اطلب تخطيط الفيديو أول.", 409);
  const dir = `${projectDir(project)}/director`;
  if (!path.startsWith(`${dir}/plan-${genId}-`) || path.includes("..")) throw new UserError("ملف غير صحيح.", 400);
  const name = path.slice(dir.length + 1);
  const { data: list } = await storage.from(FILM_BUCKET).list(dir, { search: name });
  const file = list?.find((f) => f.name === name);
  const size = Number(file?.metadata?.size ?? 0);
  if (!file || size <= 0 || size > MAX_PLAN_BYTES) throw new UserError("ما وصل تسجيل التخطيط.", 400);
  const sec = Math.max(1, Math.min(60, Math.round(Number(seconds) || Number((plan.meta?.plan as VideoPlan | undefined)?.duration ?? 10))));
  const { error } = await db().from("film_assets").update({ storage_path: path, file_name: name, mime: "video/mp4", bytes: size, status: "approved", meta: { ...(plan.meta ?? {}), seconds: sec } }).eq("id", plan.id);
  if (error) throw error;
}
