// «الجواد الذكي!» | JAWAD AI — generation jobs. Server only.
//
//   click ─► createJob: re-check everything on the server (registry, stored files, current prices), compare the price
//            the user saw, then ONE database call creates the job and takes its coins (or refuses: no job, no charge).
//            The click's idempotency key makes any repeat return the same job.
//   after ─► runJob: claims the job, sends it to the provider (never retried blindly), saves results to our storage.
//   poll / callback / daily sweep ─► advanceJob: reads the provider's real state, saves finished videos, gives up on
//            stale work, and finds tasks whose creation answer was lost (instead of sending a second one).
//   end ─► jawad_finish_job: exactly once; success keeps the charge, failure or cancellation refunds it.

import { FAULT_787, isPlatformFault, reportFailure, reportFinalFailure } from "@/lib/platform-fault";
import { generatorPaused, noteGeneratorFault, noteGeneratorOk } from "./breaker";
import { PAUSED_MESSAGE } from "@config/jawad/breaker";
import { noteJob, refundPromptOfStudioJob } from "@/lib/prompt-refund";
import { findStyle } from "@config/film-styles";
import { costOfLines } from "@config/coins";
import { jawadSpeak } from "./providers/jawad-voice";
import { jawadReference, onceReferenceText } from "./voices";
import { can, perksOf, permForGenerator } from "@/lib/access";
import { requireSeedanceRoom, SEEDANCE_20_GENERATOR } from "@/lib/access-perks";
import { PERMS } from "@config/access";
import { coinBalance, holdTeamCoins, refundTeamCoins } from "@/lib/coins";
import { giveAttempt } from "@/lib/film/team";
import { after } from "next/server";
import { createHmac, timingSafeEqual } from "crypto";
import { shortBalance, UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { dictionOf, ELEVEN_PRICE, generatorById, GPT_IMAGE_26_ID, gifFrameMs, gifFrames, gptImage26Format, gptImage26Model, HAPPY_WAN_EDIT_ID, HAPPY_WAN_ID, SEEDANCE_FAL_ID, KLING4_EDIT_ID, KLING4_FLASH_EDIT_ID, KLING4_FLASH_ID, KLING4_ID, OMNI12_EDIT_ID, OMNI12_ID, SEEDREAM_SIZES, JAWAD_VOICE_PRICE, MUSIC_REF_MS, MUSIC_REF_USE } from "@config/jawad/generators";
import { MAX_ACTIVE_JOBS } from "@config/jawad/brand";
import type { GeneratorDef, RefRole, RefStyle, Settings } from "@config/jawad/types";
import { evaluate, priceVersion } from "../engine";
import { cleanRefName, defaultRefName } from "../mentions";
import { modelPromptFor } from "../model-prompt";
import { probe, sniff } from "../media";
import { loadRuntime, JAWAD_BUCKET } from "./runtime";
import { refsFor, type UploadRow } from "./uploads";
import { lookFor, lookRefs } from "./taste";
import { ProviderError, providerUserId } from "./providers/common";
import { openaiImage, openaiSpeech, TTS_MIME, type ImageQuality } from "./providers/openai";
import { arkCancelTask, arkCreateTask, arkGetTask, arkImage, arkListTasks, type ArkContent, type ArkTask } from "./providers/modelark";
import { realFaceCancel, realFaceSubmit, realFaceTask } from "./providers/realface";
import { sandCancel, sandPartner, sandSubmit, sandTask } from "./providers/sand";
import { magiAsk, magiEditAsk } from "./magi";
import { MAGI_EDIT_ID, MAGI_PARTNER_USD, magiEditSec, magiSec } from "@config/jawad/magi-2-5";
import { omni12EditRequest, omni12Request, omniRequest } from "./gemini-omni";
import { wanRequest } from "./wan";
import { happyWanEditRequest, happyWanRequest } from "./happy-wan";
import { pixverseV7Request } from "./pixverse-v7";
import { PV7_ID } from "@config/jawad/pixverse-v7";
import { museVideo2EditRequest, museVideo2Request } from "./muse-video-2";
import { kling45FinalRequest, kling45Request } from "./kling45";
import { K45_FINAL_ID, K45_ID, k45DraftOpen, k45Sec } from "@config/jawad/kling45";
import { MV2_EDIT_ID, MV2_ID } from "@config/jawad/muse-video-2";
import { seedanceFalRequest } from "./seedance-fal";
import { kling4EditRequest, kling4Request } from "./kling4";
import { falImages, falSubmitFull, falTask } from "./providers/fal";
import { runImageTool } from "./image-tools";
import { isImageTool } from "@config/jawad/image-tools";
import { isNb3Tool, NB3_ID } from "@config/jawad/nano-banana-3";
import { nb3MainExtra, runNb3Tool } from "./nano-banana-3";
import { isVoiceTool, LIPSYNC_ID, VOICE_CHANGE_ID } from "@config/jawad/voice-tools";
import { asyncVoiceTool, runVoiceChange, submitVoiceTool, voiceToolState, type VoiceToolInputs } from "./voice-tools";
import sharp from "sharp";
import { prepareEdit, type EditInputs } from "./smart-edit";
import { elevenMusic, elevenMusicWithReference, elevenSoundEffect, elevenSpeech } from "./providers/elevenlabs";
import { resolveVoice } from "./voices";
import { prepareSpeech } from "./diction";
import { withFixedPriceClaude } from "@/lib/film/claude-model";
import { findClaudeModel } from "@config/claude-models";
import { makeSmartSplit, removeFrames, storeFrames, videoHasSound, type VideoInputs } from "./smart-split";
import { keepMadeItem } from "./library";
import { libraryAccess, libraryNames } from "./library-access";
import type { LibraryKind } from "@config/jawad/library";
import { needsFrames, SMART_SPLIT_ID, SMART_SPLIT_MODE, stemsOf, type Stem } from "@config/jawad/smart-split";

import { storage } from "@/lib/storage";
import type { CartoonPlan } from "./cartoon";
import { offer10Covers } from "./offer10";
import { heldNow, passFit, unlimitedTicket, type UnlimitedTicket } from "./unlimited";
const db = () => createAdminClient();

export type JobStatus = "queued" | "submitting" | "running" | "saving" | "succeeded" | "failed" | "cancelled";
const OPEN: JobStatus[] = ["queued", "submitting", "running", "saving"];

export interface JobRow {
  id: string;
  user_id: string;
  idempotency_key: string;
  section_id: string;
  generator_id: string;
  provider: string;
  model_id: string;
  mode: string;
  output_kind: "image" | "video" | "audio";
  prompt: string;
  /**
   * modelPrompt: the prompt as the model receives it (each «@name» written the model's way, or Arabic words written
   * phonetically by «النطق الدقيق»), when it differs. diction: the words whose pronunciation was set.
   */
  inputs: { settings: Settings; instructions?: string; refStyle?: RefStyle; origin?: string; saveAttempts?: number; modelPrompt?: string; signupFreeImage?: boolean; /** «عرض الـ٢٥ ريال» made it free */ offer10?: boolean; /** «لامحدود»: the pass that made it free, fast or held until `holdUntil` */ unlimited?: UnlimitedTicket["inputs"]; /** fal: the endpoint a video was sent to (text- or image-to-video) */ falModel?: string; /** fal: the links its queue answered with (followed instead of ones built from the model id) */ falUrls?: { status: string | null; response: string | null }; edit?: EditInputs; video?: VideoInputs; sfx?: VideoInputs; library?: { kind: LibraryKind; name: string; note: string }; diction?: { mode: string; words: { word: string; vocalized: string }[] }; /** the Claude model the person chose (config/claude-models.ts): «النطق الدقيق» runs on it, never dearer than its fixed price */ claude?: string; film?: { projectId: string; assetId?: string; genId?: string; title?: string }; /** «🎨 ذوقي» */ taste?: { id: string; name: string }; /** «طبّق هويتي» (and whether the logo went in) */ brand?: { logo: boolean }; /** «أدوات الصوت»: what a dub or a lip sync keeps until it is saved */ voiceTool?: VoiceToolInputs; /** Kling 4.5 «اعتمد بـ1080p»: the draft job finished */ draftOf?: string; /** MAGI-2.5: what the partner that took it really takes for it, in dollars */ paidUsd?: number };
  refs: { uploadId: string; kind: string; role: RefRole; name?: string }[];
  price_coins: number;
  price_breakdown: { label: string; centi: number }[];
  pricing_version: string;
  charged: boolean;
  charge_state: "none" | "held" | "settled" | "refunded";
  status: JobStatus;
  submit_state: "pending" | "sending" | "accepted" | "unknown" | "rejected";
  progress: number | null;
  provider_task_id: string | null;
  provider_status: string | null;
  submitted_at: string | null;
  error_message: string | null;
  error_detail: string | null;
  cost_usd_estimate: number | null;
  cost_usd_actual: number | null;
  provider_units: Record<string, unknown> | null;
  lease_until: string | null;
  finished_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface OutputRow {
  id: string;
  job_id: string;
  user_id: string;
  kind: "image" | "video" | "audio";
  idx: number;
  storage_path: string;
  mime: string;
  bytes: number | null;
  width: number | null;
  height: number | null;
  duration_ms: number | null;
  created_at: string;
}

/** How long a worker may hold a job before another request may take over (longer than the provider timeout + saving). */
const LEASE_MS = 7 * 60_000;
/** The request that started a video keeps watching it this long; polling and the callback do the rest. */
const WATCH_MS = 200_000;
/** A video task never runs longer than this on our side (ModelArk expires it at 2 h). */
const VIDEO_STALE_MS = 2 * 3600_000 + 15 * 60_000;
/** How long we look for a task whose creation answer was lost before refunding. */
const UNKNOWN_GIVE_UP_MS = 15 * 60_000;
const MAX_SAVE_ATTEMPTS = 4;

const now = () => new Date().toISOString();
const later = (ms: number) => new Date(Date.now() + ms).toISOString();
const coinLabel = (d: GeneratorDef | undefined) => `JAWAD AI · ${d?.name ?? "توليد"}`;

async function event(jobId: string, type: string, detail: Record<string, unknown> = {}) {
  await db().from("jawad_job_events").insert({ job_id: jobId, type, detail });
}

/** Ends a job exactly once (refunds held coins unless it succeeded). Returns false if it had already ended. */
/**
 * What really went wrong, in plain Arabic, from the provider's or Claude's own answer (the generic message stays when
 * nothing is recognised). The provider's code goes along in brackets so it can be looked up.
 */
export function explainFailure(detail: string | undefined, fallback: string | undefined) {
  const d = detail ?? "";
  // the platform's own account at the provider (balance, overdue, a key): the person is told only «خطأ ٧٨٧»
  if (isPlatformFault(d) || isPlatformFault(fallback)) return FAULT_787;
  const code = /\b([A-Z][A-Za-z]+(?:\.[A-Z][A-Za-z]+)?)\b/.exec(d.replace(/^smart edit prompt: /, ""))?.[1];
  const tag = (m: string) => (code && /Sensitive|Policy|Limit|Quota/.test(code) ? `${m} (${code})` : m);
  // «Seedance وجه واقعي»: the platform's balance at its video partner (never named to the person) is not enough for this one
  if (/^realface\b/.test(d) && /credit|balance|insufficient|not enough|payment|\b402\b/i.test(d)) return "رصيد مزوّد «Seedance وجه واقعي» عند المنصة ما يكفي لهذا الفيديو. جرّب دقة أقل أو مدة أقصر، أو انتظر لين يشحن صاحب المنصة الرصيد. أُعيدت لك نقودك.";
  if (/credit balance is too low/i.test(d)) return "رصيد مزوّد الذكاء الاصطناعي عند المنصة خلص، فما قدر يكتب البرومبت المعدّل. أُعيدت لك نقودك. صاحب المنصة لازم يشحن الرصيد.";
  if (/OutputVideoSensitiveContentDetected/.test(d) && /copyright/i.test(d)) return tag("رفض المزوّد الفيديو الناتج لأنه يشبه محتوى محمي بحقوق نشر (لاعب أو شخص مشهور، شعار، لبس فريق، شخصية معروفة). غيّر الملاحظة أو المراجع لتبعد عن هذا الشبه وجرّب. ما انخصم منك شي.");
  if (/OutputAudioSensitiveContentDetected/.test(d) && /copyright/i.test(d)) return tag("رفض المزوّد الصوت الناتج لأنه يشبه موسيقى أو صوتًا محميًا بحقوق نشر. اطلب صوتًا عاديًا بدون موسيقى معروفة، أو أطفئ الصوت وجرّب. ما انخصم منك شي.");
  if (/Output(Video|Audio)SensitiveContentDetected/.test(d)) return tag("رفض المزوّد النتيجة لأنها خالفت سياسة المحتوى عنده. غيّر الملاحظة وجرّب. ما انخصم منك شي.");
  if (/InputImageSensitiveContentDetected/.test(d)) return tag("رفض المزوّد صورة المرجع أو لقطة القص (فيها شخص حقيقي أو محتوى حساس عنده). جرّب «كامل» أو جزءًا ثانيًا. ما انخصم منك شي.");
  if (/InputTextSensitiveContentDetected/.test(d)) return tag("رفض المزوّد نص الطلب لأنه خالف سياسة المحتوى عنده. غيّر كلمات الملاحظة وجرّب. ما انخصم منك شي.");
  // the provider reads even stylised or cartoon footage as «private information» now and then: «كامل» sends no video reference at all
  if (/InputVideoSensitiveContentDetected/.test(d)) return "رفض المزوّد مقطع الاستمرارية (قدّره محتوى فيه معلومات خاصة، وهذا يحصل أحيانًا حتى مع الكرتون والمجسّمات). جرّب «أعد المقطع كاملًا»: ما يرسل أي مرجع فيديو. ما انخصم منك شي. (InputVideoSensitiveContentDetected)";
  if (/InputVideo/.test(d)) return `رفض المزوّد مقطع الفيديو المرجعي (الاستمرارية): ${d.slice(0, 200)}. جرّب «أعد المقطع كاملًا» أو مقاطع استمرارية أطول. ما انخصم منك شي.`;
  if (/InputAudio/.test(d)) return `رفض المزوّد الصوت المرجعي: ${d.slice(0, 200)}. أطفئ الصوت أو جرّب بدون مقاطع الصوت. ما انخصم منك شي.`;
  if (/SensitiveContent|PolicyViolation/.test(d)) return tag("رفض المزوّد الطلب لأنه خالف سياسة المحتوى عنده. غيّر الملاحظة وجرّب. ما انخصم منك شي.");
  // the platform's own account at the provider (billing), not the person's: never «busy»
  if (/AccountOverdue|OverdueBalance|BalanceNotEnough|InsufficientBalance|ArrearsError/i.test(d)) return "توقف مزوّد الفيديو عن قبول الطلبات بسبب حساب المنصة عنده (مستحقات أو رصيد)، وليس بسبب طلبك. أبلغ صاحب المنصة. أُعيدت لك نقودك. (AccountOverdueError)";
  if (/rate.?limit|RateLimit|429|overloaded|Quota/i.test(d)) return tag("المزوّد مشغول الحين أو وصل حده. جرّب بعد دقائق. ما انخصم منك شي.");
  if (/InvalidParameter|Unsupported|Invalid|MissingParameter/.test(d)) return `المزوّد رفض الطلب لأن أحد المراجع أو الإعدادات غير مقبول عنده: ${d.slice(0, 220)}. ما انخصم منك شي.`;
  if (/InternalServiceError|ServiceUnavailable|InternalError|ServerError/.test(d)) return `خطأ داخلي عند المزوّد (${d.slice(0, 120)}). جرّب مرة ثانية بعد دقائق. ما انخصم منك شي.`;
  // nothing recognised: the provider's own words go along, so the reason is never hidden
  const raw = d.replace(/^smart edit prompt: /, "").replace(/\s+/g, " ").trim();
  return fallback && raw && !/^(failed|expired|cancelled)$/.test(raw) ? `${fallback} السبب عند المزوّد: ${raw.slice(0, 220)}` : fallback;
}

export async function finishJob(job: Pick<JobRow, "id" | "generator_id">, status: "succeeded" | "failed" | "cancelled", o: { message?: string; detail?: string; costUsd?: number | null; units?: Record<string, unknown> } = {}) {
  // failed because of the platform's own account at the provider (or a content refusal / busy provider): see lib/platform-fault
  if (status === "failed") reportFinalFailure(o.detail, o.message);
  // «المولّد واقف مؤقتًا»: two refusals of the platform's account pause this generator; one that goes through opens it
  if (status === "failed" && (isPlatformFault(o.detail) || isPlatformFault(o.message))) await noteGeneratorFault(job.generator_id);
  else if (status === "succeeded") await noteGeneratorOk(job.generator_id);
  const { data, error } = await db().rpc("jawad_finish_job", {
    p_job: job.id,
    p_status: status,
    p_error_message: status === "failed" ? (explainFailure(o.detail, o.message) ?? null) : (o.message ?? null),
    p_error_detail: o.detail?.slice(0, 2000) ?? null,
    p_cost_usd: o.costUsd ?? null,
    p_units: o.units ?? null,
    p_label: coinLabel(generatorById(job.generator_id)),
  });
  if (error) throw error;
  // «رجّع مبلغ كلود»: failed through the platform's own account — the Claude reply that wrote its prompt goes back too
  if (data && status === "failed") await refundPromptOfStudioJob(job.id, `${o.detail ?? ""} ${o.message ?? ""}`).catch((e) => console.error("prompt refund", e));
  // a team series' generation that didn't succeed: the team's coins and the member's attempt go back
  if (data && status !== "succeeded") {
    const held = await refundTeamCoins(job.id).catch(() => null);
    if (held?.userId) await giveAttempt(held.seriesId, held.userId).catch(() => {});
  }
  if (data && status === "succeeded" && job.generator_id === "openai-gpt-image-2") {
    await import("./cartoon").then(module => module.continueCartoon(job.id)).catch(error => console.error("cartoon continuation", error));
  }
  return Boolean(data);
}

// ───────────────────────────── create ─────────────────────────────

export interface GenerateBody {
  idempotencyKey?: unknown;
  sectionId?: unknown;
  generatorId?: unknown;
  refStyle?: unknown;
  /** «الستايل»: one of the library's styles */
  styleId?: unknown;
  settings?: unknown;
  prompt?: unknown;
  instructions?: unknown;
  refs?: unknown;
  expectedCoins?: unknown;
  /** Server-verified new-account welcome image, claimed atomically by jawad_create_job. */
  signupFreeImage?: unknown;
  /** «الفصل الذكي»: small JPEG frames of the video, `{ t, data: "data:image/jpeg;base64,…" }`. */
  frames?: unknown;
  /** the Claude model the person chose (config/claude-models.ts): kept on the job for the Claude work it does later («النطق الدقيق») */
  model?: unknown;
  /** «ذوقي»: one of the person's tastes (its words, and its pictures as style references where the generator takes them) */
  tasteId?: unknown;
  /** «طبّق هويتي»: true, or `{ logo: true }` to put the logo in too (pictures that take references) */
  brand?: unknown;
}

export type CreateResult =
  | { kind: "created" | "existing"; job: JobRow; balance: number | null }
  | { kind: "issues"; issues: { field: string; message: string }[] }
  | { kind: "price_changed"; coins: number; lines: { label: string; centi: number }[]; prices: Record<string, number | null> };

const ROLES: RefRole[] = ["first_frame", "last_frame", "reference"];

/**
 * `server.library`: set only by the server (never from the request), for a character or place of «المكتبة» made from a
 * description; its picture is kept in the library when the job succeeds.
 */
export async function createJob(user: { id: string; email?: string | null }, owner: boolean, b: GenerateBody, origin: string, server: { library?: { kind: LibraryKind; name: string; note: string }; team?: string | null; via?: "editor" | "content"; signupFreeImageEligible?: boolean; cartoon?: CartoonPlan; free?: boolean; /** «لامحدود»: put a request on the person's pass quality (everywhere but the studio, where the person picks and is warned) */ fitPass?: boolean; /** Kling 4.5 «اعتمد بـ1080p»: the 480p draft job it finishes */ draftOf?: string } = {}): Promise<CreateResult> {
  const key = String(b.idempotencyKey ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(key)) throw new UserError("طلب غير صحيح.", 400);
  const def = generatorById(String(b.generatorId ?? ""));
  if (!def) throw new UserError("المولد غير معروف.", 400);
  // the dashboard's list: this branch (images, video, voices, music) for this person; «حيدرا ماكس» makes with its own right,
  // and «محمد باقر» makes through جواد's desk (src/lib/content/jawad.ts) with the door he already passed
  // (the owner's switch in /admin/content already decided who gets in there: requireContentUser, before any request reaches the desk;
  // «قنبر» draws a game's pictures through the same desk, behind requireGamesUser)
  const perm = server.via === "editor" ? "editor_ai" : permForGenerator(def);
  if (server.via !== "content" && !(await can(user.email, perm))) throw new UserError(`${PERMS.find((x) => x.key === perm)!.label.replace(/^\S+\s/, "")} مقفلة لحسابك حاليًا.`, 403);

  // The same click again: the job it already made (no new check, no new charge)
  const existing = await db().from("jawad_jobs").select("*").eq("user_id", user.id).eq("idempotency_key", key).maybeSingle();
  if (existing.data) return { kind: "existing", job: existing.data as JobRow, balance: null };
  // «المولّد واقف مؤقتًا» (config/jawad/breaker.ts): the platform's account refused this generator twice just now, so the person
  // is told at once to pick another one, before anything is held or sent. The owner is let through: his try is what opens it again.
  // Said to the turn's watch as the platform's fault too, so a robot's reply around it costs the person nothing.
  if (!owner && (await generatorPaused(def.id))) {
    reportFailure(`${FAULT_787} paused: ${def.provider.id} ${def.id}`);
    throw new UserError(PAUSED_MESSAGE, 503);
  }
  // a code that allows only some Seedance 2.0 generations (the owner's «الأكواد»): the ceiling is checked before anything is made
  if (def.id === SEEDANCE_20_GENERATOR && !owner) await requireSeedanceRoom(user);
  // Kling 4.5 «اعتمد بـ1080p»: only the person's own 480p draft, within its 14 days; the length is the draft's own
  let draftOf: string | null = null;
  if (def.id === K45_FINAL_ID) {
    const src = server.draftOf ? ((await db().from("jawad_jobs").select("*").eq("id", server.draftOf).eq("user_id", user.id).maybeSingle()).data as JobRow | null) : null;
    if (!src || !k45DraftOpen(src)) throw new UserError("ما نقدر نعتمد هذي المسودة: يمكن انتهت مدتها (١٤ يوم) أو ما هي مسودة 480p.", 400);
    b = { ...b, settings: { duration: k45Sec(src.inputs.settings) }, refs: [], refStyle: "none", prompt: String(src.prompt ?? "").slice(0, 200) };
    draftOf = src.id;
  }

  const rt = await loadRuntime();
  if (!rt.migrated) throw new UserError("منصة JAWAD AI قيد التجهيز (قاعدة البيانات).", 503);
  const rg = rt.generators.find((g) => g.id === def.id)!;
  // GPT Image 2.6 is the person's own pick in «صانع المحتوى» and the designer (the owner, 28 November 2026): open there
  // whenever its key is set, even while it is still hidden from the studio's list
  const deskPick = server.via === "content" && def.id === GPT_IMAGE_26_ID && rg.keyConfigured;
  if (!(rg.live || deskPick || (owner && rg.keyConfigured))) throw new UserError("هذا المولد غير متاح حاليًا.", 403);
  const section = rt.sections.find((s) => s.id === b.sectionId && s.output === def.output && (s.enabled || owner));
  if (!section || rg.sectionId !== section.id) throw new UserError("هذا المولد لا يتبع هذا القسم.", 400);

  const rawRefs = Array.isArray(b.refs) ? b.refs.slice(0, 60) : [];
  const refStyle: RefStyle = b.refStyle === "frames" || b.refStyle === "references" ? b.refStyle : "none";
  // «ذوقي» / «هويتي»: what this generation asked for (never a team's, a cartoon's or the welcome picture's)
  const look = def.output !== "audio" && !server.cartoon && b.signupFreeImage !== true ? await lookFor(user.id, b) : null;
  // (a taste's pictures and the logo are added below, only where they may go — never as the person's ordinary references)
  const wanted = rawRefs
    .map((r) => {
      const x = (r ?? {}) as { uploadId?: unknown; role?: unknown; name?: unknown };
      const role = refStyle === "frames" && ROLES.includes(x.role as RefRole) ? (x.role as RefRole) : "reference";
      return { uploadId: String(x.uploadId ?? ""), role, name: cleanRefName(x.name) };
    })
    .filter((w) => !look?.ids.has(w.uploadId));
  // Frames go first frame, then last frame: the order the model numbers them in
  if (refStyle === "frames") wanted.sort((a, b) => ROLES.indexOf(a.role) - ROLES.indexOf(b.role));
  const found = await refsFor(user.id, wanted);
  // A character or place of «المكتبة» is used while the add-on runs (the owner always)
  const kept = await libraryNames(found.rows.map((r) => r.id));
  if (kept.length && !(await libraryAccess(user.id, owner)).active) {
    return { kind: "issues", issues: [{ field: "refs", message: `«@${kept[0]}» من مكتبتك، و«المكتبة» مقفلة الآن. فعّل اشتراكها أو احذف هذا المرجع.` }] };
  }
  // Every reference has a name: the one chosen, else the next default of its type (image1, video1…)
  const given = wanted.flatMap((w) => (w.name ? [w.name] : []));
  const meta = found.meta.map((m, i) => {
    const name = wanted[i].name ?? defaultRefName(m.kind, given);
    if (!wanted[i].name) given.push(name);
    return { ...m, name };
  });
  let settings = (b.settings && typeof b.settings === "object" ? b.settings : {}) as Settings;
  // «لامحدود» everywhere: what the person subscribed to is free wherever they make it — a request at another quality goes on the pass's
  if ((server.fitPass ?? true) && !owner) {
    const fit = await passFit(user.id, def.id, settings, undefined, server.via).catch(() => null);
    if (fit) settings = { ...settings, ...fit };
  }
  // the logo, then the taste's pictures, as STYLE references: only on picture generators that take them, as far as there is room
  const extra = look ? await lookRefs(user.id, def, refStyle, settings, meta, look) : null;
  const extraMeta = extra ? [...(extra.logo ? [extra.logo] : []), ...extra.taste] : [];
  for (const m of extraMeta) meta.push({ ...m, name: m.name ?? "" });
  const prompt = typeof b.prompt === "string" ? b.prompt : "";
  // A performance description is only for generators that take one (a page left from another generator may send it)
  const instructions = def.extraText && typeof b.instructions === "string" ? b.instructions : "";
  if (prompt.length > 40_000 || instructions.length > 5_000) throw new UserError("النص طويل جدًا.", 400);

  // What the model reads: each «@name» written the way it numbers references (the user's prompt is kept as written),
  // then «الستايل» (one of the library's styles chosen under the prompt) as the look, «ذوقي» (its words like a style, its
  // pictures named as style references only) and «هويتي» (colours, fonts, voice, logo) — the length limit is on all of it
  const style = def.output !== "audio" && typeof b.styleId === "string" ? findStyle(b.styleId) : undefined;
  const sent = modelPromptFor(def, prompt, meta, {
    style: style ? { text: style.text, videoText: style.videoText } : null,
    taste: look?.taste ? { text: look.taste.description, refIds: extra?.taste.map((m) => m.id) ?? [] } : null,
    brand: look?.brand ? { kit: look.brand, logoId: extra?.logo?.id ?? null } : null,
  });
  const modelPrompt = sent.text;

  const table = rt.prices[def.id];
  const e = evaluate(def, { settings, prompt, instructions, refStyle, refs: meta, strict: true, sent }, table);
  if (server.cartoon && def.id === "openai-gpt-image-2") {
    if (e.settings.quality !== "medium" || e.settings.resolution !== "std" || e.settings.count !== 1 || found.rows.length < 1 || found.rows.length > 3 || found.rows.some(ref => ref.kind !== "image")) throw new UserError("إعدادات تحويل الشخصية غير صالحة.", 400);
    e.price = { ok: true, coins: 200, usdCeiling: e.price.ok ? e.price.usdCeiling : null, lines: [{ label: "صورة كرتونية · ريالان", centi: 20000 }] };
  }
  if (e.issues.length) return { kind: "issues", issues: e.issues };
  const signupFreeImage = b.signupFreeImage === true;
  if (signupFreeImage) {
    if (!server.signupFreeImageEligible || owner || server.team || def.output !== "image") throw new UserError("الصورة المجانية مخصصة للحسابات الجديدة، وقد استُخدمت أو انتهى توفرها.", 409);
    if (!prompt.trim() || found.rows.length || Number(e.settings.count ?? 1) !== 1) {
      return { kind: "issues", issues: [{ field: "prompt", message: "الصورة المجانية تحتاج وصفًا ومخرج صورة واحدة، بدون مراجع." }] };
    }
  }
  // A voice must really exist: one of ElevenLabs' ready voices, or one in the person's own library
  if (def.options.some((o) => o.kind === "choice" && o.picker === "voice")) {
    const v = await resolveVoice(user.id, String(e.settings.voice));
    if (!v.ok) return { kind: "issues", issues: [{ field: "voice", message: v.reason }] };
    if (def.id === VOICE_CHANGE_ID && v.provider !== "elevenlabs") return { kind: "issues", issues: [{ field: "voice", message: "«غيّر الصوت» يشتغل بأصوات ElevenLabs؛ اختر صوتًا منها أو من أصواتك فيها." }] };
  }
  // «الفصل الذكي»: the dialogue comes from the video's own sound, so the video must have one
  const splitVideo = e.mode.id === SMART_SPLIT_MODE ? found.rows.find((r) => r.kind === "video") : undefined;
  if (splitVideo && e.settings.dialogue === true && !(await videoHasSound(splitVideo.storage_path))) {
    return { kind: "issues", issues: [{ field: "dialogue", message: "هذا الفيديو بلا صوت، فلا يوجد حوار لفصله. ألغِ «الحوار» أو اختر فيديو فيه صوت." }] };
  }
  // «دبلجة» / «غيّر الصوت» of a video: the words are in its sound, so the video must have one (checked before any charge)
  const toolVideo = isVoiceTool(def.id) && def.id !== LIPSYNC_ID ? found.rows.find((r) => r.kind === "video") : undefined;
  if (toolVideo && !(await videoHasSound(toolVideo.storage_path))) return { kind: "issues", issues: [{ field: "refs", message: "هذا الفيديو بلا صوت، فما فيه كلام نشتغل عليه. اختر فيديو فيه صوت." }] };
  if (!e.price.ok) return { kind: "issues", issues: [{ field: "price", message: e.price.reason }] };
  // The user confirms the exact amount: any difference (a price changed since the page loaded) is asked again
  // «أول تجربة مجانية»: set only by the server after it checked the offer and that this is the account's first attempt
  const freeFirst = server.free === true && !signupFreeImage;
  // «عرض الـ٢٥ ريال»: a paid offer still running for this generator (config/jawad/offer10.ts) makes the job free
  const offer10 = !freeFirst && !signupFreeImage && !owner && !server.team && !server.cartoon && e.price.coins > 0 && (await offer10Covers(user.id, def.id, e.settings).catch(() => false));
  // «لامحدود»: a running pass for this generator (and its quality) makes the job free: fast, or held before it is sent
  // (from every place that makes a job here: the studio, Claude/ChatGPT's MCP, the content maker, «حيدرة كت», the cartoon, the library…)
  const unlim = !freeFirst && !signupFreeImage && !offer10 && !owner && e.price.coins > 0 ? await unlimitedTicket(user.id, def.id, e.settings, undefined, server.via).catch(() => null) : null;
  const freeLine = signupFreeImage ? { label: "صورة ترحيبية مجانية", centi: 0 } : freeFirst ? { label: "أول تجربة مجانية", centi: 0 } : offer10 ? { label: "مجاني من عرض الـ٢٥ ريال", centi: 0 } : unlim ? { label: `${unlim.pass.sub ? "اشتراك" : "لامحدود"} · ${unlim.inputs.fast ? "توليد سريع" : "توليد بطيء"}`, centi: 0 } : null;
  // a code's «بسعر التكلفة»: the tool's own cost (the price table's lines, in hundredths of a halala), no profit
  const atCost = !owner && !server.team && !freeLine && e.price.coins > 0 && (await perksOf(user.email)).atCost;
  const payCoins = atCost ? costOfLines(e.price.lines) : e.price.coins;
  const payLines = atCost ? [{ label: "بسعر التكلفة (بدون ربح)", centi: payCoins * 100 }] : e.price.lines;
  const chargeCoins = freeLine ? 0 : payCoins;
  // «لامحدود»: a job its pass makes free goes without asking again, whatever price the caller quoted (the studio, the editor, the cartoon…)
  if (Number(b.expectedCoins) !== chargeCoins && !(unlim && chargeCoins === 0)) return { kind: "price_changed", coins: chargeCoins, lines: freeLine ? [freeLine] : payLines, prices: table };

  // «الفصل الذكي»: the frames the studio took of the video are kept with the job (Claude watches them for the music
  // and the effects; the dialogue needs only the video)
  let video: VideoInputs | undefined;
  if (e.mode.id === SMART_SPLIT_MODE) {
    const durationMs = meta.find((m) => m.kind === "video")?.durationMs ?? 0;
    if (needsFrames(e.settings)) {
      if (!process.env.ANTHROPIC_API_KEY) throw new UserError("الفصل الذكي غير متاح حاليًا.", 503);
      video = await storeFrames(user.id, key, b.frames, durationMs);
    } else video = { durationMs, frames: [] };
  }

  // made inside a team series' edit («المسلسل الذكي»): its «نقود الفريق الذكي» pays, not the person's own coins
  const teamPays = !freeLine && !owner && !!server.team && payCoins > 0;
  const charge = !freeLine && !owner && !server.team && payCoins > 0;
  const { data, error } = await db().rpc("jawad_create_job", {
    p_job: {
      user_id: user.id,
      idempotency_key: key,
      section_id: section.id,
      generator_id: def.id,
      provider: def.provider.id,
      model_id: def.model.id,
      mode: e.mode.id,
      output_kind: def.output,
      prompt,
      inputs: { settings: e.settings, instructions, refStyle, origin, ...(server.cartoon ? { cartoon: server.cartoon } : {}), ...(modelPrompt !== prompt ? { modelPrompt } : {}), ...(style ? { styleId: style.id } : {}), ...(look?.taste ? { taste: { id: look.taste.id, name: look.taste.name } } : {}), ...(look?.brand ? { brand: { logo: Boolean(extra?.logo) } } : {}), ...(video ? { video } : {}), ...(server.library ? { library: server.library } : {}), ...(signupFreeImage ? { signupFreeImage: true } : {}), ...(offer10 ? { offer10: true } : {}), ...(unlim ? { unlimited: unlim.inputs } : {}), ...(def.output === "audio" && findClaudeModel(b.model) ? { claude: String(b.model) } : {}), ...(draftOf ? { draftOf } : {}) },
      refs: meta.map((m) => ({ uploadId: m.id, kind: m.kind, role: m.role, name: m.name })),
      price_coins: chargeCoins,
      price_breakdown: freeLine ? [freeLine] : payLines,
      pricing_version: priceVersion(table),
      cost_usd_estimate: e.price.usdCeiling ?? "",
    },
    p_charge: charge,
    p_max_active: MAX_ACTIVE_JOBS,
    p_label: coinLabel(def),
  });
  if (error) {
    // No job: the frames kept for it go too
    if (video) await removeFrames(video);
    const msg = String(error.message ?? "");
    if (msg.includes("JAWAD_INSUFFICIENT")) {
      const balance = (await coinBalance(user.id)) ?? 0;
      throw shortBalance(payCoins - Math.min(balance, 0), balance, def.output === "image" ? "هالصورة" : def.output === "video" ? "هالفيديو" : def.output === "audio" ? "هالصوت" : "هالتوليد");
    }
    if (msg.includes("JAWAD_BUSY")) throw new UserError(`عندك ${MAX_ACTIVE_JOBS} توليدات قيد العمل. انتظر حتى ينتهي أحدها.`, 429);
    if (msg.includes("JAWAD_FREE_IMAGE_USED")) throw new UserError("استعملت الصورة المجانية لحسابك من قبل.", 409);
    throw error;
  }
  const row = (data as { job_id: string; created: boolean; balance: number | null }[])[0];
  const { data: job } = await db().from("jawad_jobs").select("*").eq("id", row.job_id).single();
  if (row.created && teamPays) {
    try {
      await holdTeamCoins(server.team!, user, payCoins, row.job_id, coinLabel(def));
    } catch (err) {
      await finishJob(job as JobRow, "cancelled", { message: "رصيد نقود الفريق الذكي ما يكفي." }).catch(() => {});
      throw err;
    }
  }
  if (row.created) noteJob(row.job_id);
  // a held «لامحدود» job waits: advanceJob (the studio's polling) or the minute cron sends it once its time comes
  if (row.created && !unlim?.holdMs) after(() => runJob(row.job_id));
  return { kind: row.created ? "created" : "existing", job: job as JobRow, balance: row.balance };
}

// ───────────────────────────── run ─────────────────────────────

/** Takes a queued job (only one worker ever does) and sends it. */
export async function runJob(jobId: string) {
  // «لامحدود»: a slow job is not sent before its wait is over
  const { data: pre } = await db().from("jawad_jobs").select("inputs").eq("id", jobId).maybeSingle();
  if (heldNow(pre?.inputs as JobRow["inputs"] | undefined)) return;
  const { data } = await db()
    .from("jawad_jobs")
    .update({ status: "submitting", submit_state: "sending", submitted_at: now(), lease_until: later(LEASE_MS) })
    .eq("id", jobId)
    .eq("status", "queued")
    .eq("submit_state", "pending")
    .select("*");
  let job = (data?.[0] ?? null) as JobRow | null;
  if (!job) return;
  const def = generatorById(job.generator_id);
  try {
    if (!def) throw new ProviderError("rejected", "المولد لم يعد متاحًا.", `unknown generator ${job.generator_id}`);
    // «التعديل الذكي»: جواد writes the final prompt first (from the person's own words and the whole shot)
    if (job.inputs.edit && !job.inputs.edit.done) job = await prepareEdit(job);
    const { rows } = await refsFor(job.user_id, job.refs.map((r) => ({ uploadId: r.uploadId, role: r.role }))).catch(() => {
      throw new ProviderError("rejected", "أحد المراجع حُذف قبل الإرسال. لم يُخصم منك شيء.", "reference missing at submit");
    });
    // ModelArk's videos are tasks followed later; its pictures (Seedream) answer at once like the others
    if (def.provider.id === "byteplus-modelark" && def.output === "video") await submitVideo(job, def, rows);
    else if (asyncVoiceTool(def.id)) await submitVoiceToolJob(job, rows);
    else if (FAL_REQUESTS[def.id]) await submitFalMapped(job, def, rows, FAL_REQUESTS[def.id]);
    else if (def.provider.id === "fal" && def.output === "video") await submitFalVideo(job, def, rows);
    else if (def.provider.id === "realface") await submitRealFace(job, def, rows);
    else if (def.provider.id === "sand") await submitSand(job, def, rows);
    else await runSync(job, def, rows);
  } catch (e) {
    await failFromError(job!, def, e);
  }
}

async function failFromError(job: JobRow, def: GeneratorDef | undefined, e: unknown) {
  const p = e instanceof ProviderError ? e : new ProviderError("unknown", "صار خطأ غير متوقع أثناء التوليد.", String(e instanceof Error ? e.stack ?? e.message : e));
  console.error("jawad job failed", job.id, p.detail);
  // An async provider may have the task: look for it instead of refunding (and never send it twice)
  if (p.outcome === "unknown" && def?.api.tracking === "async" && !job.provider_task_id) {
    await db().from("jawad_jobs").update({ submit_state: "unknown", lease_until: null, error_detail: p.detail.slice(0, 2000) }).eq("id", job.id);
    await event(job.id, "submit_unknown", { detail: p.detail.slice(0, 300) });
    return;
  }
  if (p.outcome === "unknown") await db().from("jawad_jobs").update({ submit_state: "unknown" }).eq("id", job.id);
  else if (job.submit_state !== "accepted") await db().from("jawad_jobs").update({ submit_state: "rejected" }).eq("id", job.id);
  await finishJob(job, "failed", { message: p.userMessage, detail: p.detail });
}

async function download(path: string) {
  const { data, error } = await storage.from(JAWAD_BUCKET).download(path);
  if (error || !data) throw new ProviderError("rejected", "تعذّر قراءة أحد المراجع.", `download ${path}: ${error?.message}`);
  return Buffer.from(await data.arrayBuffer());
}

/** Saves one result (`name`: what it is, when a job makes several kinds, e.g. «الفصل الذكي»'s tracks). */
/** A picture generator of fal or ModelArk: the references go as short-lived links, each image is kept with its real size. */
async function runSimpleImage(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const s = job.inputs.settings;
  const prompt = job.inputs.modelPrompt ?? job.prompt;
  const count = Math.max(1, Math.min(4, Number(s.count) || 1));
  const links = await Promise.all(
    refs.map(async (r) => {
      const { data, error } = await storage.from(JAWAD_BUCKET).createSignedUrl(r.storage_path, 3600);
      if (error || !data) throw new ProviderError("rejected", "تعذّر تجهيز الصور المرجعية.", `sign ref: ${error?.message ?? "no url"}`);
      return data.signedUrl;
    }),
  );
  let images: { bytes: Buffer; mime: string }[];
  if (def.provider.id === "fal") {
    const editModel = def.api.endpoint.split(" · POST ")[1];
    images = await falImages({ model: def.model.id, editModel, prompt, aspect: String(s.aspect), resolution: def.options.some((o) => o.key === "resolution") ? String(s.resolution) : undefined, count, refs: links, ...(def.id === NB3_ID ? { extra: nb3MainExtra(s) } : {}) });
  } else {
    const size = SEEDREAM_SIZES[String(s.aspect)] ?? SEEDREAM_SIZES["1:1"];
    // one picture per call: the calls side by side
    images = await Promise.all(Array.from({ length: count }, () => arkImage({ model: def.model.id, prompt, size, refs: links })));
  }
  await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
  for (const [i, im] of images.entries()) {
    const meta = await sharp(im.bytes).metadata().catch(() => null);
    const ext = meta?.format === "jpeg" ? "jpg" : meta?.format === "webp" ? "webp" : "png";
    const mime = ext === "jpg" ? "image/jpeg" : ext === "webp" ? "image/webp" : "image/png";
    await saveOutput(job, i, im.bytes, mime, ext, { width: meta?.width ?? null, height: meta?.height ?? null });
  }
  if (job.inputs.library) await keepMadeItem(job).catch((e) => event(job.id, "library_keep_failed", { error: String(e instanceof Error ? e.message : e).slice(0, 300) }));
  await finishJob(job, "succeeded", { costUsd: def.costUsd({ settings: s, prompt, refs: [] } as never, def.modes[0]) ?? undefined, units: { images: images.length } });
}

/** Nano Banana 3's tools: each result file kept as its own output (the layers in order, the SVG beside its preview). */
async function runNb3ToolJob(job: JobRow, refs: UploadRow[]) {
  const r = await runNb3Tool({ id: job.id, userId: job.user_id, generatorId: job.generator_id, settings: job.inputs.settings, prompt: job.inputs.modelPrompt ?? job.prompt, instructions: job.inputs.instructions }, refs);
  await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
  for (const [i, f] of r.files.entries()) await saveOutput(job, i, f.bytes, f.mime, f.ext, { width: f.width, height: f.height });
  await finishJob(job, "succeeded", { costUsd: r.costUsd, units: r.units });
}

/** «أدوات الصورة» (امسح بالفرشاة · وسّع الصورة · ارفع الدقة): the edited picture kept as a NEW result; the original stays. */
async function runImageToolJob(job: JobRow, refs: UploadRow[]) {
  const r = await runImageTool({ id: job.id, userId: job.user_id, generatorId: job.generator_id, settings: job.inputs.settings, prompt: job.prompt }, refs, download);
  await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
  for (const [i, im] of r.images.entries()) await saveOutput(job, i, im.bytes, im.mime, im.ext, { width: im.width, height: im.height });
  await finishJob(job, "succeeded", { costUsd: r.costUsd, units: r.units });
}

async function saveOutput(job: JobRow, idx: number, file: Buffer, mime: string, ext: string, dims: { width?: number | null; height?: number | null; durationMs?: number | null }, name?: string) {
  const path = `${job.user_id}/outputs/${job.id}/${name ?? idx}.${ext}`;
  const up = await storage.from(JAWAD_BUCKET).upload(path, file, { contentType: mime, upsert: true });
  if (up.error) throw new Error(`storage upload: ${up.error.message}`);
  const { error } = await db()
    .from("jawad_outputs")
    .upsert(
      // (a sound tool may give a video too: «دبلجة», «غيّر الصوت» and «حرّك الشفايف»)
      { job_id: job.id, user_id: job.user_id, kind: /^(image|video|audio)\//.test(mime) ? (mime.split("/")[0] as OutputRow["kind"]) : job.output_kind, idx, storage_path: path, mime, bytes: file.length, width: dims.width ?? null, height: dims.height ?? null, duration_ms: dims.durationMs ?? null },
      { onConflict: "job_id,idx" },
    );
  if (error) throw new Error(`output row: ${error.message}`);
}

/** OpenAI image / speech: one request returns the result; it is saved before the job is called done. */
async function runSync(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const s = job.inputs.settings;
  await db().from("jawad_jobs").update({ status: "running", submit_state: "accepted", provider_status: "generating" }).eq("id", job.id);
  await event(job.id, "submitted");

  // «أدوات الصورة»: one picture edited (a part painted over, expanded, or upscaled)
  if (isImageTool(def.id)) return runImageToolJob(job, refs);
  // Nano Banana 3's tools (upscale · layers · SVG · cutouts · depth maps · picture from a video)
  if (isNb3Tool(def.id)) return runNb3ToolJob(job, refs);
  // «غيّر الصوت»: the same words in another voice (and, for a video, the video with it)
  if (def.id === VOICE_CHANGE_ID) {
    const r = await runVoiceChange(job, refs, download);
    await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
    for (const [i, f] of r.files.entries()) await saveOutput(job, i, f.bytes, f.mime, f.ext, f);
    return void (await finishJob(job, "succeeded", { costUsd: r.costUsd, units: r.units }));
  }
  // the pictures sold per image (Google's Nano Banana family on fal, Seedream on ModelArk)
  if (def.output === "image" && def.provider.id !== "openai") return runSimpleImage(job, def, refs);

  if (def.output === "image") {
    // GPT Image 2.6 may return an animated GIF or an SVG drawing instead of a PNG
    const format = def.id === GPT_IMAGE_26_ID ? gptImage26Format(s.format) : "png";
    const res = await openaiImage({
      // GPT Image 2.6: Flare or Sunburst, as chosen; its planning depth goes with it
      model: def.id === GPT_IMAGE_26_ID ? gptImage26Model(s.variant) : def.model.id,
      prompt: job.inputs.modelPrompt ?? job.prompt,
      aspect: String(s.aspect),
      resolution: s.resolution === "hi" ? "hi" : "std",
      quality: (["low", "medium", "high", ...(def.id === GPT_IMAGE_26_ID ? ["xhigh", "max"] : [])].includes(String(s.quality)) ? s.quality : "medium") as ImageQuality,
      ...(def.id === GPT_IMAGE_26_ID && ["low", "medium", "high"].includes(String(s.complexity)) ? { complexity: s.complexity as "low" | "medium" | "high" } : {}),
      count: Number(s.count) || 1,
      references: await Promise.all(refs.map(async (r) => ({ bytes: await download(r.storage_path), mime: r.mime ?? "image/png" }))),
      user: providerUserId(job.user_id),
      format,
      ...(format === "gif" ? { frames: gifFrames(s.frames), frameMs: gifFrameMs(s.frameMs) } : {}),
    });
    await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
    const [mime, ext] = format === "gif" ? ["image/gif", "gif"] : format === "svg" ? ["image/svg+xml", "svg"] : ["image/png", "png"];
    for (const [i, file] of res.images.entries()) await saveOutput(job, i, file, mime, ext, { width: res.size[0], height: res.size[1] });
    // «المكتبة»: a character or place made from a description is kept under its name (the picture stays in the works
    // either way, and can be added to the library by hand if this fails)
    if (job.inputs.library) await keepMadeItem(job).catch((e) => event(job.id, "library_keep_failed", { error: String(e instanceof Error ? e.message : e).slice(0, 300) }));
    await finishJob(job, "succeeded", { costUsd: res.costUsd, units: res.usage ? { ...res.usage, ...(res.authorUsage ? { svgAuthor: res.authorUsage } : {}) } : undefined });
    return;
  }

  if (def.provider.id === "elevenlabs") return runEleven(job, def, refs);
  if (def.provider.id === "jawad") {
    // «صوت الجواد»: the person's own reference recording speaks the text (VoiceStudio on our own server)
    const voice = await resolveVoice(job.user_id, String(s.voice));
    if (!voice.ok) throw new ProviderError("rejected", voice.reason, `voice ${String(s.voice)}`);
    if (voice.provider !== "jawad") throw new ProviderError("rejected", "هذا الصوت محفوظ عند مزوّد آخر؛ خذ بصمة صوتك في «صوت الجواد» واخترها.", `voice provider ${voice.provider}`);
    // a recording made for this one reading: its words are written now (a library voice keeps them from its saving)
    const refText = voice.once ? await onceReferenceText(voice.voiceId) : voice.refText ?? "";
    const r = await jawadSpeak({ refUrl: await jawadReference(voice.voiceId), refText, text: job.prompt, speed: Number(s.speed) || 1 });
    await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
    await saveOutput(job, 0, r.audio, "audio/wav", "wav", { durationMs: r.durationMs ?? undefined });
    await finishJob(job, "succeeded", { costUsd: (job.prompt.length / 1000) * JAWAD_VOICE_PRICE.perKChars, units: { characters: job.prompt.length, engine: r.engine } });
    return;
  }

  if (def.output === "audio") {
    const format = String(s.format);
    const audio = await openaiSpeech({ model: def.model.id, input: job.prompt, instructions: job.inputs.instructions ?? "", voice: String(s.voice), format });
    await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
    const bytes = new Uint8Array(audio);
    const sn = sniff(bytes);
    const durationMs = sn ? probe(bytes, sn).durationMs : undefined;
    await saveOutput(job, 0, audio, TTS_MIME[format] ?? "audio/mpeg", format === "opus" ? "ogg" : format, { durationMs });
    await finishJob(job, "succeeded", {});
    return;
  }
  throw new ProviderError("rejected", "نوع غير مدعوم.", `sync output ${def.output}`);
}

/**
 * ElevenLabs: Eleven v4 speech, a sound effect, or a song (with an optional reference recording), saved as MP3; or
 * «الفصل الذكي»: a video's dialogue, music and effects as separate tracks of the video's length.
 */
async function runEleven(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const s = job.inputs.settings;
  // (jobs made before «الفصل الذكي» were effects only, in the sound effects generator)
  if (def.id === SMART_SPLIT_ID || job.mode === "video_to_sfx") {
    const stems: Stem[] = job.mode === "video_to_sfx" ? ["sfx"] : stemsOf(s);
    const r = await makeSmartSplit(job, stems, refs.find((x) => x.kind === "video"), Number(s.influence) || 0.3);
    await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
    for (const [i, f] of r.files.entries()) await saveOutput(job, i, f.audio, f.mime, f.ext, { durationMs: f.durationMs }, f.stem);
    await finishJob(job, "succeeded", { costUsd: r.costUsd, units: r.units });
    return;
  }
  let audio: Buffer;
  let costUsd: number;
  let units: Record<string, unknown> = {};
  if (def.model.id === "eleven_v4") {
    const voice = await resolveVoice(job.user_id, String(s.voice));
    if (!voice.ok) throw new ProviderError("rejected", voice.reason, `voice ${String(s.voice)}`);
    // «النطق الدقيق»: the Arabic words whose sound depends on their vowels, written so the voice says them right
    const diction = dictionOf({ settings: s, prompt: job.prompt });
    if (diction !== "off") await db().from("jawad_jobs").update({ provider_status: "diction" }).eq("id", job.id);
    // on the requester's model, kept on the job when it was made (a fixed price: never a dearer one than the default)
    const spoken = await withFixedPriceClaude(job.inputs.claude, () => prepareSpeech(job.prompt, diction)).catch((e) => {
      throw new ProviderError("rejected", "تعذّر تدقيق النطق الآن. لم يُخصم منك شيء؛ جرّب مرة ثانية أو اختر «كما كتبت».", `diction: ${String(e instanceof Error ? e.message : e).slice(0, 300)}`);
    });
    if (spoken.fixes.length) job.inputs = { ...job.inputs, modelPrompt: spoken.text, diction: { mode: diction, words: spoken.fixes.map((f) => ({ word: f.word, vocalized: f.vocalized })) } };
    if (diction !== "off") await db().from("jawad_jobs").update({ inputs: job.inputs, provider_status: "generating" }).eq("id", job.id);
    audio = await elevenSpeech({ voiceId: voice.voiceId, text: spoken.text, model: def.model.id, stability: Number(s.stability), languageCode: spoken.languageCode });
    costUsd = (spoken.text.length / 1000) * ELEVEN_PRICE.v4PerKChars + spoken.usd;
    units = { characters: spoken.text.length, ...(diction !== "off" ? { diction, fixed: spoken.fixes.length, claudeUsd: Number(spoken.usd.toFixed(4)) } : {}), ...(spoken.languageCode ? { languageCode: spoken.languageCode } : {}) };
  } else if (def.model.id === "eleven_text_to_sound_v2") {
    const seconds = Number(s.duration) || 5;
    audio = await elevenSoundEffect({ text: job.prompt, seconds, loop: Boolean(s.loop), influence: Number(s.influence) || 0.3 });
    costUsd = (seconds * ELEVEN_PRICE.sfxPerMin) / 60;
    units = { seconds };
  } else {
    const seconds = Number(s.duration) || 60;
    const ref = refs.find((r) => r.kind === "audio");
    if (ref) {
      const refMs = Math.min(ref.duration_ms ?? MUSIC_REF_MS, MUSIC_REF_MS);
      const use = MUSIC_REF_USE[String(s.refUse)] ?? MUSIC_REF_USE.inspire;
      await db().from("jawad_jobs").update({ provider_status: "uploading reference" }).eq("id", job.id);
      const r = await elevenMusicWithReference({ prompt: job.prompt, lengthMs: seconds * 1000, instrumental: Boolean(s.instrumental), model: def.model.id, reference: await download(ref.storage_path), mime: ref.mime ?? "audio/mpeg", refMs, strength: use.strength });
      audio = r.audio;
      costUsd = ((seconds + (ref.duration_ms ?? 0) / 1000) * ELEVEN_PRICE.musicPerMin) / 60;
      units = { seconds, referenceMs: ref.duration_ms, strength: use.strength, songId: r.songId };
    } else {
      const r = await elevenMusic({ prompt: job.prompt, lengthMs: seconds * 1000, instrumental: Boolean(s.instrumental), model: def.model.id });
      audio = r.audio;
      costUsd = (seconds * ELEVEN_PRICE.musicPerMin) / 60;
      units = { seconds, songId: r.songId };
    }
  }
  await db().from("jawad_jobs").update({ status: "saving", lease_until: later(LEASE_MS) }).eq("id", job.id);
  const bytes = new Uint8Array(audio);
  const sn = sniff(bytes);
  const durationMs = sn ? probe(bytes, sn).durationMs : undefined;
  await saveOutput(job, 0, audio, "audio/mpeg", "mp3", { durationMs });
  await finishJob(job, "succeeded", { costUsd, units });
}

// ───────────────────────────── video (ModelArk) ─────────────────────────────

/** Callback links carry a per-job signature so random calls are ignored (the payload itself is never trusted). */
function hookSecret() {
  return process.env.JAWAD_WEBHOOK_SECRET || createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update("jawad-webhook").digest("hex");
}
export const hookToken = (jobId: string) => createHmac("sha256", hookSecret()).update(jobId).digest("hex").slice(0, 40);
export function hookTokenValid(jobId: string, token: string) {
  const a = Buffer.from(hookToken(jobId));
  const b = Buffer.from(token);
  return a.length === b.length && timingSafeEqual(a, b);
}

async function submitVideo(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const s = job.inputs.settings;
  const paths = refs.map((r) => r.storage_path);
  // ModelArk fetches the files itself: short-lived links to our private copies
  const signed = paths.length ? (await storage.from(JAWAD_BUCKET).createSignedUrls(paths, 3 * 3600)).data ?? [] : [];
  const text = job.inputs.modelPrompt ?? job.prompt;
  const content: ArkContent[] = text.trim() ? [{ type: "text", text }] : [];
  refs.forEach((r, i) => {
    const url = signed[i]?.signedUrl;
    if (!url) throw new ProviderError("rejected", "تعذّر تجهيز أحد المراجع.", `no signed url for ${r.storage_path}`);
    const role = job.refs[i]?.role;
    if (r.kind === "image") content.push({ type: "image_url", image_url: { url }, role: role === "first_frame" || role === "last_frame" ? role : "reference_image" });
    else if (r.kind === "video") content.push({ type: "video_url", video_url: { url }, role: "reference_video" });
    else content.push({ type: "audio_url", audio_url: { url }, role: "reference_audio" });
  });
  const origin = job.inputs.origin;
  const callback = origin?.startsWith("https://") ? `${origin}/api/jawad/webhooks/modelark?job=${job.id}&t=${hookToken(job.id)}` : undefined;

  const taskId = await arkCreateTask({
    model: def.model.id,
    content,
    ratio: String(s.ratio),
    resolution: String(s.resolution),
    duration: Number(s.duration),
    generate_audio: Boolean(s.audio),
    ...(callback ? { callback_url: callback } : {}),
    safety_identifier: providerUserId(job.user_id),
  });
  await db()
    .from("jawad_jobs")
    .update({ provider_task_id: taskId, submit_state: "accepted", status: "running", provider_status: "queued", lease_until: null })
    .eq("id", job.id);
  await event(job.id, "submitted", { task: taskId });

  // Short videos often finish within a few minutes: keep watching while this request is alive
  const until = Date.now() + WATCH_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    const fresh = await loadJob(job.id);
    if (!fresh || !OPEN.includes(fresh.status)) return;
    await advanceJob(fresh, { force: true });
  }
}

/** Kling on fal's queue: the frames go as short-lived links; the request is then followed like a ModelArk task. */
async function submitFalVideo(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const s = job.inputs.settings;
  const signed = refs.length ? (await storage.from(JAWAD_BUCKET).createSignedUrls(refs.map((r) => r.storage_path), 3 * 3600)).data ?? [] : [];
  const url = (role: RefRole) => {
    const i = job.refs.findIndex((r) => r.role === role);
    return i >= 0 ? signed[i]?.signedUrl ?? null : null;
  };
  const first = url("first_frame") ?? signed[0]?.signedUrl ?? null;
  const last = url("last_frame") ?? (refs.length > 1 ? signed[1]?.signedUrl ?? null : null);
  if (refs.length && !first) throw new ProviderError("rejected", "تعذّر تجهيز صورة الإطار.", "no signed url for frame");
  const model = first ? def.model.id.replace(/text-to-video$/, "image-to-video") : def.model.id;
  const input: Record<string, unknown> = {
    prompt: job.inputs.modelPrompt ?? job.prompt,
    duration: String(Math.max(3, Math.min(15, Math.round(Number(s.duration) || 5)))),
    generate_audio: s.audio !== false,
    ...(first ? { start_image_url: first, ...(last ? { end_image_url: last } : {}) } : { aspect_ratio: String(s.ratio) }),
  };
  const { id, statusUrl, responseUrl } = await falSubmitFull(model, input);
  await db()
    .from("jawad_jobs")
    .update({ provider_task_id: id, submit_state: "accepted", status: "running", provider_status: "queued", lease_until: null, inputs: { ...job.inputs, falModel: model, falUrls: { status: statusUrl, response: responseUrl } } })
    .eq("id", job.id);
  await event(job.id, "submitted", { task: id, model });
  // a short video is often ready within a few minutes: keep watching while this request is alive
  const until = Date.now() + WATCH_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    const fresh = await loadJob(job.id);
    if (!fresh || !OPEN.includes(fresh.status)) return;
    await advanceJob(fresh, { force: true });
  }
}

/** The generators on fal's queue whose requests are built by their own pure function (the endpoint follows the mode). */
const FAL_REQUESTS: Record<string, typeof wanRequest> = { "wan-3-0": wanRequest, "gemini-omni": (o) => omniRequest(o), [OMNI12_ID]: omni12Request, [OMNI12_EDIT_ID]: omni12EditRequest, [KLING4_ID]: kling4Request, [KLING4_EDIT_ID]: kling4EditRequest, [KLING4_FLASH_ID]: kling4Request, [KLING4_FLASH_EDIT_ID]: kling4EditRequest, [HAPPY_WAN_ID]: happyWanRequest, [HAPPY_WAN_EDIT_ID]: happyWanEditRequest, [SEEDANCE_FAL_ID]: seedanceFalRequest, [PV7_ID]: pixverseV7Request, [MV2_ID]: museVideo2Request, [MV2_EDIT_ID]: museVideo2EditRequest, [K45_ID]: kling45Request, [K45_FINAL_ID]: kling45FinalRequest };

/**
 * Wan 3.0 and Gemini Omni on fal's queue: text, a first frame (and a last), or references (Wan: pictures, videos and
 * sounds, named «Image 1»…; Omni: pictures and videos, «<IMAGE_REF_0>»…). The files go as short-lived links; the request
 * is then followed like Kling's.
 */
async function submitFalMapped(job: JobRow, def: GeneratorDef, refs: UploadRow[], build: typeof wanRequest) {
  const signed = refs.length ? (await storage.from(JAWAD_BUCKET).createSignedUrls(refs.map((r) => r.storage_path), 3 * 3600)).data ?? [] : [];
  const urls = refs.map((_, i) => signed[i]?.signedUrl ?? null);
  if (urls.some((u) => !u)) throw new ProviderError("rejected", "تعذّر تجهيز أحد المراجع.", "no signed url for a reference");
  // «اعتمد بـ1080p»: the draft's id, read from the draft job saved by this engine (never from the browser)
  const draftId = def.id === K45_FINAL_ID && job.inputs.draftOf ? (await db().from("jawad_jobs").select("provider_units").eq("id", job.inputs.draftOf).eq("user_id", job.user_id).maybeSingle()).data?.provider_units?.draftId : undefined;
  const { model, input } = build({
    modelId: def.model.id,
    settings: draftId ? { ...job.inputs.settings, draftId: String(draftId) } : job.inputs.settings,
    prompt: job.inputs.modelPrompt ?? job.prompt,
    // each reference's kind (what was uploaded) with its role in this job
    refs: refs.map((r, i) => ({ kind: r.kind, role: job.refs[i]?.role ?? "reference" })),
    urls: urls as string[],
  });
  const { id, statusUrl, responseUrl } = await falSubmitFull(model, input);
  await db()
    .from("jawad_jobs")
    .update({ provider_task_id: id, submit_state: "accepted", status: "running", provider_status: "queued", lease_until: null, inputs: { ...job.inputs, falModel: model, falUrls: { status: statusUrl, response: responseUrl } } })
    .eq("id", job.id);
  await event(job.id, "submitted", { task: id, model });
  // a short video is often ready within a few minutes: keep watching while this request is alive
  const until = Date.now() + WATCH_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    const fresh = await loadJob(job.id);
    if (!fresh || !OPEN.includes(fresh.status)) return;
    await advanceJob(fresh, { force: true });
  }
}

