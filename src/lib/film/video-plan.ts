// «📐 تخطيط الفيديو» on the server (config/film-plan.ts has the plan's shape and rules): the director writes a generation's
// camera-and-blocking plan, the page draws and records it, and the recording goes with that generation's video.

import { after } from "next/server";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { callClaudeJson, claudeCost, claudeWhy, totalTokens } from "./anthropic";
import { forTask, keepClaude, withClaude } from "./claude-model";
import { failJob, JOB_STALE_MS, startJob, succeedJob } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { applyPlanEdit, aspectOf, cleanOrders, cleanPlan, numberedPlan, planChanges, openingAsk, ordersText, planDigest, planProblems, planSeen, PLAN_EDIT_SCHEMA, type PlanEdit, type PlanOrder, planKey, planLegendNote, PLAN_EDIT_SYSTEM, PLAN_NEW_LOOK, PLAN_SCHEMA, PLAN_SYSTEM, type VideoPlan } from "@config/film-plan";
import { buildTemplate, planCast, templateBlock, templateOf } from "@config/film-plan-templates";
import { cleanModels, MODEL_MAKER_SYSTEM, MODELS_SCHEMA, modelsAsk, type PlanModel } from "@config/film-models";
import type { ClaudePart } from "./anthropic";
import type { DirectorVersion } from "./director";

const db = () => createAdminClient();
const ESTIMATE_USD = 0.6;
/** What a new plan is held at before it is written (for a price said before it). */
export const NEW_PLAN_USD = ESTIMATE_USD;
/** The place's and objects' sheets shown to the planner and the model maker, at most. */
/** Models built in one request (several requests run side by side). */
const MODELS_AT_ONCE = 5;
/**
 * An edit in words stays cheap (the owner: «فلكسبل للتعديل المتكرر الرخيص جدا») because its reply is only what changes; the
 * lightest mind did not understand the orders (31 December 2026: «حيل غبي فالتعديل»).
 */
const EDIT_ESTIMATE_USD = 0.4;
const EDIT_MODEL = "claude-opus-5-5";
/** How many times he looks at what his edit really gave, against the orders, and completes it. */
const EDIT_REVIEWS = 2;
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
    if (!m.parts.length || !ids.has(m.from) || seen.has(key)) continue;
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

/** What the client asks of the plan: a line for all of it, lines under its shots, and the shot he is watching (from 1). */
export interface PlanAsk { note?: string; notes?: PlanOrder[]; shot?: number }

/**
 * The director writes (or corrects, with the person's orders) a generation's plan. Charged like the director's other short
 * replies; the plan waits on the page for the person to watch and record. The job is opened here (a short balance is said
 * at once); `run` does the work.
 */
