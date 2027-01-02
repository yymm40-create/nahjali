import { createAdminClient } from "@/lib/supabase/admin";
import type { GiftAsk } from "@config/anime-gift";
import { confirmGift, freeJobKey } from "./anime-gift";
import { maskPlatformFault } from "@/lib/platform-fault";
import { recordRobotUse, robotSub, settleRobotUse } from "@/lib/jawad/server/subscriptions";
import { currentClaude } from "./claude-model";
import { logFree, refundCoins, reserveCoins, reserveTeamCoins, settleCoins } from "@/lib/coins";
import { giveBackUnlimitedFast, takeUnlimited } from "@/lib/jawad/server/unlimited";
import { giveAttempt, teamPayment, teamSeriesOf } from "./team";
import { serviceKind } from "./credits";
import { hasAdminAccess } from "./admin-access";
import { claudeCost, type ClaudeUsage } from "./anthropic";
import { failureText, refundPromptOfFilmJob } from "@/lib/prompt-refund";

/** What a coin movement says in the user's history. */
const COIN_LABELS: Record<string, string> = {
  screenwriter: "رد السيناريست",
  sheets: "رد صانع الشيت",
  sheet_image: "صورة شيت",
  sheet_likeness: "وصف ملامح صورة واقعية",
  director: "رد المخرج",
  director_video: "فيديو",
  voice_line: "صوت جملة (ElevenLabs)",
  voice_diction: "النطق الدقيق لجمل الفيلم",
  sajjad: "سؤال لسجاد",
  ad_music: "موسيقى الإعلان (ElevenLabs)",
  ad_layer_image: "صورة عنصر في الإعلان",
};
import type { FilmJob, FilmService } from "./types";

const RIYADH_MS = 3 * 3600_000;

/** Midnight today in Riyadh (UTC+3), as a UTC date. */
export function riyadhDayStart(now = new Date()) {
  const r = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), r.getUTCDate()) - RIYADH_MS);
}

/** First day of this month in Riyadh, as a UTC date. */
export function riyadhMonthStart(now = new Date()) {
  const r = new Date(now.getTime() + RIYADH_MS);
  return new Date(Date.UTC(r.getUTCFullYear(), r.getUTCMonth(), 1) - RIYADH_MS);
}

interface UsageRow {
  state: "reserved" | "settled" | "released";
  estimated_cost_usd: number | string;
  actual_cost_usd: number | string | null;
}

/** What a ledger row counts for: real cost once settled, the estimate while reserved, nothing once released. */
export const rowCost = (r: UsageRow) =>
  r.state === "released" ? 0 : r.state === "settled" ? Number(r.actual_cost_usd ?? r.estimated_cost_usd) : Number(r.estimated_cost_usd);

export interface StartJobInput {
  projectId: string;
  user: { id: string; email?: string | null };
  service: FilmService;
  operation: string;
  /** Same key = same request: a repeat (double click, retry after a crash) never creates a second job or charge. */
  idempotencyKey: string;
  estimateUsd: number;
  units: number;
  unit: string;
  assetId?: string | null;
  /** «لامحدود»: the studio generator and settings this job is, so a running pass makes it free (`hold`: a slow one waits before it is sent) */
  unlimited?: { generatorId: string; settings: Record<string, unknown>; hold?: boolean };
  /** «هدية ستوديو الأنمي» or «تجربة الدورة»: this step is part of the person's free film (giftCovers said so): nothing is taken from the wallet */
  gift?: GiftAsk;
  /** «سعر الدورة»: the payer has the course's price (config/course-price.ts), so this video is at it instead of the usual one */
  course?: boolean;
  /** the cost «سعر الدورة» is built on when it is less than the estimate (Kling 4.5's sheet second is on us) */
  courseUsd?: number;
  /** a small step of ours around a robot's reply (a photo's features, a line's diction, what an edit means): free under a
   * plan like the reply, but never counted as one of its replies */
  side?: boolean;
  /** given what is about to leave the wallet; it throws when the page showed the person less */
  check?: (need: number) => void;
}
/** The key of a job at «سعر الدورة» starts with this: what was held for it is the price the person agreed to. */
export const COURSE_JOB = "course:";