/**
 * «Seedance وجه واقعي»: the person's own photos go as short-lived links (a first frame, first and last, or references);
 * the request is then followed like the others. The partner's name is never in a message to the person.
 */
async function submitRealFace(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const s = job.inputs.settings;
  const signed = refs.length ? (await storage.from(JAWAD_BUCKET).createSignedUrls(refs.map((r) => r.storage_path), 3 * 3600)).data ?? [] : [];
  const urls = refs.map((_, i) => signed[i]?.signedUrl ?? null);
  if (urls.some((u) => !u)) throw new ProviderError("rejected", "تعذّر تجهيز أحد المراجع.", "no signed url for a reference");
  const prompt = (job.inputs.modelPrompt ?? job.prompt).trim();
  const v20 = s.version === "2.0";
  const common = { duration: Math.max(4, Math.min(v20 ? 15 : 30, Math.round(Number(s.duration) || 5))), resolution: String(s.resolution), generate_audio: s.audio !== false, ...(prompt ? { prompt } : {}) };
  const frames = job.refs.some((r) => r.role === "first_frame" || r.role === "last_frame");
  let endpoint: string;
  let input: Record<string, unknown>;
  if (frames && !v20) {
    const at = (role: RefRole) => job.refs.findIndex((r) => r.role === role);
    const first = urls[at("first_frame")] ?? urls[0];
    const last = at("last_frame") >= 0 ? urls[at("last_frame")] : null;
    endpoint = "bytedance/seedance-2.5/image-to-video";
    input = { ...common, image_url: first, ...(last ? { end_image_url: last } : {}) };
  } else {
    const of = (kind: string) => refs.flatMap((r, i) => (r.kind === kind ? [urls[i]!] : []));
    const [images, videos, audios] = [of("image"), of("video"), of("audio")];
    endpoint = `bytedance/seedance-${v20 ? "2.0" : "2.5"}/reference-to-video`;
    input = { ...common, aspect_ratio: String(s.ratio), ...(images.length ? { image_urls: images } : {}), ...(videos.length ? { video_urls: videos } : {}), ...(audios.length ? { audio_urls: audios } : {}) };
  }
  const id = await realFaceSubmit(endpoint, input, job.id);
  await db()
    .from("jawad_jobs")
    .update({ provider_task_id: id, submit_state: "accepted", status: "running", provider_status: "queued", lease_until: null })
    .eq("id", job.id);
  await event(job.id, "submitted", { task: id, endpoint });
  // a short video is often ready within a few minutes: keep watching while this request is alive
  const until = Date.now() + WATCH_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    const fresh = await loadJob(job.id);
    if (!fresh || !OPEN.includes(fresh.status)) return;
    await advanceJob(fresh, { force: true });
  }
}