async function preparePlan(project: FilmProject, user: User, v: PlanSource, characters: { id: string; name: string }[], placeName: string, asked: PlanAsk, allSheets: PlanSheet[]) {
  const genId = v.ref_key;
  const before = await planOf(project.id, genId);
  const old = before?.meta?.plan as VideoPlan | undefined;
  const duration = Number(v.data.duration_sec ?? 10) || 10;
  const cast = planCast(characters);
  // orders on an existing plan are an edit of it; with no plan yet they are told with the scene
  const orders = cleanOrders(asked.notes, asked.note, old?.shots.length ?? 0);
  const edit = Boolean(old && orders.length);
  const aspect = aspectOf(v.data.ratio);
  const opening = !edit && v.data.tempo === "opening";
  const sheets = allSheets.filter((s) => s.asset.storage_path);
  const urls: Record<string, string> = {};
  if (sheets.length) {
    const { data } = await storage.from(FILM_BUCKET).createSignedUrls(sheets.map((s) => s.asset.storage_path!), 3600);
    (data ?? []).forEach((d, i) => { if (d.signedUrl) urls[sheets[i].asset.id] = d.signedUrl; });
  }
  // the models he can use as they are: this plan's own (an edit), or the ones built from the same sheets in other plans
  const have = edit ? cleanModels(old!.models) : (await builtModels(project.id, sheets)).map((m, i) => ({ ...m, id: `M${i + 1}` }));
  const haveText = have.length ? [`EXISTING MODELS (already built; use them by id, new ids start at M${Math.max(...have.map((m) => Number(m.id.slice(1)))) + 1}):\n${have.map((m) => `- ${m.id} «${m.name}» ${m.width} × ${m.height} × ${m.depth} m (w × h × d)`).join("\n")}`] : [];
  const sheetText = sheets.length ? [`SHEETS (their pictures are attached in this order; "from" = the id):\n${sheets.map((s, i) => `- SHEET ${i + 1}: id ${s.asset.id} «${s.name}»`).join("\n")}`] : [];
  const earlier = edit && Array.isArray(before?.meta?.orders) ? (before!.meta!.orders as unknown[]).filter((x): x is string => typeof x === "string") : [];
  const watching = Math.round(Number(asked.shot));
  const editAsk = (plan: VideoPlan, wanted: PlanOrder[], more: string[] = []) => [
    `THE SCENE'S STORY:\n${v.body.slice(0, 5000)}`,
    `THE CURRENT PLAN (${duration} s):\n${JSON.stringify(numberedPlan(plan))}`,
    `WHAT EACH SHOT SHOWS NOW:\n${planDigest(plan, aspect).split("\n").filter((l) => l.startsWith("SHOT ")).map((l) => l.replace(/: t[\d.]+ cam\(.*$/, "")).join("\n")}`,
    `IN THE PICTURE OF EACH SHOT:\n${planSeen(plan, aspect)}`,
    ...haveText,
    ...sheetText.map((t) => t.replace("their pictures are attached in this order; ", "")),
    ...more,
    `NEW ORDERS (do every one of them):\n${ordersText(wanted)}`,
  ].join("\n\n");
  const ask = edit
    ? editAsk(old!, orders, [
        ...(earlier.length ? [`EARLIER ORDERS (done already; never undo them):\n${earlier.join("\n")}`] : []),
        ...(watching >= 1 && watching <= old!.shots.length ? [`He is watching SHOT ${watching} now.`] : []),
      ])
    : [
        `GENERATION ${genId}: ${duration} seconds, aspect ${v.data.ratio || "16:9"}. Place: ${placeName || "—"}.`,
        `CHARACTERS (use these marks, ids, names and colours exactly):\n${cast.map((c) => `- ${c.mark} = ${c.id} «${c.name}» ${c.color}`).join("\n") || "(none named)"}`,
        ...(opening ? [openingAsk(duration, v.data.video_model)] : []),
        ...sheetText,
        ...haveText,
        `THE DIRECTOR'S APPROVED ANALYSIS:\n${v.body.slice(0, 12000)}`,
        `THE FINAL VIDEO PROMPT:\n${String(v.data.prompt ?? "").slice(0, 6000)}`,
        ...(orders.length ? [`THE CLIENT'S ORDERS (before everything above):\n${ordersText(orders)}`] : []),
      ].join("\n\n");
  const { job } = await startJob({ projectId: project.id, user, service: "anthropic", operation: "director_plan", idempotencyKey: `plan:${genId}:${Date.now()}`, estimateUsd: edit ? EDIT_ESTIMATE_USD : ESTIMATE_USD, units: 0, unit: "tokens" });
  const run = async (): Promise<VideoPlan> => {
  let costUsd = 0, tokens = 0;
  const spent = (u: Parameters<typeof claudeCost>[0], model?: Parameters<typeof claudeCost>[1]) => { costUsd += claudeCost(u, model); tokens += totalTokens(u); };
  /** What changes, from the mind that edits (its cost counted at its own price). */
  const editing = (text: string, effort: "medium" | "high" = "high") => withClaude(EDIT_MODEL, async () => {
    const r = await callClaudeJson<PlanEdit>({ system: PLAN_EDIT_SYSTEM, turns: [{ role: "user", content: text }], schema: PLAN_EDIT_SCHEMA, formatInWords: true, maxTokens: 60000, effort });
    spent(r.usage);
    return r.data;
  });
  try {
    let raw: VideoPlan, said = "", changed: string[] = [];
    if (edit) {
      const was = cleanPlan(old!, duration);
      let now = was, cannot = "", added = have;
      const take = (change: PlanEdit) => {
        const fresh = cleanModels(change.models).filter((m) => !added.some((x) => x.id === m.id));
        added = [...added, ...fresh];
        now = cleanPlan({ ...applyPlanEdit(now, change), models: added }, duration);
        said = String(change.said ?? "").trim() || said;
        cannot = String(change.cannot ?? "").trim();
      };
      take(await editing(ask));
      // what he said is not proof: he is shown the plan his numbers really gave, and completes what is missing
      for (let round = 0; round < EDIT_REVIEWS; round++) {
        const really = planChanges(was, now), before = JSON.stringify(now);
        const review = await editing(editAsk(now, orders, [
          `REVIEW — the plan above is what your edit REALLY gave. Counted by the site, the only differences from the plan before it: ${really.join(" · ") || "NOTHING CHANGED"}.\nYou told the client: «${said}».\nThe orders' shot numbers are those of the plan BEFORE the edit, whose shots were:\n${was.shots.map((s, i) => `SHOT ${i + 1} ${s.from}-${s.to} s «${s.name}»`).join("\n")}\nGo order by order: is it really there in the numbers, clearly seen by the camera of its shot at those seconds? Send ONLY what is missing or wrong (every list empty when all is done), and "said" / "cannot" rewritten to be true of the final plan.`,
        ]), "medium").catch((e) => (console.error("plan review", e), null));
        if (!review) break;
        take(review);
        if (JSON.stringify(now) === before) break;
      }
      if (!planChanges(was, now).length) throw new UserError(cannot || "ما قدر المخرج ينفّذ هالتعديل، والتخطيط باقي مثل ما كان. ما انخصم منك شي. اكتبه بكلام ثاني وجرّب.", 409);
      if (cannot) said = `${said} ⚠️ ما انسوى: ${cannot}`.trim();
      raw = { ...now, models: added };
    } else {
      const content: ClaudePart[] = [...sheets.filter((s) => urls[s.asset.id]).map((s): ClaudePart => ({ type: "image", url: urls[s.asset.id] })), { type: "text", text: ask }];
      raw = await forTask("director.plan", async () => {
        const r = await callClaudeJson<VideoPlan>({ system: PLAN_SYSTEM, turns: [{ role: "user", content }], schema: PLAN_SCHEMA, formatInWords: true, maxTokens: 60000, effort: "medium" });
        spent(r.usage);
        return r.data;
      });
      // cuts nobody would see, or a shot that misses its person: mended once before the client sees it
      const first = cleanPlan({ ...raw, models: [...have, ...cleanModels(raw.models)] }, duration);
      const wrong = planProblems(first, aspect);
      if (wrong.length) {
        const mended = await editing(editAsk(first, wrong), "medium").catch((e) => (console.error("plan mend", e), null));
        if (mended) {
          const next = applyPlanEdit(first, { shots: mended.shots }, new Set(wrong.map((o) => o.shot)));
          if (planProblems(cleanPlan(next, duration), aspect).length < wrong.length) raw = { ...raw, shots: next.shots };
        }
      }
    }
    // the existing models keep their solids; what the plan adds is built now, from the sheets
    const listed = cleanModels(raw.models).filter((m) => !have.some((h) => h.id === m.id)).map((m) => ({ ...m, from: sheets.some((s) => s.asset.id === m.from) ? m.from : "", parts: [] as string[] }));
    const all = [...have, ...listed];
    const used = new Set([...(raw.features ?? []).filter((f) => f.kind === "model").map((f) => f.model), ...(raw.props ?? []).map((p) => p.model), ...(raw.actors ?? []).map((a) => a.carry)].map((x) => String(x ?? "").trim().toUpperCase()));
    const models = all.filter((m) => used.has(m.id));
    const made = await buildModels(models.filter((m) => !m.parts.length), sheets, urls, placeName);
    // a new plan is drawn in 3D (jointed figures at their real speed); a corrected one keeps the look and pace it has
    const kept = edit ? { look: old!.look, tempo: old!.tempo } : { look: PLAN_NEW_LOOK, tempo: opening ? ("opening" as const) : undefined };
    const plan = cleanPlan({ ...raw, ...kept, models: models.map((m) => (m.parts.length ? m : { ...m, parts: made.parts.get(m.id) ?? [] })) }, duration);
    if (edit) changed = planChanges(cleanPlan(old!, duration), plan);
    if (!edit && !plan.actors.length && !plan.props.length) throw new UserError("ما طلعت خطة فيها شخصيات أو حركة. جرّب مرة ثانية أو اكتب وش تبي.", 409);
    await putPlan(project.id, v, plan, { ...(orders.length ? { orders: [...earlier, ordersText(orders)] } : {}), ...(said ? { said } : {}), ...(changed.length ? { changed } : {}) });
    await succeedJob(job.id, { costUsd: costUsd + made.costUsd, units: tokens + made.tokens });
    return plan;
  } catch (e) {
    // said as it is, never a bare «صار خطأ غير متوقع» (the server log keeps the whole of it); the page reads it from the job
    if (!(e instanceof UserError)) console.error("video plan", genId, e);
    const why = e instanceof UserError ? e : new UserError(claudeWhy(e, "ما قدر المخرج يسوي التخطيط الحين؛ جرّب مرة ثانية. ما انخصم منك شي.", user.email), 502);
    await failJob(job.id, why);
    throw why;
  }
  };
  return run;
}