/**
 * Who pays for a project's operations: its owner (a team member working on the owner's scene uses the owner's coins),
 * except an admin the owner allowed in, who pays for what he makes himself.
 */
export async function payerOf(projectId: string, actor: { id: string; email?: string | null }): Promise<{ id: string; email?: string | null }> {
  const db = createAdminClient();
  const { data } = await db.from("film_projects").select("user_id").eq("id", projectId).maybeSingle();
  const owner = data?.user_id as string | undefined;
  if (!owner || owner === actor.id) return actor;
  // an admin the owner allowed into his project pays for his own work there: the owner's coins are never spent by him
  if (await hasAdminAccess(projectId, actor)) return actor;
  const { data: u } = await db.auth.admin.getUserById(owner);
  return { id: owner, email: u.user?.email ?? null };
}

/**
 * Creates a job and reserves its estimated cost. If a job with this key already exists it is returned
 * as is (created: false) and nothing new is reserved.
 */
export async function startJob(input: StartJobInput): Promise<{ job: FilmJob; created: boolean; /** «لامحدود»: ms a slow free job waits before it is sent */ holdMs?: number }> {
  const db = createAdminClient();
  if (input.gift) input = { ...input, idempotencyKey: `${freeJobKey(input.gift)}${input.idempotencyKey}`, unlimited: undefined };
  else if (input.course) input = { ...input, idempotencyKey: `${COURSE_JOB}${input.idempotencyKey}` };
  const existing = await db.from("film_jobs").select("*").eq("idempotency_key", input.idempotencyKey).maybeSingle();
  if (existing.data) return { job: existing.data as FilmJob, created: false };

  // «المسلسل الذكي» in team mode: the member must have this step and an attempt left; the team's wallet pays
  const team = await teamPayment(input.projectId, input.user.id, input.operation);
  const { data, error } = await db
    .from("film_jobs")
    .insert({
      project_id: input.projectId,
      user_id: input.user.id,
      asset_id: input.assetId ?? null,
      service: input.service,
      operation: input.operation,
      idempotency_key: input.idempotencyKey,
      status: "running",
      attempts: 1,
      started_at: new Date().toISOString(),
    })
    .select()
    .single();
  if (error) {
    // Another request inserted the same key a moment ago
    if (team?.took) await giveAttempt(team.id, input.user.id);
    if (error.code === "23505") {
      const again = await db.from("film_jobs").select("*").eq("idempotency_key", input.idempotencyKey).single();
      return { job: again.data as FilmJob, created: false };
    }
    throw error;
  }

  const job = data as FilmJob;
  // a scene's usage counts for its owner (the series' owner), whoever presses
  const payer = await payerOf(input.projectId, input.user);
  const { error: e2 } = await db.from("film_usage").insert({
    user_id: payer.id,
    project_id: input.projectId,
    job_id: job.id,
    service: input.service,
    operation: input.operation,
    units: input.units,
    unit: input.unit,
    estimated_cost_usd: input.estimateUsd,
    state: "reserved",
  });
  if (e2) {
    await db.from("film_jobs").update({ status: "failed", error: "usage reservation failed", finished_at: new Date().toISOString() }).eq("id", job.id);
    if (team?.took) await giveAttempt(team.id, input.user.id);
    throw e2;
  }
  // «النقود الذكية»: hold the operation's coins (when coins are required); a short balance cancels the job
  let holdMs = 0;
  try {
    const label = COIN_LABELS[input.operation] ?? input.operation;
    // the profit follows what the job makes: Claude's own work (the screenwriter, the sheets maker, the director's
    // replies, سجاد) its real usage + 40٪, a GPT Image 2 picture 30٪, a video 40٪, the rest the general margin
    const claude = serviceKind(input.service);
    if (input.gift) {
      // the free film: checked again with this job written, then kept on the record of free work with its real cost
      await confirmGift(input.projectId, job.id, input.gift);
      await logFree(payer.id, job.id, `${input.gift.trial ? "تجربة الدورة" : "هدية ستوديو الأنمي"} · ${label}`, 0);
      return { job, created: true, holdMs: 0 };
    }
    // «لامحدود»: the payer's running pass, while its fast balance lasts, makes a video or picture free (nothing held; the cost is still logged)
    const pass = !team && input.unlimited ? await takeUnlimited(payer.id, input.unlimited.generatorId, input.unlimited.settings, `film:${input.idempotencyKey}`, input.unlimited.hold ? "hold" : "free", undefined, "film") : { free: false, holdMs: 0 };
    holdMs = pass.holdMs;
    // «الاشتراكات»: a robots plan makes the film's Claude work (the screenwriter, the sheets maker, the director, سجاد) free
    // while today's share lasts (its estimate is counted while it runs, its real cost once it is done — see succeedJob; a
    // failed job gives it back with «لامحدود»'s uses)
    const robot = !team && !pass.free && input.service === "anthropic" ? await robotSub(payer.id, currentClaude().key, undefined, "film").catch(() => null) : null;
    if (robot?.mode === "fast") await recordRobotUse(payer.id, robot, input.estimateUsd, `film:${input.idempotencyKey}`, input.side);
    if (pass.free || robot?.mode === "fast") {
      /* nothing to hold */
    } else if (team) await reserveTeamCoins(team.id, input.user, job.id, input.estimateUsd, label, claude);
    else await reserveCoins(payer, job.id, input.estimateUsd, label, claude, { course: input.course, courseUsd: input.courseUsd, check: input.check });
  } catch (e) {
    await failJob(job.id, e);
    throw e;
  }
  return { job, created: true, holdMs };
}