/** MAGI-2.5: sent to the first partner, or to the second when the platform's account at the first is the reason (providers/sand.ts). */
async function submitSand(job: JobRow, def: GeneratorDef, refs: UploadRow[]) {
  const signed = refs.length ? (await storage.from(JAWAD_BUCKET).createSignedUrls(refs.map((r) => r.storage_path), 3 * 3600)).data ?? [] : [];
  const urls = refs.map((_, i) => signed[i]?.signedUrl ?? null);
  if (urls.some((u) => !u)) throw new ProviderError("rejected", "تعذّر تجهيز أحد المراجع.", "no signed url for a reference");
  const s = job.inputs.settings;
  const edit = def.id === MAGI_EDIT_ID;
  const ask = (edit ? magiEditAsk : magiAsk)({ settings: s, prompt: job.inputs.modelPrompt ?? job.prompt, refs: refs.map((r, i) => ({ kind: r.kind, role: job.refs[i]?.role ?? "reference" })), urls: urls as string[] });
  const { id, partner } = await sandSubmit(ask, job.id);
  const sec = edit ? magiEditSec(s, refs.map((r) => ({ kind: r.kind, durationMs: r.duration_ms })), partner) : magiSec(s);
  await db()
    .from("jawad_jobs")
    .update({ provider_task_id: id, submit_state: "accepted", status: "running", provider_status: "queued", lease_until: null, inputs: { ...job.inputs, paidUsd: Number((sec * MAGI_PARTNER_USD[partner]).toFixed(4)) } })
    .eq("id", job.id);
  await event(job.id, "submitted", { task: id, kind: ask.kind });
  // a short video is often ready within a few minutes: keep watching while this request is alive
  const until = Date.now() + WATCH_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    const fresh = await loadJob(job.id);
    if (!fresh || !OPEN.includes(fresh.status)) return;
    await advanceJob(fresh, { force: true });
  }
}