/** A plan written now, waited for (the director's own, before he writes a prompt on it). */
export async function makePlan(project: FilmProject, user: User, v: PlanSource, characters: { id: string; name: string }[], placeName: string, asked: PlanAsk = {}, allSheets: PlanSheet[] = []): Promise<VideoPlan> {
  return (await preparePlan(project, user, v, characters, placeName, asked, allSheets))();
}

/**
 * The same in the background (the owner, 31 December 2026: «اذا رحت لمشهد ثانية وهو يرسم يكنسل رسم التخطيط»): the person goes
 * to another scene, or closes the page, and the plan is there when he comes back. `done`: what follows it.
 */
export async function queuePlan(project: FilmProject, user: User, v: PlanSource, characters: { id: string; name: string }[], placeName: string, asked: PlanAsk = {}, allSheets: PlanSheet[] = [], done?: () => Promise<void>) {
  if ((await planJobs(project.id))[v.ref_key]?.status === "running") throw new UserError("تخطيط هذا المشهد ينرسم الحين؛ انتظره يخلص.", 409);
  const run = await preparePlan(project, user, v, characters, placeName, asked, allSheets);
  after(keepClaude(async () => {
    try {
      await run();
    } catch {
      return; // (kept on the job, for the page)
    }
    await done?.().catch((e) => console.error("after the plan", v.ref_key, e));
  }));
}