/**
 * One Claude reply's tokens, split the way the bill is (fresh input, cache written — 5-minute / 1-hour when the API says
 * — cache read, output): stored next to its `cost_usd` so the owner can see whether a step's conversation was read from
 * the cache or written again (only the cost and the total were kept, which can't tell a cache hit from a miss).
 */
export function replyTokens(u: ClaudeUsage) {
  const split = u.cache_creation && (u.cache_creation.ephemeral_5m_input_tokens != null || u.cache_creation.ephemeral_1h_input_tokens != null);
  return {
    input_tokens: u.input_tokens ?? 0,
    cache_creation_input_tokens: u.cache_creation_input_tokens ?? 0,
    ...(split ? { cache_creation: { ephemeral_5m_input_tokens: u.cache_creation!.ephemeral_5m_input_tokens ?? 0, ephemeral_1h_input_tokens: u.cache_creation!.ephemeral_1h_input_tokens ?? 0 } } : {}),
    cache_read_input_tokens: u.cache_read_input_tokens ?? 0,
    output_tokens: u.output_tokens ?? 0,
  };
}

/**
 * The same split as one compact log line (`film reply <what> <project> in= w5m= w1h= read= out= usd=`): for the replies
 * with no stored version to hold it (سجاد, a batch's total), and so the server log alone shows the cache at work.
 */
export function logReplyTokens(what: string, projectId: string, u: ClaudeUsage) {
  const t = replyTokens(u);
  const w1h = t.cache_creation?.ephemeral_1h_input_tokens ?? 0;
  const w5m = t.cache_creation?.ephemeral_5m_input_tokens ?? t.cache_creation_input_tokens - w1h;
  console.info(`film reply ${what} ${projectId} in=${t.input_tokens} w5m=${w5m} w1h=${w1h} read=${t.cache_read_input_tokens} out=${t.output_tokens} usd=${claudeCost(u).toFixed(4)}`);
}