export async function loadJob(id: string) {
  const { data } = await db().from("jawad_jobs").select("*").eq("id", id).maybeSingle();
  return (data as JobRow) ?? null;
}

const TASK_END_MESSAGE: Record<string, string> = {
  failed: "فشل التوليد لدى المزوّد. لم يُخصم منك شيء؛ عدّل الطلب وجرّب.",
  expired: "انتهت مهلة المهمة لدى المزوّد قبل أن تبدأ. لم يُخصم منك شيء.",
  cancelled: "أُلغيت المهمة. لم يُخصم منك شيء.",
};

/** Copies a finished video to our storage (the provider's link lasts 24 h) and ends the job. One worker at a time. */
async function saveVideo(job: JobRow, task: ArkTask) {
  // Taken by one worker only: a running job, or a save whose worker died (lease over). Plain filters on purpose:
  // PostgREST re-applies an or(...) filter to the returned rows, which would hide the row we just claimed.
  const claim = { status: "saving", lease_until: later(LEASE_MS), provider_status: "succeeded" };
  const first = await db().from("jawad_jobs").update(claim).eq("id", job.id).eq("status", "running").select("*");
  const retry = first.data?.length ? null : await db().from("jawad_jobs").update(claim).eq("id", job.id).eq("status", "saving").lt("lease_until", now()).select("*");
  const claimed = (first.data?.[0] ?? retry?.data?.[0] ?? null) as JobRow | null;
  if (!claimed) return;
  try {
    if (!task.videoUrl) throw new Error("succeeded without video_url");
    const res = await fetch(task.videoUrl, { signal: AbortSignal.timeout(120_000) });
    if (!res.ok) throw new Error(`video download ${res.status}`);
    const file = Buffer.from(await res.arrayBuffer());
    const bytes = new Uint8Array(file);
    const sn = sniff(bytes);
    const dims = sn?.kind === "video" ? probe(bytes, sn) : {};
    const mime = sn?.kind === "video" ? sn.mime : "video/mp4";
    await saveOutput(claimed, 0, file, mime, mime === "video/quicktime" ? "mov" : "mp4", dims);
    // The real cost from the provider's token count (rate of the resolution, with or without video input)
    const def = generatorById(job.generator_id);
    const usd = def?.provider.id === "sand" ? (claimed.inputs.paidUsd ?? null) : def?.provider.id === "fal" || def?.provider.id === "realface" ? def.costUsd({ settings: job.inputs.settings, prompt: job.prompt, instructions: "", refs: [] }, def.modes[0]) : task.tokens != null ? (task.tokens * videoRate(job)) / 1e6 : null;
    const draftId = (task as ArkTask & { draftId?: string | null }).draftId;
    await finishJob(claimed, "succeeded", { costUsd: usd, units: { tokens: task.tokens, duration: task.duration, ratio: task.ratio, resolution: task.resolution, ...(draftId ? { draftId } : {}) } });
  } catch (e) {
    const attempts = (claimed.inputs.saveAttempts ?? 0) + 1;
    console.error("jawad video save failed", job.id, e);
    await event(job.id, "save_failed", { attempt: attempts, error: String(e instanceof Error ? e.message : e).slice(0, 300) });
    if (attempts >= MAX_SAVE_ATTEMPTS) {
      await finishJob(claimed, "failed", { message: "اكتمل الفيديو لكن تعذّر حفظه. لم يُخصم منك شيء.", detail: String(e instanceof Error ? e.message : e) });
    } else {
      // Back to "running": the next check reads the task again and retries the copy
      await db().from("jawad_jobs").update({ status: "running", lease_until: null, inputs: { ...claimed.inputs, saveAttempts: attempts } }).eq("id", job.id);
    }
  }
}