export interface PlanJob { id: string; status: "running" | "failed"; error?: string }
const PLAN_JOB = /^plan:(.+):\d+$/;
/** A failure is shown on the plan's card for this long. */
const FAILED_SHOWN_MS = 30 * 60_000;
/** The plans being written now, and the ones that just failed (generation → its latest job). */
export async function planJobs(projectId: string): Promise<Record<string, PlanJob>> {
  const { data } = await db().from("film_jobs").select("id,status,error,idempotency_key,started_at,created_at").eq("project_id", projectId).eq("operation", "director_plan").order("created_at", { ascending: false }).limit(60);
  const out: Record<string, PlanJob> = {}, seen = new Set<string>();
  for (const j of (data ?? []) as { id: string; status: string; error: string | null; idempotency_key: string; started_at: string | null; created_at: string }[]) {
    const gen = PLAN_JOB.exec(j.idempotency_key ?? "")?.[1];
    if (!gen || seen.has(gen)) continue;
    seen.add(gen);
    const age = Date.now() - new Date(j.started_at ?? j.created_at).getTime();
    if (j.status === "running" && age > JOB_STALE_MS) {
      const error = "التخطيط ما كمل؛ جرّب مرة ثانية. ما انخصم منك شي.";
      await failJob(j.id, error);
      out[gen] = { id: j.id, status: "failed", error };
    } else if (j.status === "running") out[gen] = { id: j.id, status: "running" };
    else if (j.status === "failed" && age < FAILED_SHOWN_MS) out[gen] = { id: j.id, status: "failed", error: j.error ?? "تعذّر التخطيط؛ جرّب مرة ثانية." };
  }
  return out;
}

/** A plan being written for a generation is waited for, never written (and paid) twice. */
export async function planSettled(projectId: string, genId: string) {
  for (let i = 0; i < 100 && (await planJobs(projectId))[genId]?.status === "running"; i++) await new Promise((ok) => setTimeout(ok, 3000));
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