/** Success: the job is done and its real cost replaces the estimate. Returns the exact halalas really charged. */
export async function succeedJob(jobId: string, actual: { costUsd: number; /** what the provider really took, when it is not what the person is charged on (MAGI-2.5 made by its second partner) */ paidUsd?: number; units?: number; providerTaskId?: string | null }): Promise<number> {
  const db = createAdminClient();
  const { data: kind } = await db.from("film_jobs").select("service,idempotency_key").eq("id", jobId).maybeSingle();
  const charged = await settleCoins(jobId, actual.costUsd, serviceKind(kind?.service), String(kind?.idempotency_key ?? "").startsWith(COURSE_JOB)).catch((e) => {
    console.error("coin settle failed", e);
    return 0;
  });
  // «الاشتراكات»: a robot's reply under a plan took its estimate from the day's share; now it takes what it really cost
  if (kind?.service === "anthropic" && kind.idempotency_key) {
    const { data: u } = await db.from("film_usage").select("user_id").eq("job_id", jobId).limit(1).maybeSingle();
    if (u?.user_id) await settleRobotUse(String(u.user_id), actual.costUsd, `film:${kind.idempotency_key}`);
  }
  const now = new Date().toISOString();
  await db
    .from("film_jobs")
    .update({ status: "succeeded", finished_at: now, error: null, ...(actual.providerTaskId ? { provider_task_id: actual.providerTaskId } : {}) })
    .eq("id", jobId);
  await db
    .from("film_usage")
    .update({ state: "settled", actual_cost_usd: actual.paidUsd ?? actual.costUsd, settled_at: now, ...(actual.units != null ? { units: actual.units } : {}) })
    .eq("job_id", jobId)
    .eq("state", "reserved");
  return charged;
}

/**
 * Failure: nothing is charged against any cap. If the provider still billed something (e.g. a reply
 * cut off half-way), that real amount is kept in actual_cost_usd for the owner's records only.
 */
export async function failJob(jobId: string, error: unknown, providerCostUsd?: number) {
  await refundCoins(jobId).catch((e) => console.error("coin refund failed", e));
  // «رجّع مبلغ كلود»: a video or picture that failed through the platform's own account gives back the reply that wrote it
  await refundPromptOfFilmJob(jobId, failureText(error)).catch((e) => console.error("film prompt refund", e));
  const db = createAdminClient();
  // a team member's failed attempt is given back
  const { data: j } = await db.from("film_jobs").select("project_id,user_id,status,idempotency_key").eq("id", jobId).maybeSingle();
  // «لامحدود»: a free use that failed gives its fast balance back (to whoever's pass it was: the usage row's payer)
  if (j?.idempotency_key) {
    const { data: u } = await db.from("film_usage").select("user_id").eq("job_id", jobId).limit(1).maybeSingle();
    if (u?.user_id) await giveBackUnlimitedFast(String(u.user_id), `film:${j.idempotency_key}`);
  }
  if (j && j.status !== "failed") {
    const { data: fp } = await db.from("film_projects").select("user_id,series_id").eq("id", j.project_id).maybeSingle();
    const series = fp ? await teamSeriesOf(fp).catch(() => null) : null;
    if (series && j.user_id !== series.ownerId) await giveAttempt(series.id, j.user_id as string).catch(() => {});
  }
  const now = new Date().toISOString();
  const message = String(
    error instanceof Error ? error.message : typeof error === "object" && error && "message" in error ? (error as { message: unknown }).message : error,
  ).slice(0, 1000);
  // the platform's own account at a provider is never told to the person: «خطأ ٧٨٧» (the server log keeps the reason)
  if (message !== maskPlatformFault(message)) console.error("film job failed (platform account)", jobId, message);
  await db.from("film_jobs").update({ status: "failed", finished_at: now, error: maskPlatformFault(message) }).eq("id", jobId);
  await db
    .from("film_usage")
    .update({ state: "released", settled_at: now, ...(providerCostUsd ? { actual_cost_usd: providerCostUsd } : {}) })
    .eq("job_id", jobId)
    .eq("state", "reserved");
}

/** A job still "running" after this long died with its server request (the routes live up to 800 s); it is failed and released. */
export const JOB_STALE_MS = 15 * 60_000;

/** Total real + reserved cost of one project (shown on the project page). */
export async function projectCost(projectId: string) {
  const { data } = await createAdminClient()
    .from("film_usage")
    .select("state,estimated_cost_usd,actual_cost_usd,service")
    .eq("project_id", projectId);
  const rows = (data ?? []) as (UsageRow & { service: string })[];
  const byService: Record<string, number> = {};
  for (const r of rows) byService[r.service] = (byService[r.service] ?? 0) + rowCost(r);
  return { total: rows.reduce((s, r) => s + rowCost(r), 0), byService };
}