/** USD per 1M tokens of the job's model and resolution, from ModelArk's price page: a video in the input bills the whole task at the "with video" rate. */
function videoRate(job: JobRow) {
  const res = String(job.inputs.settings.resolution);
  const withVideo = job.refs.some((r) => r.kind === "video");
  const rates: Record<string, Record<string, [number, number]>> = {
    "dreamina-seedance-2-5-260628": { "480p": [10.7, 6.4], "720p": [10.7, 6.4], "1080p": [11.7, 7.0] },
    "dreamina-seedance-2-0-260128": { "480p": [7, 4.3], "720p": [7, 4.3], "1080p": [7.7, 4.7], "4k": [4, 2.4] },
  };
  return rates[job.model_id]?.[res]?.[withVideo ? 1 : 0] ?? 0;
}

/** A task we sent but never got an answer for: find it among the account's recent tasks (never send a second one). */
async function reconcileUnknown(job: JobRow) {
  const sent = new Date(job.submitted_at ?? job.created_at).getTime();
  // fal's queue cannot be searched: after a while the job is given up (and refunded)
  if (["fal", "realface", "sand"].includes(generatorById(job.generator_id)?.provider.id ?? "") || isVoiceTool(job.generator_id)) {
    if (Date.now() - sent > UNKNOWN_GIVE_UP_MS) await finishJob(job, "failed", { message: "لم يتأكد وصول الطلب إلى المزوّد، ولم يُخصم منك شيء. جرّب مرة ثانية.", detail: "fal submission unknown" });
    return;
  }
  const tasks = await arkListTasks(job.model_id).catch(() => null);
  const mine = providerUserId(job.user_id);
  const candidates = (tasks ?? [])
    .filter((t) => t.safetyIdentifier === mine && t.createdAt != null && t.createdAt * 1000 >= sent - 30_000 && t.createdAt * 1000 <= sent + 180_000)
    .sort((a, b) => Math.abs(a.createdAt! * 1000 - sent) - Math.abs(b.createdAt! * 1000 - sent));
  for (const t of candidates) {
    // The unique index stops one task from being claimed by two jobs
    const { error } = await db()
      .from("jawad_jobs")
      .update({ provider_task_id: t.id, submit_state: "accepted", status: "running", provider_status: t.status })
      .eq("id", job.id)
      .is("provider_task_id", null);
    if (!error) {
      await event(job.id, "reconciled", { task: t.id });
      return;
    }
  }
  if (tasks && Date.now() - sent > UNKNOWN_GIVE_UP_MS) {
    await finishJob(job, "failed", { message: "لم يتأكد وصول الطلب إلى المزوّد، ولم يُخصم منك شيء. جرّب مرة ثانية.", detail: "submission unknown; no matching task found" });
  }
}

