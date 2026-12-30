// «📐 تخطيط الفيديو» on the server (config/film-plan.ts has the plan's shape and rules): the director writes a generation's
// camera-and-blocking plan, the page draws and records it, and the recording goes with that generation's video.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { callClaudeJson, claudeCost, claudeWhy, totalTokens } from "./anthropic";
import { forTask, withClaude } from "./claude-model";
import { failJob, startJob, succeedJob } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { cleanPlan, openingAsk, planKey, planLegendNote, PLAN_EDIT_SYSTEM, PLAN_NEW_LOOK, PLAN_SCHEMA, PLAN_SYSTEM, type VideoPlan } from "@config/film-plan";
import { buildTemplate, planCast, templateBlock, templateOf } from "@config/film-plan-templates";
import { cleanModels, MODEL_MAKER_SYSTEM, MODELS_SCHEMA, modelsAsk, type PlanModel } from "@config/film-models";
import type { ClaudePart } from "./anthropic";
import type { DirectorVersion } from "./director";

const db = () => createAdminClient();
const ESTIMATE_USD = 0.6;
/** The place's and objects' sheets shown to the planner and the model maker, at most. */
const MAX_SHEETS = 6;
/** Models built in one request (several requests run side by side). */
const MODELS_AT_ONCE = 5;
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

/** The recorded plan that goes with a generation's video (approved, with its file), else null; `plan`: its numbers (none for the person's own recording). */
export async function planVideoOf(projectId: string, genId: string): Promise<{ path: string; seconds: number; legend: string; plan?: VideoPlan } | null> {
  const p = await planOf(projectId, genId);
  if (!p || p.status !== "approved" || !p.storage_path) return null;
  const plan = p.meta?.plan as VideoPlan | undefined;
  return { path: p.storage_path, seconds: Math.max(1, Math.round(Number(p.meta?.seconds ?? plan?.duration ?? 10))), legend: plan ? planLegendNote(plan) : "", ...(plan ? { plan } : {}) };
}

/** What a plan is written from: the director's generation, or an anime scene (no version of its own). */
export type PlanSource = Pick<DirectorVersion, "ref_key" | "body"> & { id: string | null; data: { duration_sec?: number; ratio?: string; prompt?: string; /** the generator it is for: how fast it may cut */ video_model?: string; /** «تقطيع أوبننق أنمي» */ tempo?: "opening" } };

/** An approved sheet of the place or of an object: the picture its 3D model is built from. */
export interface PlanSheet { asset: FilmAsset; name: string }

/** The models already built in this project's plans, newest first, one per sheet and name: used again, never paid twice. */
async function builtModels(projectId: string, sheets: PlanSheet[]): Promise<PlanModel[]> {
  const { data } = await db().from("film_assets").select("meta").eq("project_id", projectId).eq("kind", "upload").like("ref_key", "%:P").order("created_at", { ascending: false }).limit(30);
  const ids = new Set(sheets.map((s) => s.asset.id)), seen = new Set<string>(), out: PlanModel[] = [];
  for (const row of (data ?? []) as Pick<FilmAsset, "meta">[]) for (const m of cleanModels((row.meta?.plan as VideoPlan | undefined)?.models)) {
    const key = `${m.from}|${m.name}`;
    // a sheet whose picture was changed since is another asset: its old models are not used
    if (!m.parts.length || !ids.has(m.from) || seen.has(key) || out.length >= 16) continue;
    seen.add(key);
    out.push(m);
  }
  return out;
}

/** The model maker builds what has no solids yet, looking at the sheets; one it could not build stays a plain block. */
async function buildModels(need: PlanModel[], sheets: PlanSheet[], urls: Record<string, string>, place: string) {
  const groups: PlanModel[][] = [];
  for (let i = 0; i < need.length; i += MODELS_AT_ONCE) groups.push(need.slice(i, i + MODELS_AT_ONCE));
  const parts = new Map<string, string[]>();
  let costUsd = 0, tokens = 0;
  await Promise.all(groups.map(async (g) => {
    const seen = sheets.filter((s) => urls[s.asset.id] && g.some((m) => m.from === s.asset.id));
    const content: ClaudePart[] = [...seen.map((s): ClaudePart => ({ type: "image", url: urls[s.asset.id] })), { type: "text", text: modelsAsk(g, seen.map((s) => ({ id: s.asset.id, name: s.name })), place) }];
    try {
      const r = await forTask("director.plan", () => callClaudeJson<{ models: { id: string; parts: string[] }[] }>({ system: MODEL_MAKER_SYSTEM, turns: [{ role: "user", content }], schema: MODELS_SCHEMA, maxTokens: 20000, effort: "medium", cacheTail: false }));
      costUsd += claudeCost(r.usage);
      tokens += totalTokens(r.usage);
      for (const m of r.data.models ?? []) if (g.some((x) => x.id === m.id)) parts.set(m.id, m.parts);
    } catch (e) {
      console.error("plan models", e);
    }
  }));
  return { parts, costUsd, tokens };
}