/**
 * Moves an unfinished job forward from what is really true now. Safe to call often and from anywhere
 * (polling, the provider's callback, the daily sweep): every step is guarded so it happens once.
 */
export async function advanceJob(job: JobRow, o: { force?: boolean } = {}) {
  if (!OPEN.includes(job.status)) return;
  const age = Date.now() - new Date(job.created_at).getTime();
  const leaseOver = !job.lease_until || new Date(job.lease_until).getTime() < Date.now();
  const def = generatorById(job.generator_id);

  if (job.status === "queued") {
    // «لامحدود»: a slow job waits its turn, then goes like any other
    if (heldNow(job.inputs)) return;
    // The request that created it died before sending, or its wait is over: start it now (the claim makes this happen once)
    if (age > 60_000 || job.inputs.unlimited?.holdUntil) after(() => runJob(job.id));
    return;
  }
  if (job.status === "submitting") {
    if (job.submit_state === "sending" && leaseOver) {
      if (def?.api.tracking === "async") {
        await db().from("jawad_jobs").update({ submit_state: "unknown" }).eq("id", job.id).eq("submit_state", "sending");
        return reconcileUnknown({ ...job, submit_state: "unknown" });
      }
      await finishJob(job, "failed", { message: "انقطع التوليد قبل أن يكتمل. لم يُخصم منك شيء.", detail: "worker lost while sending" });
      return;
    }
    if (job.submit_state === "unknown") return reconcileUnknown(job);
    return;
  }
  if (def?.api.tracking !== "async") {
    // Sync providers finish inside their own request; a lost worker means the result is gone
    if (leaseOver && Date.now() - new Date(job.updated_at).getTime() > LEASE_MS) {
      await finishJob(job, "failed", { message: "انقطع التوليد قبل حفظ النتيجة. لم يُخصم منك شيء.", detail: "worker lost while running/saving" });
    }
    return;
  }

  // ModelArk: read the real task state (at most every few seconds per job unless forced)
  if (!job.provider_task_id) return;
  if (job.status === "saving" && !leaseOver) return;
  if (!o.force && Date.now() - new Date(job.updated_at).getTime() < 6000) return;
  if (def && isVoiceTool(def.id)) return advanceVoiceTool(job);
  const fal = def?.provider.id === "fal";
  const realFace = def?.provider.id === "realface";
  const sand = def?.provider.id === "sand";
  const task: ArkTask | null = sand
    ? await sandTask(job.provider_task_id)
        .then((t) => ({ id: job.provider_task_id!, model: job.model_id, status: t.status, videoUrl: t.videoUrl, error: t.moderated ? `moderated: ${t.error}` : `magi ${sandPartner(job.provider_task_id!)} ${t.error ?? "failed"}`, tokens: null, createdAt: null, safetyIdentifier: null, duration: null, ratio: null, resolution: null }))
        .catch((e) => {
          console.error("jawad magi check failed", job.id, e);
          return null;
        })
    : realFace
    ? await realFaceTask(job.provider_task_id)
        .then((t) => ({ id: job.provider_task_id!, model: job.model_id, status: t.status, videoUrl: t.videoUrl, error: t.moderated ? `moderated: ${t.error}` : `realface ${t.error ?? "failed"}`, tokens: null, createdAt: null, safetyIdentifier: null, duration: null, ratio: null, resolution: null }))
        .catch((e) => {
          console.error("jawad real-face check failed", job.id, e);
          return null;
        })
    : fal
    ? await falTask(String(job.inputs.falModel ?? def!.model.id), job.provider_task_id, job.inputs.falUrls)
        .then((t) => ({ id: job.provider_task_id!, model: job.model_id, status: t.status, videoUrl: t.videoUrl, error: t.error, tokens: null, createdAt: null, safetyIdentifier: null, duration: null, ratio: null, resolution: null, draftId: t.draftId ?? null }))
        .catch((e) => {
          console.error("jawad fal check failed", job.id, e);
          return null;
        })
    : await arkGetTask(job.provider_task_id).catch((e) => {
        console.error("jawad task check failed", job.id, e);
        return null;
      });
  const sent = new Date(job.submitted_at ?? job.created_at).getTime();
  if (!task) {
    if (Date.now() - sent > VIDEO_STALE_MS) await finishJob(job, "failed", { message: "انتهى وقت التوليد. لم يُخصم منك شيء.", detail: "stale; task unreadable" });
    return;
  }
  if (task.status === "succeeded") return saveVideo(job, task);
  if (task.status === "failed" || task.status === "expired" || task.status === "cancelled") {
    const moderated = (realFace || sand) && String(task.error ?? "").startsWith("moderated:");
    const message = moderated && sand ? "رفض فحص المحتوى هذا الطلب. عدّل البرومبت أو المراجع وجرّب. لم يُخصم منك شيء." : moderated ? "رفض فحص المحتوى الصورة أو الطلب. استخدم صورة واضحة لوجهك أنت (أو لمن أعطاك إذنه) ووصفًا لائقًا. لم يُخصم منك شيء." : TASK_END_MESSAGE[task.status];
    await finishJob(job, task.status === "cancelled" ? "cancelled" : "failed", { message, detail: task.error ?? task.status });
    return;
  }
  if (Date.now() - sent > VIDEO_STALE_MS) {
    if (realFace) await realFaceCancel(task.id).catch(() => null);
    else if (sand) await sandCancel(task.id).catch(() => null);
    else if (!fal) await arkCancelTask(task.id).catch(() => null);
    await finishJob(job, "failed", { message: "انتهى وقت التوليد. لم يُخصم منك شيء.", detail: `stale in ${task.status}` });
    return;
  }
  if (task.status !== job.provider_status || o.force) {
    await db().from("jawad_jobs").update({ provider_status: task.status }).eq("id", job.id).in("status", ["running"]);
  }
}

// ───────────────────────────── «أدوات الصوت»: دبلجة · حرّك الشفايف (followed after sending) ─────────────────────────────

async function submitVoiceToolJob(job: JobRow, refs: UploadRow[]) {
  const { taskId, keep } = await submitVoiceTool(job, refs, download);
  await db()
    .from("jawad_jobs")
    .update({ provider_task_id: taskId, submit_state: "accepted", status: "running", provider_status: "queued", lease_until: null, inputs: { ...job.inputs, voiceTool: keep } })
    .eq("id", job.id);
  await event(job.id, "submitted", { task: taskId });
  // a short one is often ready within a few minutes: keep watching while this request is alive
  const until = Date.now() + WATCH_MS;
  while (Date.now() < until) {
    await new Promise((r) => setTimeout(r, 10_000));
    const fresh = await loadJob(job.id);
    if (!fresh || !OPEN.includes(fresh.status)) return;
    await advanceJob(fresh, { force: true });
  }
}

/** Reads a dub's or a lip sync's real state; a finished one is saved by one worker (like saveVideo). */
async function advanceVoiceTool(job: JobRow) {
  const sent = new Date(job.submitted_at ?? job.created_at).getTime();
  const state = await voiceToolState({ generator_id: job.generator_id, provider_task_id: job.provider_task_id!, inputs: job.inputs }, download).catch((e) => {
    console.error("jawad voice tool check failed", job.id, e);
    return null;
  });
  if (!state || state.status === "running") {
    if (Date.now() - sent > VIDEO_STALE_MS) await finishJob(job, "failed", { message: "انتهى وقت التوليد. لم يُخصم منك شيء.", detail: state ? "stale while running" : "stale; task unreadable" });
    else if (state && job.provider_status !== "running") await db().from("jawad_jobs").update({ provider_status: "running" }).eq("id", job.id).eq("status", "running");
    return;
  }
  if (state.status === "failed") return void (await finishJob(job, "failed", { message: TASK_END_MESSAGE.failed, detail: state.error }));
  const claim = { status: "saving", lease_until: later(LEASE_MS), provider_status: "succeeded" };
  const first = await db().from("jawad_jobs").update(claim).eq("id", job.id).eq("status", "running").select("*");
  const retry = first.data?.length ? null : await db().from("jawad_jobs").update(claim).eq("id", job.id).eq("status", "saving").lt("lease_until", now()).select("*");
  const claimed = (first.data?.[0] ?? retry?.data?.[0] ?? null) as JobRow | null;
  if (!claimed) return;
  try {
    const files = await state.files();
    for (const [i, f] of files.entries()) await saveOutput(claimed, i, f.bytes, f.mime, f.ext, f);
    await finishJob(claimed, "succeeded", { costUsd: state.costUsd, units: state.units });
  } catch (e) {
    const attempts = (claimed.inputs.saveAttempts ?? 0) + 1;
    console.error("jawad voice tool save failed", job.id, e);
    await event(job.id, "save_failed", { attempt: attempts, error: String(e instanceof Error ? e.message : e).slice(0, 300) });
    if (attempts >= MAX_SAVE_ATTEMPTS) await finishJob(claimed, "failed", { message: "اكتملت النتيجة لكن تعذّر حفظها. لم يُخصم منك شيء.", detail: String(e instanceof Error ? e.message : e) });
    else await db().from("jawad_jobs").update({ status: "running", lease_until: null, inputs: { ...claimed.inputs, saveAttempts: attempts } }).eq("id", job.id);
  }
}