/** A new plan becomes the generation's live one, waiting to be watched and approved; the one before it stops. */
async function putPlan(projectId: string, v: Pick<PlanSource, "ref_key" | "id">, plan: VideoPlan, extra: Record<string, unknown> = {}) {
  await dropPlan(projectId, v.ref_key);
  const { error } = await db().from("film_assets").insert({ project_id: projectId, kind: "upload", ref_key: planKey(v.ref_key), version_id: v.id, status: "generated", meta: { plan, plan_for: v.ref_key, ...extra } });
  if (error) throw error;
}

/** What the person picked in «📚 لقطات جاهزة»: the template, who it is about and the kind of place. Never a plan. */
export interface TemplateChoice { template: string; hero?: string; place?: string }

/**
 * «📚 ابدأ من لقطة جاهزة»: a ready template (config/film-plan-templates.ts) built here for this generation and saved like the
 * director's plan — no Claude, nothing charged.
 */
export async function templatePlan(projectId: string, v: PlanSource, characters: { id: string; name: string }[], placeName: string, prop: string, choice: TemplateChoice): Promise<VideoPlan> {
  const t = templateOf(choice.template);
  if (!t) throw new UserError("القالب ما انلقى.", 404);
  const why = templateBlock(t, characters);
  if (why) throw new UserError(`${why}.`, 409);
  const plan = buildTemplate(t, { cast: planCast(characters), duration: Number(v.data.duration_sec ?? 10) || 10, ratio: v.data.ratio || "16:9", placeName, prop, hero: String(choice.hero ?? ""), place: String(choice.place ?? "") });
  await putPlan(projectId, v, plan, { template: t.id });
  return plan;
}

/**
 * The director writes (or corrects, with the person's note) a generation's plan. Charged like the director's other short
 * replies; the plan waits on the page for the person to watch and record.
 */