/** Cancels a video still waiting in the provider's queue (ModelArk cannot stop a running one). */
export async function cancelJob(userId: string, jobId: string) {
  const job = await loadJob(jobId);
  if (!job || job.user_id !== userId) throw new UserError("ما لقينا هذا التوليد.", 404);
  const def = generatorById(job.generator_id);
  if (def?.api.cancel !== "queued-only" || job.status !== "running" || !job.provider_task_id) {
    throw new UserError("لا يمكن إلغاء هذا التوليد الآن.", 409);
  }
  if (def.provider.id === "realface") {
    if (!(await realFaceCancel(job.provider_task_id).catch(() => false))) throw new UserError("بدأ التوليد فعلًا، ولا يسمح المزوّد بإيقافه.", 409);
  } else {
    const task = await arkGetTask(job.provider_task_id);
    if (task.status !== "queued") throw new UserError("بدأ التوليد فعلًا، ولا يسمح المزوّد بإيقافه.", 409);
    await arkCancelTask(job.provider_task_id);
  }
  await finishJob(job, "cancelled", { message: "ألغيت التوليد. أُعيد لك رصيده.", detail: "cancelled by user while queued" });
}

/** Moves the given user's (or everyone's) unfinished jobs forward. */
export async function advanceOpenJobs(userId?: string, limit = 25) {
  let q = db().from("jawad_jobs").select("*").in("status", OPEN).order("created_at", { ascending: true }).limit(limit);
  if (userId) q = q.eq("user_id", userId);
  const { data } = await q;
  for (const j of (data ?? []) as JobRow[]) await advanceJob(j).catch((e) => console.error("jawad advance failed", j.id, e));
}

/** «لامحدود»: sends the held jobs whose wait is over (the minute cron), so nobody has to keep the studio open. */
export async function sendHeldJobs(limit = 50) {
  const { data } = await db().from("jawad_jobs").select("*").eq("status", "queued").not("inputs->unlimited->>holdUntil", "is", null).order("created_at", { ascending: true }).limit(limit);
  for (const j of (data ?? []) as JobRow[]) if (!heldNow(j.inputs)) await runJob(j.id).catch((e) => console.error("jawad held send failed", j.id, e));
}