export async function makePlan(project: FilmProject, user: User, v: PlanSource, characters: { id: string; name: string }[], placeName: string, note = "", allSheets: PlanSheet[] = []) {
  const genId = v.ref_key;
  const before = await planOf(project.id, genId);
  const old = before?.meta?.plan as VideoPlan | undefined;
  const duration = Number(v.data.duration_sec ?? 10) || 10;
  const cast = planCast(characters);
  // an edit of an existing plan: only the plan and the correction go (no analysis, no prompt) to the lightest mind
  const edit = Boolean(old && note.trim());
  const opening = !edit && v.data.tempo === "opening";
  const sheets = allSheets.filter((s) => s.asset.storage_path).slice(0, MAX_SHEETS);
  const urls: Record<string, string> = {};
  if (sheets.length) {
    const { data } = await storage.from(FILM_BUCKET).createSignedUrls(sheets.map((s) => s.asset.storage_path!), 3600);
    (data ?? []).forEach((d, i) => { if (d.signedUrl) urls[sheets[i].asset.id] = d.signedUrl; });
  }
  // the models he can use as they are: this plan's own (an edit), or the ones built from the same sheets in other plans
  const have = edit ? cleanModels(old!.models) : (await builtModels(project.id, sheets)).map((m, i) => ({ ...m, id: `M${i + 1}` }));
  const haveText = have.length ? [`EXISTING MODELS (already built; use them by id, new ids start at M${Math.max(...have.map((m) => Number(m.id.slice(1)))) + 1}):\n${have.map((m) => `- ${m.id} «${m.name}» ${m.width} × ${m.height} × ${m.depth} m (w × h × d)`).join("\n")}`] : [];
  const sheetText = sheets.length ? [`SHEETS (their pictures are attached in this order; "from" = the id):\n${sheets.map((s, i) => `- SHEET ${i + 1}: id ${s.asset.id} «${s.name}»`).join("\n")}`] : [];
  const ask = edit
    ? [`THE CURRENT PLAN (${duration} s):\n${JSON.stringify({ ...old, look: undefined, tempo: undefined, models: [] })}`, ...haveText, ...sheetText.map((t) => t.replace("their pictures are attached in this order; ", "")), `CLIENT'S CORRECTION (apply exactly; keep everything else as it is):\n${note.trim().slice(0, 1500)}`].join("\n\n")
    : [
        `GENERATION ${genId}: ${duration} seconds, aspect ${v.data.ratio || "16:9"}. Place: ${placeName || "—"}.`,
        `CHARACTERS (use these marks, ids, names and colours exactly):\n${cast.map((c) => `- ${c.mark} = ${c.id} «${c.name}» ${c.color}`).join("\n") || "(none named)"}`,
        ...(opening ? [openingAsk(duration, v.data.video_model)] : []),
        ...sheetText,
        ...haveText,
        `THE DIRECTOR'S APPROVED ANALYSIS:\n${v.body.slice(0, 12000)}`,
        `THE FINAL VIDEO PROMPT:\n${String(v.data.prompt ?? "").slice(0, 6000)}`,
      ].join("\n\n");
  const { job } = await startJob({ projectId: project.id, user, service: "anthropic", operation: "director_plan", idempotencyKey: `plan:${genId}:${Date.now()}`, estimateUsd: edit ? EDIT_ESTIMATE_USD : ESTIMATE_USD, units: 0, unit: "tokens" });
  try {
    const call = () => callClaudeJson<VideoPlan>({ system: edit ? PLAN_EDIT_SYSTEM : PLAN_SYSTEM, turns: [{ role: "user", content: edit ? ask : [...sheets.filter((s) => urls[s.asset.id]).map((s): ClaudePart => ({ type: "image", url: urls[s.asset.id] })), { type: "text", text: ask }] }], schema: PLAN_SCHEMA, formatInWords: true, maxTokens: 24000, effort: edit ? "low" : "medium" });
    const r = edit ? await withClaude(EDIT_MODEL, call) : await forTask("director.plan", call);
    // the existing models keep their solids; what the plan adds is built now, from the sheets
    const listed = cleanModels(r.data.models).filter((m) => !have.some((h) => h.id === m.id)).map((m) => ({ ...m, from: sheets.some((s) => s.asset.id === m.from) ? m.from : "", parts: [] as string[] }));
    const all = [...have, ...listed];
    const used = new Set([...(r.data.features ?? []).filter((f) => f.kind === "model").map((f) => f.model), ...(r.data.props ?? []).map((p) => p.model), ...(r.data.actors ?? []).map((a) => a.carry)].map((x) => String(x ?? "").trim().toUpperCase()));
    const models = all.filter((m) => used.has(m.id));
    const made = await buildModels(models.filter((m) => !m.parts.length), sheets, urls, placeName);
    // a new plan is drawn in 3D (jointed figures at their real speed); a corrected one keeps the look and pace it has
    const kept = edit ? { look: old!.look, tempo: old!.tempo } : { look: PLAN_NEW_LOOK, tempo: opening ? ("opening" as const) : undefined };
    const plan = cleanPlan({ ...r.data, ...kept, models: models.map((m) => (m.parts.length ? m : { ...m, parts: made.parts.get(m.id) ?? [] })) }, duration);
    if (!plan.actors.length && !plan.props.length) throw new UserError("ما طلعت خطة فيها شخصيات أو حركة. جرّب مرة ثانية أو اكتب وش تبي.", 409);
    await putPlan(project.id, v, plan, note.trim() ? { note: note.trim().slice(0, 1500) } : {});
    await succeedJob(job.id, { costUsd: claudeCost(r.usage) + made.costUsd, units: totalTokens(r.usage) + made.tokens });
    return plan;
  } catch (e) {
    await failJob(job.id, e);
    if (e instanceof UserError) throw e;
    // said as it is, never a bare «صار خطأ غير متوقع» (the server log keeps the whole of it)
    console.error("video plan", genId, e);
    throw new UserError(claudeWhy(e, "ما قدر المخرج يسوي التخطيط الحين؛ جرّب مرة ثانية. ما انخصم منك شي.", user.email), 502);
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
  const { error } = await db().from("film_assets").update({ status: "generated", storage_path: null, meta: { ...(cur.meta ?? {}), plan: clean, seconds: undefined, auto: undefined } }).eq("id", cur.id);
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
