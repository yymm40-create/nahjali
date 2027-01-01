import { after } from "next/server";
import type { VideoPlan } from "@config/film-plan";
import { lookLine, readLookPick, type LookPick } from "@config/film-look-chips";
import { ANIME_DIRECTOR_RULES, isAnimeProject } from "@config/film-anime";
import { blockingKey, blockingRefNote, boardPromptNote, isBlockingKey, type BlockingMark } from "./blocking";
import { maskPlatformFault } from "@/lib/platform-fault";
import { tellSajjad } from "./sajjad";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { filmPathsInUse } from "@/lib/editor/server";
import { callClaudeJson, claudeCost, totalTokens } from "./anthropic";
import { filmSkillsNote, pickFilmSkills } from "./skill-picker";
import { FILM_SECRETS_DIRECTOR } from "@config/film-secrets";
import { forTask, keepClaude } from "./claude-model";
import { addMessage, stageTurns } from "./conversation";
import { adDirectorNote } from "@config/film-ad";
import { adPlanOf, adReferenceVideo, projectBrand } from "./ad-brand";
import { createVideoTask, getVideoTask, type VideoTask } from "./seedance";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { approvedImages, drawGenerationBoard, dropGenerationBoard, latestJob, sheetAssets } from "./sheets";
import { confirmPlanVideo, dropPlan, planUploadUrl, queuePlan, planVideoOf, savePlan, templatePlan, type TemplateChoice } from "./video-plan";
import { aspectOf, PLAN_GENERAL_NOTE_SHORT, withPlanNote } from "@config/film-plan";
import { planBlock, PROMPT_LIMIT, promptSize } from "@config/film-anime-studio";
import { failJob, logReplyTokens, payerOf, replyTokens, startJob, succeedJob, type StartJobInput } from "./usage";
import { passFit } from "@/lib/jawad/server/unlimited";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmJob, type FilmProject } from "./types";
import { filmVideoToStudio, studioVideoToFilm } from "./studio-link";
import { generatorOfFilmModel } from "./studio-models";
import { checkLipsyncs } from "./lipsync";
import { checkRangeEdits, rangeEditSpliceDone, rangeEditSpliceUrl, rangeEditUploads, startRangeEdit } from "./range-edit-server";
import { buildVoiceTrack, confirmTrack, dropTrack, trackUploadUrl, uploadedVoiceTrack, VOICE_TRACK_SHORT, voiceTrackNote } from "./voice-track";
import { addStyleRefs } from "./style-refs";
import { MAGI_MIN_S } from "@config/jawad/magi-2-5";
import { K45_DRAFT_DAYS } from "@config/jawad/kling45";
import { clampVideoSeconds, DEFAULT_VIDEO_RESOLUTION, isFalWan, isKling, onlyResolution, projectKind, videoCostUsd, VIDEO_KEEP_DAYS, VIDEO_MODELS, VIDEO_OPEN_RESOLUTIONS, videoUsd, type VideoModel, type VideoResolution } from "@config/film";
import {
  DIRECTOR_APP_INTEGRATION,
  DIRECTOR_PROMPT,
  DIRECTOR_SCHEMA,
  SUPER_DIRECTOR,
  SUPER_DIRECTOR_MESSAGE,
  VIDEO_GENERATOR_FACTS,
} from "@config/film-prompts/director";

import { storage } from "@/lib/storage";
import { requireSeedanceRoom } from "@/lib/access-perks";
import { isAdmin } from "@config/site";
import { completeHandoff } from "./handoff-guard";
import { REALFACE_OFF } from "@config/jawad/realface";
import { filmTrialRunning } from "@/lib/jawad/server/subscriptions";
import { falReady } from "@/lib/jawad/server/providers/fal";
import { countUse } from "@/lib/feature-use";

/**
 * «تجربة صانع الأفلام» (code ali14): its video share is Wan 3.0 only, so while it runs a shot with no model of its own goes
 * on Wan 3.0 — the free attempt never stops at its last step on a dearer model it does not cover.
 */
async function trialOnWan(userId: string | null | undefined): Promise<boolean> {
  if (!userId || !falReady()) return false;
  return filmTrialRunning(userId).catch(() => false);
}
const TRIAL_WAN_NOTE = "This person is on the free trial (code), whose video share is Wan 3.0 only (480p, 30 seconds in all, split across the shots as they like). Set \"video_model\" to \"wan-3.0\" on every generation and keep each one within Wan 3.0's limits (at most 10 reference images, at most 15 s of reference voice). Keep the shots short so the 30 seconds reach the end of the film.";
const STAGE = "director";
export const VIDEO_OP = "director_video";
const ESTIMATE_USD = 1;
const MAX_TOKENS = 32000;
/** A video still "running" after this long is given up on (and its reservation released). */
const VIDEO_STALE_MS = 45 * 60_000;
/** How long the request that started a video keeps watching it; the page's polling finishes the rest. */
const WATCH_MS = 240_000;

type User = { id: string; email?: string | null };

// Prefixed so version numbers never collide with the other stages' deliverables of the same name
export type DirectorKind = "dir_setup" | "dir_understanding" | "dir_questions" | "dir_map" | "dir_generation" | "dir_note";

interface Reply {
  stage: number;
  content: string;
  suggestion: string;
  notes: string;
  questions: { question: string; options: string[] }[];
  generation_map: { id: string; name: string; duration_sec: number; summary?: string; characters?: string[]; state_in?: string; state_out?: string; after?: string }[];
  gen_id: string;
  prompt: string;
  references: { name: string; role: string }[];
  dialogue_ar: { speaker: string; line: string }[];
  video_model: "" | VideoModel;
  duration_sec: number;
  ratio: string;
  generate_audio: boolean;
}

export interface DirectorVersion {
  id: string;
  kind: DirectorKind;
  ref_key: string;
  version: number;
  body: string;
  data: {
    superDirector?: boolean;
    notes?: string;
    suggestion?: string;
    questions?: Reply["questions"];
    answers?: string[];
    generation_map?: Reply["generation_map"];
    prompt?: string;
    references?: Reply["references"];
    dialogue_ar?: Reply["dialogue_ar"];
    video_model?: VideoModel;
    duration_sec?: number;
    ratio?: string;
    generate_audio?: boolean;
  };
  status: "draft" | "awaiting_approval" | "approved" | "superseded";
  stale: boolean;
  created_at: string;
}

const db = () => createAdminClient();
const ARABIC = /[؀-ۿݐ-ݿࢠ-ࣿﭐ-﷿ﹰ-﻿]/;

export async function directorVersions(projectId: string) {
  const { data } = await db()
    .from("film_versions")
    .select("id,kind,ref_key,version,body,data,status,stale,created_at")
    .eq("project_id", projectId)
    .eq("stage", STAGE)
    .order("created_at", { ascending: true });
  return (data ?? []) as DirectorVersion[];
}

export async function directorVideos(projectId: string) {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "video").order("created_at", { ascending: true });
  return (data ?? []) as FilmAsset[];
}

/** The approved references from the sheet maker, by their @name. */
export async function referenceLibrary(projectId: string) {
  const out: Record<string, FilmAsset> = {};
  for (const a of Object.values(approvedImages(await sheetAssets(projectId)))) {
    if (typeof a.meta?.at_name === "string") out[a.meta.at_name] = a;
  }
  return out;
}

/** The place's and objects' sheets of a generation: what the plan's 3D models are built from (never a character's). */
const planSheets = (used: FilmAsset[], named: (a: FilmAsset) => string) => [...used.filter((a) => /^ENV-\d+$/.test(a.ref_key)), ...used.filter((a) => /^PRP-\d+$/.test(a.ref_key))].map((asset) => ({ asset, name: named(asset) }));

const latest = (vs: DirectorVersion[], kind: DirectorKind, ref = "") => vs.filter((v) => v.kind === kind && v.ref_key === ref).at(-1);
export const superDirectorOn = (vs: DirectorVersion[]) => latest(vs, "dir_setup")?.data.superDirector === true;
const addUserMessage = (projectId: string, content: string) => addMessage(projectId, STAGE, content);

/** The prompt sent to Seedance: the English one of the Super Director's EN/ZH array, or the plain prompt. */
export function videoPrompt(raw: string) {
  try {
    const arr = JSON.parse(raw);
    if (Array.isArray(arr)) {
      const en = arr.find((x) => x?.lang === "en")?.prompt;
      if (typeof en === "string" && en.trim()) return en.trim();
    }
  } catch {
    // not JSON: a plain prompt
  }
  return raw.trim();
}

async function queueReply(project: FilmProject, user: User, messageId: string) {
  const { count } = await db().from("film_jobs").select("id", { count: "exact", head: true }).like("idempotency_key", `${messageId}%`);
  const { job, created } = await startJob({
    projectId: project.id,
    user,
    service: "anthropic",
    operation: STAGE,
    idempotencyKey: count ? `${messageId}:retry${count}` : messageId,
    estimateUsd: ESTIMATE_USD,
    units: 0,
    unit: "tokens",
  });
  if (created) after(keepClaude(() => runDirectorReply(project.id, job.id)));
  return job.id;
}

async function setApproved(v: DirectorVersion, versions: DirectorVersion[]) {
  const older = versions.filter((x) => x.kind === v.kind && x.ref_key === v.ref_key && x.id !== v.id && x.status === "approved").map((x) => x.id);
  if (older.length) await db().from("film_versions").update({ status: "superseded" }).in("id", older);
  const { data, error } = await db()
    .from("film_versions")
    .update({ status: "approved", approved_at: new Date().toISOString() })
    .eq("id", v.id)
    .eq("status", "awaiting_approval")
    .select("id");
  if (error) throw error;
  if (!data?.length) throw new UserError("ما انعتمد (تغيّرت حالته). حدّث الصفحة وجرّب.", 409);
}

export type DirectorAction =
  | { action: "start"; superDirector: boolean }
  | { action: "set_super"; superDirector: boolean }
  | { action: "approve"; versionId: string }
  | { action: "answers"; versionId: string; answers: string[] }
  | { action: "revise"; text: string; versionId?: string; mode?: "edit" | "direct" }
  | { action: "retry" }
  | { action: "continue" }
  | ({ action: "generate_video"; genId: string } & VideoChoice)
  | ({ action: "approve_and_generate"; versionId: string } & VideoChoice)
  | { action: "video_feedback"; assetId: string; text: string }
  | { action: "approve_video"; assetId: string }
  | { action: "unapprove_video"; assetId: string }
  | { action: "finalize_video"; assetId: string }
  | { action: "reject_video"; assetId: string }
  // the film ⇄ the video section: send a film video there (for «التعديل الذكي»), or take a video from there
  | { action: "send_to_studio"; assetId: string }
  | { action: "use_studio_video"; genId: string; jobId: string }
  | { action: "upload_video_url"; genId: string; mime: string }
  // «ملاحظة للمونتاج»: what the person didn't like in a take, and where (for the montage, not a new generation)
  | { action: "montage_note"; assetId: string; text: string }
  // «👄 طابق الشفايف على الصوت»: the take's mouth redrawn on its dialogue audio (the fallback when Seedance garbles it)
  | { action: "lipsync"; assetId: string; pro?: boolean }
  | { action: "upload_video_confirm"; genId: string; path: string; by?: "haidara"; pieces?: { from: number; to: number; mode: "parts" | "whole"; note?: string }[] }
  // «الحوار من جهازي»: the person's own recording of a shot's dialogue (made in their own program or account)
  | { action: "upload_voice_url"; genId: string; mime: string }
  | { action: "upload_voice_confirm"; genId: string; path: string }
  | { action: "remove_voice_upload"; genId: string }
  // «✂️ عدّل قطعة»: ranges of a take re-made by HappyWan's «تعديل فيديو» and laid back in place (lib/film/range-edit-server)
  | { action: "range_edit_urls"; assetId: string; pieces: number; pictures?: string[] }
  | { action: "range_edit"; assetId: string; videoSec: number; keepSound?: boolean; edits: { from: number; to: number; note: string; piece: string; refs?: string[] }[] }
  | { action: "range_edit_splice_url"; assetId: string }
  | { action: "range_edit_splice_done"; assetId: string; path?: string; failed?: string }
  /** «📐 صورة التموضع» of one generation, from its analysis (on: draw / redraw, with the person's correction; off: drop) */
  | { action: "blocking"; genId: string; on: boolean; note?: string }
  /** «📐 تخطيط الفيديو» of one generation: the director writes its camera-and-blocking plan (on, with the person's correction) or it is dropped (off) */
  | { action: "plan"; genId: string; on: boolean; note?: string; /** a line under each shot */ notes?: { shot: number; text: string }[]; /** the shot being watched (from 1) */ shot?: number; /** «تقطيع أوبننق أنمي»: a fast cut list */ fast?: boolean }
  /** «📚 ابدأ من لقطة جاهزة»: its plan built here from a ready template (free, no Claude) */
  | ({ action: "plan_template"; genId: string } & TemplateChoice)
  /** the page recorded the plan: where to upload it, then the upload is confirmed (the plan then goes with the video) */
  | { action: "plan_video_url"; genId: string }
  | { action: "plan_video_confirm"; genId: string; path: string; seconds: number }
  /** «تعديل سريع»: the person's own change of the plan on the page (free, no Claude) */
  | { action: "plan_save"; genId: string; plan: VideoPlan };

/**
 * The client's choices on the generation page (each wins over the director's plan). The video model comes as
 * «videoModel»: every request also carries «model» = the chosen Claude (see the route), which used to overwrite it, so
 * Wan 3.0 or «Seedance وجه واقعي» picked on the page was made with the director's Seedance 2.5. «model» is still read
 * when it names a video model (an older page).
 */
type VideoChoice = { resolution: VideoResolution; ratio?: "16:9" | "9:16"; durationSec?: number; videoModel?: VideoModel; model?: string; useVoices?: boolean; voiceSource?: "make" | "upload"; arabicInPrompt?: boolean; look?: unknown };
const videoModelOf = (c: VideoChoice): VideoModel | undefined => [c.videoModel, c.model].find((m): m is VideoModel => typeof m === "string" && m in VIDEO_MODELS);
export const readChoice = (c: VideoChoice) => ({
  // «الأصوات قبل الفيديو»: the generation's spoken lines go with the request as reference audio — made here, or the
  // person's own recording («من جهازي»)
  useVoices: c.useVoices === true,
  voiceSource: c.voiceSource === "upload" ? ("upload" as const) : ("make" as const),
  // «اكتب الكلام العربي في البرومبت»: on by default; off = the dialogue comes from the attached voices only
  arabicInPrompt: c.arabicInPrompt !== false,
  resolution: VIDEO_OPEN_RESOLUTIONS.includes(c.resolution) ? c.resolution : DEFAULT_VIDEO_RESOLUTION,
  ratio: c.ratio === "9:16" || c.ratio === "16:9" ? c.ratio : undefined,
  seconds: c.durationSec ? clampVideoSeconds(Number(c.durationSec)) : undefined,
  model: videoModelOf(c),
  // «لمسات جاهزة»: the mood, palette and pacing buttons (one line at the end of the prompt, for every generator)
  look: readLookPick(c.look),
});

/** «📣 إعلان»: the ad's approved plan (its kind, opening, call and product moves) and the reference ad the director follows (its frame sheets and سجاد's reading), as message parts. */
async function adReferenceNote(project: FilmProject): Promise<string[]> {
  if (projectKind(project) !== "ad") return [];
  const plan = adPlanOf(project);
  const { frames } = await projectBrand(project.id);
  const note = adDirectorNote({ imitate: plan?.imitate ?? "", frames, source: plan?.reference ?? "", plan });
  return note ? ["---", note] : [];
}

export async function directorAction(project: FilmProject, user: User, input: DirectorAction): Promise<{ jobId: string | null; studioJobId?: string; warning?: string; upload?: { path: string; token: string }; uploads?: { pieces: { path: string; token: string }[]; pictures: { path: string; token: string }[] }; plan?: VideoPlan }> {
  if (project.stage === "screenwriter" || project.stage === "sheets") throw new UserError("اعتمد كل صور الشيتات أول.", 409);
  const versions = await directorVersions(project.id);
  const convo = await latestJob(project.id, STAGE);
  const busy = () => {
    if (convo?.status === "running") throw new UserError("المخرج يكتب ردّه الحين، انتظر شوي.", 409);
  };

  switch (input.action) {
    case "blocking": {
      const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === input.genId).at(-1);
      if (!v) throw new UserError("صورة التموضع تنرسم بعد تحليل المخرج لهذا التوليد.", 409);
      if (!input.on) {
        await dropGenerationBoard(project.id, input.genId);
        return { jobId: null };
      }
      const lib = await referenceLibrary(project.id);
      const used = (v.data.references ?? []).map((r) => lib[r.name.startsWith("@") ? r.name : `@${r.name}`]).filter((a): a is FilmAsset => Boolean(a));
      const place = used.find((a) => /^ENV-\d+$/.test(a.ref_key)) ?? Object.values(lib).find((a) => /^ENV-\d+$/.test(a.ref_key));
      if (!place) throw new UserError("ما لقينا شيت مكان معتمد لهذا التوليد.", 409);
      const characters = used.filter((a) => /^CHR-\d+$/.test(a.ref_key)).map((a) => ({ id: a.ref_key, name: String(a.meta?.at_name ?? a.ref_key).replace(/^@/, "").replace(/_/g, " "), asset: a }));
      await drawGenerationBoard(project, user, { genId: input.genId, place, placeName: String(place.meta?.at_name ?? place.ref_key).replace(/^@/, "").replace(/_/g, " "), characters, analysis: v.body, note: input.note });
      return { jobId: null };
    }

    case "plan":
    case "plan_template": {
      const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === input.genId).at(-1);
      if (!v) throw new UserError("تخطيط الفيديو ينكتب بعد تحليل المخرج لهذا التوليد.", 409);
      if (input.action === "plan" && !input.on) {
        await dropPlan(project.id, input.genId);
        return { jobId: null };
      }
      const lib = await referenceLibrary(project.id);
      const used = (v.data.references ?? []).map((r) => lib[r.name.startsWith("@") ? r.name : `@${r.name}`]).filter((a): a is FilmAsset => Boolean(a));
      const named = (a: FilmAsset) => String(a.meta?.at_name ?? a.ref_key).replace(/^@/, "").replace(/_/g, " ");
      const place = used.find((a) => /^ENV-\d+$/.test(a.ref_key));
      const characters = used.filter((a) => /^CHR-\d+$/.test(a.ref_key)).map((a) => ({ id: a.ref_key, name: named(a) }));
      if (input.action === "plan_template") return { jobId: null, plan: await templatePlan(project.id, v, characters, place ? named(place) : "", planSheets(used, named).find((x) => x.asset !== place)?.name ?? "", input) };
      await queuePlan(project, user, { ...v, data: { ...v.data, ...(input.fast === true ? { tempo: "opening" as const } : {}) } }, characters, place ? named(place) : "", { note: input.note, notes: input.notes, shot: input.shot }, planSheets(used, named));
      return { jobId: null };
    }

    case "plan_video_url":
      return { jobId: null, upload: await planUploadUrl(project, String(input.genId)) };

    case "plan_save":
      await savePlan(project.id, String(input.genId), input.plan);
      return { jobId: null };

    case "plan_video_confirm":
      await confirmPlanVideo(project, String(input.genId), String(input.path ?? ""), Number(input.seconds));
      return { jobId: null };

    case "start": {
      busy();
      const { count } = await db().from("film_messages").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("stage", STAGE);
      if (count) throw new UserError("المخرج بدأ من قبل.", 409);
      const handoff = async (stage: string, kind: string) => {
        const { data } = await db()
          .from("film_versions")
          .select("body")
          .eq("project_id", project.id)
          .eq("stage", stage)
          .eq("kind", kind)
          .eq("status", "approved")
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();
        return data?.body as string | undefined;
      };
      // a handoff saved (nearly) empty before the guard: the approved screenplay goes with it (lib/film/handoff-guard)
      const script = completeHandoff((await handoff("screenwriter", "handoff")) ?? "", await handoff("screenwriter", "screenplay")) || undefined;
      const sheets = await handoff("sheets", "sheet_handoff");
      if (!script || !sheets) throw new UserError("ما لقينا رسالتَي التسليم المعتمدتين من السيناريست وصانع الشيت.", 409);
      await insertSetup(project.id, versions, input.superDirector);
      const lib = await referenceLibrary(project.id);
      // «📐 صورة التموضع»: a place's blocking board says what it is for (positions and camera, never the look)
      const refs = Object.entries(lib).map(([name, a]) => `- ${name} (${a.ref_key}): [[image:${a.id}]]${isBlockingKey(a.ref_key) ? ` — ${blockingRefNote((a.meta?.legend as BlockingMark[] | undefined) ?? [])}` : ""}`);
      const text = [
        "رسالة التسليم المعتمدة من السيناريست الذكي:",
        script,
        "---",
        "رسالة التسليم المعتمدة من صانع الشيت الذكي:",
        sheets,
        "---",
        "الصور المرجعية المعتمدة (مرفقة هنا، كل وحدة باسمها):",
        ...refs,
        "---",
        VIDEO_GENERATOR_FACTS,
        // an ad («📣 إعلان») on a reference ad: its frames and سجاد's reading of it, so the shots follow it
        ...(await adReferenceNote(project)),
      ].join("\n\n");
      const id = await addUserMessage(project.id, text);
      return { jobId: await queueReply(project, user, id) };
    }

    case "set_super": {
      busy();
      const on = Boolean(input.superDirector);
      if (superDirectorOn(versions) === on) return { jobId: null };
      await insertSetup(project.id, versions, on);
      const { count } = await db().from("film_messages").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("stage", STAGE);
      if (!count) return { jobId: null };
      // Told to the director with the next message; the understanding's approval carries the skill if it comes later
      const understood = versions.some((v) => v.kind === "dir_understanding" && v.status === "approved");
      await addUserMessage(
        project.id,
        on
          ? understood
            ? `فعّلت «المخرج الخارق» من الحين. هذي المهارة:\n\n${SUPER_DIRECTOR}`
            : "فعّلت «المخرج الخارق». بيوصلك مع اعتماد الفهم."
          : "ألغيت «المخرج الخارق» من الحين: تخطَّه، واكتب البرومبتات القادمة كبرومبت إنجليزي واحد كامل.",
      );
      return { jobId: null };
    }

    case "approve": {
      busy();
      const v = versions.find((x) => x.id === input.versionId);
      if (!v || v.status !== "awaiting_approval" || latest(versions, v.kind, v.ref_key)?.id !== v.id) {
        throw new UserError("«اعتمد» يعتمد آخر نسخة معروضة بس. حدّث الصفحة وجرّب.", 409);
      }
      if (v.kind === "dir_understanding") {
        await setApproved(v, versions);
        // With the Super Director on, the website sends the skill on the client's behalf
        const sent = await superAlreadySent(project.id);
        const id = await addUserMessage(project.id, superDirectorOn(versions) && !sent ? SUPER_DIRECTOR_MESSAGE(SUPER_DIRECTOR) : "اعتمد");
        return { jobId: await queueReply(project, user, id) };
      }
      if (v.kind === "dir_map") {
        await setApproved(v, versions);
        const id = await addUserMessage(project.id, "اعتمد");
        return { jobId: await queueReply(project, user, id) };
      }
      if (v.kind !== "dir_generation") throw new UserError("هذا العنصر ما يحتاج اعتماد.", 409);
      // Checked before approving, so an approved generation can always be sent from the generation page
      readyForVideo(v, await referenceLibrary(project.id));
      await setApproved(v, versions);
      const id = await addUserMessage(project.id, "اعتمد");
      return { jobId: await queueReply(project, user, id) };
    }

    case "answers": {
      busy();
      const v = versions.find((x) => x.id === input.versionId);
      if (!v || v.kind !== "dir_questions" || v.status !== "awaiting_approval") throw new UserError("هذي الأسئلة مو آخر نسخة.", 409);
      const qs = v.data.questions ?? [];
      const answers = input.answers.map((a) => String(a ?? "").trim().slice(0, 1500));
      if (answers.length !== qs.length || answers.some((a) => !a)) throw new UserError("جاوب على كل الأسئلة.", 400);
      await db().from("film_versions").update({ status: "approved", data: { ...v.data, answers } }).eq("id", v.id);
      const id = await addUserMessage(project.id, ["إجاباتي:", ...answers.map((a, i) => `${i + 1}. ${a}`)].join("\n"));
      return { jobId: await queueReply(project, user, id) };
    }

    case "revise": {
      busy();
      const text = String(input.text ?? "").trim();
      if (!text || text.length > 4000) throw new UserError("اكتب التعديل (٤٠٠٠ حرف كحد أقصى).", 400);
      const target = input.versionId ? versions.find((x) => x.id === input.versionId) : undefined;
      const prefix =
        input.mode === "direct" ? "توجيه / أمر جديد:\n" : target?.kind === "dir_generation" ? `تعديل على ${target.ref_key}:\n` : "تعديل:\n";
      const id = await addUserMessage(project.id, prefix + text);
      return { jobId: await queueReply(project, user, id) };
    }

    case "continue": {
      // The director answered with a note while generations of the approved map are still to come: carry on
      // (not counted as an edit)
      busy();
      const map = versions.filter((v) => v.kind === "dir_map" && v.status === "approved").at(-1)?.data.generation_map ?? [];
      const left = map.filter((g) => !versions.some((v) => v.kind === "dir_generation" && v.ref_key === g.id));
      if (!left.length) throw new UserError("كل التوليدات وصلت.", 409);
      const id = await addUserMessage(project.id, "اعتمد");
      return { jobId: await queueReply(project, user, id) };
    }

    case "retry": {
      if (convo?.status !== "failed") throw new UserError("ما فيه شي يحتاج إعادة.", 409);
      const { data: last } = await db()
        .from("film_messages")
        .select("id,role")
        .eq("project_id", project.id)
        .eq("stage", STAGE)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!last || last.role !== "user") throw new UserError("ما فيه شي يحتاج إعادة.", 409);
      return { jobId: await queueReply(project, user, last.id) };
    }

    case "generate_video": {
      const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === input.genId && x.status === "approved").at(-1);
      if (!v) throw new UserError("اعتمد هذا التوليد أول.", 409);
      const c = readChoice(input);
      const started = await startVideo(project, user, v, await referenceLibrary(project.id), c.resolution, c.ratio, c.seconds, c.model, c.useVoices, c.voiceSource, c.arabicInPrompt, c.look);
      return { jobId: null, warning: started.warning };
    }

    case "lipsync": {
      // «👄 طابق الشفايف» was removed from the film maker (the owner's order, 24 October 2026): ElevenLabs voices only
      throw new UserError("مطابقة الشفايف انشالت من المشهد السينمائي.", 410);
    }

    case "range_edit_urls": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a?.storage_path) throw new UserError("ما لقينا الفيديو.", 404);
      const up = await rangeEditUploads(project, a.id, Number(input.pieces), Array.isArray(input.pictures) ? input.pictures.map(String) : []);
      return { jobId: null, uploads: up };
    }

    case "range_edit": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a) throw new UserError("ما لقينا الفيديو.", 404);
      const { count } = await db().from("film_jobs").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("operation", VIDEO_OP).eq("status", "running");
      if ((count ?? 0) >= MAX_VIDEOS_AT_ONCE) throw new UserError(`فيه ${MAX_VIDEOS_AT_ONCE} فيديوهات تتولد الحين، انتظر واحد يخلص.`, 409);
      // like «كمّل المقطع», it starts from the generation itself: its approved references (sheets) go with every piece
      const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === a.ref_key && x.status === "approved").at(-1);
      let sheets: string[] = [];
      if (v) {
        try {
          sheets = videoRefs(v, await referenceLibrary(project.id), "happy-wan").refs.map((r) => r.storage_path!).filter(Boolean);
        } catch {
          // a reference no longer in the library: the pieces go without the sheets
        }
      }
      await startRangeEdit(project, user, a, { videoSec: Number(input.videoSec), keepSound: input.keepSound, edits: input.edits }, sheets);
      return { jobId: null };
    }

    case "range_edit_splice_url": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a) throw new UserError("ما لقينا الفيديو.", 404);
      return { jobId: null, upload: await rangeEditSpliceUrl(project, a) };
    }

    case "range_edit_splice_done": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a) throw new UserError("ما لقينا الفيديو.", 404);
      await rangeEditSpliceDone(project, a, String(input.path ?? ""), input.failed ? String(input.failed) : undefined);
      return { jobId: null };
    }

    case "montage_note": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a) throw new UserError("ما لقينا الفيديو.", 404);
      const text = String(input.text ?? "").trim().slice(0, 1000);
      await db().from("film_assets").update({ meta: { ...(a.meta ?? {}), montage_note: text || undefined } }).eq("id", a.id);
      return { jobId: null };
    }

    case "upload_video_url": {
      // «ارفع الفيديو المعدّل»: the person's own edit of this generation (after «التعديل الذكي» or their own program)
      const ext = ({ "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" } as Record<string, string>)[String(input.mime)];
      if (!ext || !/^GEN-\d{2,3}$/.test(String(input.genId))) throw new UserError("فيديو MP4 أو MOV أو WEBM فقط.", 400);
      const path = `${projectDir(project)}/director/edited-${input.genId}-${Date.now()}.${ext}`;
      const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(path);
      if (error) throw error;
      return { jobId: null, upload: { path: data.path, token: data.token } };
    }

    case "upload_video_confirm": {
      const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === input.genId && x.status === "approved").at(-1);
      if (!v) throw new UserError("اعتمد هذا التوليد أول.", 409);
      const dir = `${projectDir(project)}/director`;
      const path = String(input.path ?? "");
      if (!path.startsWith(`${dir}/edited-${input.genId}-`) || path.includes("..")) throw new UserError("ملف غير صحيح.", 400);
      const name = path.slice(dir.length + 1);
      const { data: list } = await storage.from(FILM_BUCKET).list(dir, { search: name });
      const file = list?.find((f) => f.name === name);
      const size = Number(file?.metadata?.size ?? 0);
      if (!file || size <= 0 || size > 2 * 1024 * 1024 * 1024) throw new UserError("ما وصل الفيديو أو حجمه أكبر من ٢ جيجا.", 400);
      const pieces = (Array.isArray(input.pieces) ? input.pieces : [])
        .filter((x) => x && Number.isFinite(Number(x.from)) && Number.isFinite(Number(x.to)))
        .slice(0, 12)
        .map((x) => ({ from: Number(x.from), to: Number(x.to), mode: x.mode === "whole" ? ("whole" as const) : ("parts" as const), note: String(x.note ?? "").slice(0, 300) }));
      const videos = await directorVideos(project.id);
      const older = videos.filter((x) => x.ref_key === input.genId && x.status === "approved").map((x) => x.id);
      if (older.length) await db().from("film_assets").update({ status: "rejected" }).in("id", older);
      const { error } = await db().from("film_assets").insert({
        project_id: project.id, kind: "video", ref_key: input.genId, version_id: v.id, storage_path: path, file_name: name,
        mime: String(file.metadata?.mimetype ?? "video/mp4"), bytes: size, status: "approved", meta: { uploaded: true, edited: true, ...(input.by === "haidara" ? { by: "haidara", pieces } : {}) },
      });
      if (error) throw error;
      // the loop closes at سجاد: حيدرا ماكس approved the edits and the version goes into its place, the changed seconds named
      await tellSajjad(
        project.id,
        input.by === "haidara"
          ? `حيدرا ماكس اعتمد التعديل الذكي على ${input.genId} وأرسل النسخة المعتمدة؛ وضعتها مكان القديمة. اللي تغيّر: ${pieces.length ? pieces.map((x) => `${x.from.toFixed(1)}–${x.to.toFixed(1)} ث (${x.mode === "whole" ? "كامل" : "جزء"})${x.note ? `: ${x.note}` : ""}`).join(" · ") : "—"}.`
          : `${input.genId} رجع للفيلم بنسخة معدّلة رفعها الشخص بنفسه (مكان القديمة).`,
      );
      await maybeFinish(project, versions, await directorVideos(project.id));
      return { jobId: null };
    }

    // «الحوار من جهازي»: an MP3 or WAV of this shot's dialogue, recorded or made by the person wherever they like
    case "upload_voice_url":
    case "upload_voice_confirm":
    case "remove_voice_upload": {
      const genId = String(input.genId);
      if (!/^GEN-\d{2,3}$/.test(genId)) throw new UserError("ملف غير صحيح.", 400);
      if (input.action === "upload_voice_url") return { jobId: null, upload: await trackUploadUrl(project, genId, input.mime) };
      if (input.action === "remove_voice_upload") {
        await dropTrack(project.id, genId);
        return { jobId: null };
      }
      const seconds = await confirmTrack(project, genId, input.path);
      await tellSajjad(project.id, `${genId}: رفع الشخص حوار المقطع من جهازه (${seconds ? `${seconds} ث` : "ملف صوت"}) بدل تصنيعه هنا.`);
      return { jobId: null };
    }

    case "video_feedback": {
      // After a video: the client's notes go to the director, who answers with his understanding as options first
      busy();
      const text = String(input.text ?? "").trim();
      if (!text || text.length > 4000) throw new UserError("اكتب تعديلاتك (٤٠٠٠ حرف كحد أقصى).", 400);
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a || !["generated", "approved", "rejected"].includes(a.status)) throw new UserError("ما لقينا الفيديو.", 404);
      const id = await addUserMessage(project.id, `ملاحظاتي على فيديو ${a.ref_key} بعد توليده:\n${text}`);
      return { jobId: await queueReply(project, user, id) };
    }

    case "approve_and_generate": {
      // The revised generation after video notes: one click approves it and makes the video again
      busy();
      const v = versions.find((x) => x.id === input.versionId);
      if (!v || v.kind !== "dir_generation" || v.status !== "awaiting_approval" || latest(versions, v.kind, v.ref_key)?.id !== v.id) {
        throw new UserError("هذي مو آخر نسخة. حدّث الصفحة وجرّب.", 409);
      }
      const lib = await referenceLibrary(project.id);
      readyForVideo(v, lib);
      await setApproved(v, versions);
      const c = readChoice(input);
      const started = await startVideo(project, user, { ...v, status: "approved" }, lib, c.resolution, c.ratio, c.seconds, c.model, c.useVoices, c.voiceSource, c.arabicInPrompt);
      const id = await addUserMessage(project.id, "اعتمد");
      return { jobId: await queueReply(project, user, id), warning: started.warning };
    }

    case "approve_video": {
      const videos = await directorVideos(project.id);
      const a = videos.find((x) => x.id === input.assetId);
      if (!a || a.status !== "generated") throw new UserError("هذا الفيديو ما ينعتمد.", 409);
      const older = videos.filter((x) => x.ref_key === a.ref_key && x.id !== a.id && x.status === "approved").map((x) => x.id);
      if (older.length) await db().from("film_assets").update({ status: "rejected" }).in("id", older);
      const { error } = await db().from("film_assets").update({ status: "approved" }).eq("id", a.id);
      if (error) throw error;
      await maybeFinish(project, versions, [...videos.filter((x) => x.id !== a.id), { ...a, status: "approved" }]);
      return { jobId: null };
    }

    case "finalize_video": {
      // Kling 4.5 «اعتمد بـ1080p»: the same shot of a 480p draft at full quality, as a new take of the same generation
      return { jobId: null, ...(await finalizeKlingDraft(project, user, String(input.assetId ?? ""))) };
    }

    case "unapprove_video": {
      // The client can always take an approval back, then generate another video or send another edit
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a || a.status !== "approved") throw new UserError("هذا الفيديو مو معتمد.", 409);
      const { error } = await db().from("film_assets").update({ status: "generated" }).eq("id", a.id);
      if (error) throw error;
      if (project.stage !== "director") await db().from("film_projects").update({ stage: "director" }).eq("id", project.id);
      return { jobId: null };
    }

    case "send_to_studio": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a || !["generated", "approved"].includes(a.status)) throw new UserError("ما لقينا الفيديو.", 404);
      const v = versions.find((x) => x.id === a.version_id) ?? versions.filter((x) => x.kind === "dir_generation" && x.ref_key === a.ref_key && x.status === "approved").at(-1);
      if (!v) throw new UserError("ما لقينا توليد هذا الفيديو.", 404);
      const lib = await referenceLibrary(project.id);
      let refs: FilmAsset[] = [];
      try {
        refs = videoRefs(v, lib).refs;
      } catch {
        refs = [];
      }
      const m = (a.meta ?? {}) as Record<string, unknown>;
      const studioJobId = await filmVideoToStudio(project, user, a, {
        prompt: videoPrompt(v.data.prompt ?? ""),
        refs,
        model: String(m.model ?? v.data.video_model ?? "seedance-2.5"),
        durationSec: Number(m.durationSec ?? v.data.duration_sec ?? 10),
        ratio: String(m.ratio ?? v.data.ratio ?? "16:9"),
        resolution: String(m.resolution ?? "480p"),
        audio: Boolean(m.generateAudio ?? v.data.generate_audio ?? true),
      });
      return { jobId: null, studioJobId };
    }

    case "use_studio_video": {
      // A video made (or edited) in the video section becomes this generation's approved video
      const v = versions.filter((x) => x.kind === "dir_generation" && x.ref_key === input.genId && x.status === "approved").at(-1);
      if (!v) throw new UserError("اعتمد هذا التوليد أول.", 409);
      const assetId = await studioVideoToFilm(project, user, input.genId, v.id, String(input.jobId ?? ""));
      // what was changed goes to سجاد
      const { data: made } = await db().from("jawad_jobs").select("inputs").eq("id", String(input.jobId ?? "")).maybeSingle();
      const edit = (made?.inputs as { edit?: { mode?: string; notes?: string; ranges?: { from: number; to: number; note: string }[] } } | undefined)?.edit;
      await tellSajjad(
        project.id,
        edit
          ? `${input.genId} رجع للفيلم بعد «التعديل الذكي» (${edit.mode === "parts" ? "جزء منه انصنع من جديد" : "انصنع كامل من جديد"}). المطلوب كان: ${[edit.notes, ...(edit.ranges ?? []).map((r) => `${r.from}–${r.to} ث: ${r.note}`)].filter(Boolean).join(" · ") || "—"}`
          : `${input.genId} صار فيديو جديد مصنوع في قسم الفيديو بدل القديم.`,
      );
      const videos = await directorVideos(project.id);
      const older = videos.filter((x) => x.ref_key === input.genId && x.id !== assetId && x.status === "approved").map((x) => x.id);
      if (older.length) await db().from("film_assets").update({ status: "rejected" }).in("id", older);
      await db().from("film_assets").update({ status: "approved" }).eq("id", assetId);
      await maybeFinish(project, versions, (await directorVideos(project.id)));
      return { jobId: null };
    }

    case "reject_video": {
      const a = (await directorVideos(project.id)).find((x) => x.id === input.assetId);
      if (!a) throw new UserError("ما لقينا الفيديو.", 404);
      await db().from("film_assets").update({ status: "rejected" }).eq("id", a.id);
      return { jobId: null };
    }
  }
}

async function insertSetup(projectId: string, versions: DirectorVersion[], superDirector: boolean) {
  const prev = latest(versions, "dir_setup");
  const { error } = await db().from("film_versions").insert({
    project_id: projectId, stage: STAGE, kind: "dir_setup", ref_key: "", version: (prev?.version ?? 0) + 1, body: "",
    data: { superDirector }, status: "approved", approved_at: new Date().toISOString(), created_by: "user",
  });
  if (error) throw error;
  if (prev) await db().from("film_versions").update({ status: "superseded" }).eq("id", prev.id);
}

/** A line of the Super Director's skill: a message that holds it holds the skill. */
const SUPER_DIRECTOR_MARK = "# Seedance 2.0 — Universal Director";

async function superAlreadySent(projectId: string) {
  const { count } = await db()
    .from("film_messages")
    .select("id", { count: "exact", head: true })
    .eq("project_id", projectId)
    .eq("stage", STAGE)
    .eq("role", "user")
    .like("content", `%${SUPER_DIRECTOR_MARK}%`);
  return Boolean(count);
}

/** When every generation of the approved map has an approved video, the project moves on to the voices. */
async function maybeFinish(project: FilmProject, versions: DirectorVersion[], videos: FilmAsset[]) {
  const map = versions.filter((v) => v.kind === "dir_map" && v.status === "approved").at(-1)?.data.generation_map ?? [];
  if (!map.length || !map.every((g) => videos.some((a) => a.ref_key === g.id && a.status === "approved"))) return;
  if (project.stage === "director") await db().from("film_projects").update({ stage: "voices" }).eq("id", project.id);
}

/** The reference images of a generation, in <<<image_n>>> order. Throws if one is not in the library. */
function videoRefs(v: DirectorVersion, lib: Record<string, FilmAsset>, chosen?: VideoModel) {
  const names = (v.data.references ?? []).map((r) => (r.name.startsWith("@") ? r.name : `@${r.name}`).trim());
  const missing = names.filter((n) => !lib[n]);
  if (missing.length) throw new UserError(`مراجع غير موجودة في المكتبة: ${missing.join("، ")}. اطلب من المخرج يصححها.`, 409);
  const model = chosen ?? v.data.video_model ?? "seedance-2.5";
  const max = VIDEO_MODELS[model].maxImages;
  return { refs: names.slice(0, max).map((n) => lib[n]), dropped: names.slice(max), max, model };
}

/** «المراجع ممتلئة»: what is said when a generation has more references than the model takes. */
export const refsFullWarning = (o: { dropped: string[]; max: number; model: VideoModel }) =>
  o.dropped.length && o.max === 0
    ? `ℹ️ ${VIDEO_MODELS[o.model].label} ما يقبل صور مرجعية، فالشخصيات والأماكن تنوصف بالكلام في البرومبت بس (ما انرسل: ${o.dropped.join("، ")}). لو تبي الشكل يثبت من الشيتات اختر مولد ثاني.`
    : o.dropped.length ? `⚠️ المراجع ممتلئة: ${VIDEO_MODELS[o.model].label} يقبل ${o.max} صور مرجعية بس، فما انرسل: ${o.dropped.join("، ")}. اطلب من المخرج يقلّلها أو يدمجها لو تبيها كلها.` : undefined;

/** «الحوار من الصوت فقط»: every quoted line written in Arabic is replaced by a pointer to the attached dialogue audio. */
export function withoutSpokenArabic(prompt: string) {
  return prompt.replace(/"[^"\n]*"|“[^”\n]*”|«[^»\n]*»/gu, (q) => (ARABIC.test(q) ? "(the line spoken in the attached dialogue audio)" : q));
}

/** The prompt and references a generation sends to Seedance; throws a clear message if it cannot be sent. */
function readyForVideo(v: DirectorVersion, lib: Record<string, FilmAsset>, chosen?: VideoModel) {
  const prompt = videoPrompt(v.data.prompt ?? "");
  if (!prompt) throw new UserError("برومبت هذا التوليد فاضي.", 409);
  const r = videoRefs(v, lib, chosen);
  return { prompt, refs: r.refs, warning: refsFullWarning(r) };
}

/** Creates the video asset + paid job, and sends the generation to Seedance in the background. */
async function startVideo(project: FilmProject, user: User, v: DirectorVersion, lib: Record<string, FilmAsset>, resolution: VideoResolution, ratio?: string, seconds?: number, chosenModel?: VideoModel, useVoices = false, voiceSource: "make" | "upload" = "make", arabicInPrompt = true, look: LookPick = {}) {
  // the free trial covers Wan 3.0 only: a shot the person did not set on another model goes there
  const trialWan = !chosenModel && (await trialOnWan((await payerOf(project.id, user).catch(() => user)).id));
  const picked: VideoModel = chosenModel || (trialWan ? "wan-3.0" : v.data.video_model || project.video_model || "seedance-2.5");
  // Kling takes no reference sound: the shot is made silent of dialogue and the voices go on it in the edit
  if (useVoices && isKling(picked)) throw new UserError(`${VIDEO_MODELS[picked].label} ما يقبل صوت مرجعي؛ ولّده بدون الأصوات، وتنركب الأصوات عليه في المونتاج.`, 409);
  // «Seedance وجه واقعي» is off for the whole site: the film goes on with Seedance 2.5
  const model: VideoModel = picked === "seedance-real-face" && REALFACE_OFF ? "seedance-2.5" : picked;
  // the dialogue from the voices only: the quoted Arabic lines leave the prompt (checked before the language rule)
  const own = !arabicInPrompt && useVoices ? { ...v, data: { ...v.data, prompt: withoutSpokenArabic(videoPrompt(v.data.prompt ?? "")) } } : v;
  const ready = readyForVideo(own, lib, model);
  // (MAGI-2.5 makes 1080p only)
  resolution = onlyResolution(model) ?? resolution;
  let refs = [...ready.refs];
  let prompt = ready.prompt + lookLine(look);
  const size = promptSize(model);
  // «📐 صورة التموضع» of this generation goes with it: in the place of a place's board the director named, else last
  const board = approvedImages(await sheetAssets(project.id))[blockingKey(v.ref_key)];
  if (board?.storage_path) {
    const at = refs.findIndex((a) => isBlockingKey(a.ref_key));
    if (at >= 0) refs[at] = board;
    else if (refs.length < VIDEO_MODELS[model].maxImages) refs.push(board);
    const n = refs.indexOf(board);
    if (n >= 0) prompt += boardPromptNote(n + 1);
  }
  let durationSec = Math.min(seconds ?? clampVideoSeconds(v.data.duration_sec ?? 10), VIDEO_MODELS[model].maxSeconds);
  if (model === "magi-2.5") durationSec = Math.max(MAGI_MIN_S, Math.round(durationSec));
  // The spoken lines, made first, ride along as reference audio; the video is at least as long as they are
  let voiceTrack: string | null = null;
  if (useVoices) {
    const t = voiceSource === "upload" ? await uploadedVoiceTrack(project, v.ref_key, model) : await buildVoiceTrack(project, v.ref_key, model);
    voiceTrack = t.path;
    prompt += model === "pixverse-v7" && size(prompt + voiceTrackNote(t)) > PROMPT_LIMIT[model] ? VOICE_TRACK_SHORT : voiceTrackNote(t);
    durationSec = Math.min(VIDEO_MODELS[model].maxSeconds, Math.max(durationSec, Math.ceil(t.seconds) + 1));
  }
  // «📣 إعلان» on Wan 3.0 or HappyWan: the reference ad's own video goes with the generation, to be recreated shot for shot; its
  // seconds are charged like the video's own (fal's price), so they are in the reservation and the final cost
  const adVideo = isFalWan(model) && projectKind(project) === "ad" ? await adReferenceVideo(project.id) : null;
  // «📐 تخطيط الفيديو»: the generation's recorded plan goes as reference video 1 for its camera, cuts and blocking only
  // («Seedance وجه واقعي» takes no video); an ad's reference ad comes first when there is one
  const planVideo = !adVideo && model !== "seedance-real-face" && !isKling(model) ? await planVideoOf(project.id, v.ref_key) : null;
  if (planVideo) {
    const no = planBlock({ model, mode: "refs" }, planVideo.seconds);
    if (no) throw new UserError(`${no} أو شيل التخطيط من صفحة المخرج.`, 409);
  }
  // (Seedance publishes no hard limit: a long prompt of the director's still takes the site's own lines)
  const room = isFalWan(model) || model === "magi-2.5" ? PROMPT_LIMIT[model] : Math.max(PROMPT_LIMIT[model], prompt.length + 3000);
  const drawn = isAnimeProject(project);
  // «🎨 مراجع الستايل»: the project's own style pictures go first, and say so (Kling 4.5 takes no pictures)
  const styled = await addStyleRefs(project.id, { prompt, refs, model, max: VIDEO_MODELS[model].maxImages, room: room - (planVideo ? PLAN_GENERAL_NOTE_SHORT.length : 0), size, drawn });
  prompt = styled.prompt;
  refs = styled.refs;
  if (planVideo) {
    const at = (id: string) => refs.findIndex((a) => a.ref_key === id) + 1;
    const noted = withPlanNote(prompt, { plan: planVideo.plan, legend: planVideo.legend, room, size, aspect: aspectOf(ratio || v.data.ratio), drawn, label: (a) => (at(a.id) ? `<<<image_${at(a.id)}>>>` : undefined) });
    if (noted.over && (model === "pixverse-v7" || model === "magi-2.5")) throw new UserError(`البرومبت طويل على ${VIDEO_MODELS[model].label} مع التخطيط؛ اطلب من المخرج يقصّره، أو اختر HappyWan.`, 409);
    prompt = noted.prompt;
  }
  if (model === "magi-2.5" && size(prompt) > PROMPT_LIMIT[model]) throw new UserError(`البرومبت طويل على ${VIDEO_MODELS[model].label} (${size(prompt)} حرف، والحد ${PROMPT_LIMIT[model]})؛ اطلب من المخرج يقصّره.`, 409);
  const warning = [ready.warning, styled.warning].filter(Boolean).join(" ") || undefined;
  const refVideo = adVideo ?? planVideo;
  // «لامحدود» everywhere: the payer's pass for this video model puts the video on its quality, so it is free
  if (!refVideo) {
    const passPayer = await payerOf(project.id, user).catch(() => user);
    const fit = await passFit(passPayer.id, generatorOfFilmModel(model), { resolution, duration: durationSec, ...(model === "seedance-real-face" ? { version: "2.5" } : {}) }, undefined, "film").catch(() => null);
    if (fit?.resolution) resolution = fit.resolution as VideoResolution;
  }
  // a code that allows only some Seedance 2.0 generations (the owner's «الأكواد»): checked before anything is made
  if (model === "seedance-2.0" && !isAdmin(user.email)) await requireSeedanceRoom(user);
  const { count } = await db().from("film_jobs").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("operation", VIDEO_OP).eq("status", "running");
  if ((count ?? 0) >= MAX_VIDEOS_AT_ONCE) throw new UserError(`فيه ${MAX_VIDEOS_AT_ONCE} فيديوهات تتولد الحين، انتظر واحد يخلص.`, 409);
  const meta = { model, durationSec, resolution, ratio: ratio || v.data.ratio || "16:9", generateAudio: model === "kling-4.5" ? false : v.data.generate_audio ?? true, ...(voiceTrack ? { voiceTrack } : {}), ...(refVideo ? { refVideo: refVideo.path, refVideoSec: refVideo.seconds, ...(planVideo ? { refVideoKind: "plan" as const } : {}) } : {}) };
  const { data: asset, error } = await db()
    .from("film_assets")
    .insert({ project_id: project.id, kind: "video", ref_key: v.ref_key, version_id: v.id, status: "generating", meta })
    .select()
    .single();
  if (error) throw error;
  const { job, holdMs } = await startJob({
    projectId: project.id,
    user,
    service: "seedance",
    operation: VIDEO_OP,
    idempotencyKey: `video:${asset.id}`,
    estimateUsd: videoCostUsd(model, resolution, durationSec, refVideo?.seconds),
    units: durationSec,
    unit: "seconds",
    assetId: asset.id,
    // «لامحدود»: the same video in the studio's terms (a reference ad's extra video is not part of a pass)
    ...(refVideo ? {} : { unlimited: { generatorId: generatorOfFilmModel(model), settings: { resolution, duration: durationSec, ...(model === "seedance-real-face" ? { version: "2.5" } : {}) }, hold: true } }),
  }).catch(async (e) => {
    await db().from("film_assets").delete().eq("id", asset.id);
    throw e;
  });
  after(() => countUse(project.user_id, "film.video_started"));
  // «لامحدود» after the fast balance: free, but it waits its turn (sendHeldFilmVideos sends it: the page's polling or the minute cron)
  if (holdMs && holdMs > 0) {
    const until = new Date(Date.now() + holdMs).toISOString();
    await db().from("film_assets").update({ meta: { ...meta, held: { until, prompt, refIds: refs.map((r) => r.id) } } }).eq("id", asset.id);
    return { warning, held: until };
  }
  after(() => submitVideo(project, job.id, asset.id, { prompt, refs, ...meta, voiceTrack }));
  return { warning };
}

/** A Kling 4.5 draft can be finished at 1080p for 14 days (fal keeps its draft id that long; an hour is kept spare). */
export const klingDraftOpen = (a: Pick<FilmAsset, "kind" | "status" | "created_at" | "meta">, now = Date.now()) => {
  const m = (a.meta ?? {}) as { model?: string; resolution?: string; draftId?: string };
  return a.kind === "video" && ["generated", "approved"].includes(a.status) && m.model === "kling-4.5" && m.resolution === "480p" && typeof m.draftId === "string" && now - new Date(a.created_at).getTime() < K45_DRAFT_DAYS * 86_400_000 - 3_600_000;
};

/** «اعتمد بـ1080p»: a new take of the same generation, made by fal from the draft's own id (no prompt, no pictures). `o`: at
 *  «سعر الدورة», and held to the price the page showed («ستوديو الأنمي» only). */
export async function finalizeKlingDraft(project: FilmProject, user: User, assetId: string, o: Pick<StartJobInput, "course" | "check"> = {}) {
  const { data } = await db().from("film_assets").select("*").eq("id", assetId).eq("project_id", project.id).maybeSingle();
  const a = data as FilmAsset | null;
  if (!a || !klingDraftOpen(a)) throw new UserError("هذا الفيديو مو مسودة Kling 4.5 بدقة 480p، أو انتهت مدتها (١٤ يوم).", 409);
  const m = a.meta as { durationSec?: number; ratio?: string; draftId: string; sheetMs?: number; scenes?: string[]; sceneSec?: number[]; anime?: boolean };
  const durationSec = Math.max(3, Math.min(45, Math.round(m.durationSec ?? 5)));
  const { count } = await db().from("film_jobs").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("operation", VIDEO_OP).eq("status", "running");
  if ((count ?? 0) >= MAX_VIDEOS_AT_ONCE) throw new UserError(`فيه ${MAX_VIDEOS_AT_ONCE} فيديوهات تتولد الحين، انتظر واحد يخلص.`, 409);
  const meta = { model: "kling-4.5" as VideoModel, durationSec, resolution: "1080p" as VideoResolution, ratio: m.ratio || "16:9", generateAudio: false, finalOf: a.id, ...(m.anime ? { anime: true } : {}), ...(m.sheetMs ? { sheetMs: m.sheetMs } : {}), ...(Array.isArray(m.scenes) ? { scenes: m.scenes, sceneSec: m.sceneSec } : {}) };
  const { data: asset, error } = await db().from("film_assets").insert({ project_id: project.id, kind: "video", ref_key: a.ref_key, version_id: a.version_id, status: "generating", meta }).select().single();
  if (error) throw error;
  const { job } = await startJob({
    projectId: project.id,
    user,
    service: "seedance",
    operation: VIDEO_OP,
    idempotencyKey: `video:${asset.id}`,
    estimateUsd: videoCostUsd("kling-4.5", "1080p", durationSec),
    units: durationSec,
    unit: "seconds",
    assetId: asset.id,
    ...o,
  }).catch(async (e) => {
    await db().from("film_assets").delete().eq("id", asset.id);
    throw e;
  });
  after(() => submitVideo(project, job.id, asset.id, { prompt: "", refs: [], ...meta, draftId: m.draftId }));
  return { warning: undefined as string | undefined };
}

/**
 * «لامحدود»: sends the film videos whose slow wait is over (one project's, or everyone's from the minute cron). Each is claimed by
 * taking its «held» mark off first, so it is sent once.
 */
export async function sendHeldFilmVideos(projectId?: string, limit = 20) {
  let q = db().from("film_assets").select("id, project_id, meta").eq("kind", "video").eq("status", "generating").not("meta->held", "is", null).lte("meta->held->>until", new Date().toISOString()).limit(limit);
  if (projectId) q = q.eq("project_id", projectId);
  const { data } = await q;
  for (const a of (data ?? []) as { id: string; project_id: string; meta: Record<string, unknown> & { held?: { until: string; prompt: string; refIds: string[] } } }[]) {
    const held = a.meta.held;
    if (!held) continue;
    const { held: _drop, ...rest } = a.meta;
    void _drop;
    const { data: claimed } = await db().from("film_assets").update({ meta: rest }).eq("id", a.id).not("meta->held", "is", null).select("id");
    if (!claimed?.length) continue;
    const [{ data: project }, { data: job }, { data: refRows }] = await Promise.all([
      db().from("film_projects").select("*").eq("id", a.project_id).maybeSingle(),
      db().from("film_jobs").select("id").eq("asset_id", a.id).eq("operation", VIDEO_OP).eq("status", "running").maybeSingle(),
      held.refIds.length ? db().from("film_assets").select("*").in("id", held.refIds) : Promise.resolve({ data: [] as FilmAsset[] }),
    ]);
    if (!project || !job) continue;
    // its generation time starts now (the stale check counts from here, not from the wait)
    await db().from("film_jobs").update({ started_at: new Date().toISOString() }).eq("id", job.id);
    const byId = new Map(((refRows ?? []) as FilmAsset[]).map((r) => [r.id, r]));
    const refs = held.refIds.map((id) => byId.get(id)).filter(Boolean) as FilmAsset[];
    const m = rest as { model: VideoModel; durationSec: number; resolution: VideoResolution; ratio: string; generateAudio: boolean; voiceTrack?: string | null; voiceTracks?: string[]; refVideo?: string; refVideoSec?: number; refVideoKind?: "plan"; castVideos?: string[]; frames?: boolean };
    await submitVideo(project as FilmProject, String(job.id), a.id, { prompt: held.prompt, refs, ...m }).catch((e) => console.error("film held send", a.id, e));
  }
}

/** Videos made at the same time in one project. */
export const MAX_VIDEOS_AT_ONCE = 10;

export async function submitVideo(
  project: FilmProject,
  jobId: string,
  assetId: string,
  o: { prompt: string; refs: FilmAsset[]; model: VideoModel; durationSec: number; resolution: VideoResolution; ratio: string; generateAudio: boolean; voiceTrack?: string | null; /** «ستوديو الأنمي»: the lines' finished voices, as the prompt numbers them */ voiceTracks?: string[]; refVideo?: string; refVideoSec?: number; refVideoKind?: "plan"; /** «ستوديو الأنمي»: the videos of the real people its characters are drawn from, after the plan's, as the prompt numbers them (their seconds are in refVideoSec) */ castVideos?: string[]; draftId?: string; /** «ستوديو الأنمي»: the pictures are the start frame and (if two) the end frame, not references */ frames?: boolean },
) {
  const client = db();
  try {
    const paths = o.refs.map((r) => r.storage_path!).filter(Boolean);
    const signed = paths.length ? (await storage.from(FILM_BUCKET).createSignedUrls(paths, 7200)).data ?? [] : [];
    const imageUrls = signed.map((s) => s.signedUrl).filter(Boolean) as string[];
    const track = o.voiceTrack ? (await storage.from(FILM_BUCKET).createSignedUrl(o.voiceTrack, 7200)).data?.signedUrl : null;
    // (each is named in the prompt by its place: one that cannot be signed stops the generation, never made and charged without it)
    const voices = o.voiceTracks?.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(o.voiceTracks, 7200)).data ?? []) : [];
    const spoken = (o.voiceTracks ?? []).map((p) => voices.find((v) => v.path === p)?.signedUrl);
    if (spoken.some((u) => !u)) throw new Error("أصوات الحوار ما انقرت؛ ما انرسل التوليد.");
    // the reference ad's video: if it cannot be signed the generation stops (never made and charged without it)
    const refVideo = o.refVideo ? (await storage.from(FILM_BUCKET).createSignedUrl(o.refVideo, 7200)).data?.signedUrl : null;
    if (o.refVideo && !refVideo) throw new Error(o.refVideoKind === "plan" ? "تسجيل تخطيط الفيديو ما انقرا؛ ما انرسل التوليد." : "فيديو الإعلان المرجعي ما انقرا؛ ما انرسل التوليد.");
    const people = o.castVideos?.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(o.castVideos, 7200)).data ?? []) : [];
    const cast = (o.castVideos ?? []).map((p) => people.find((v) => v.path === p)?.signedUrl);
    if (cast.some((u) => !u)) throw new Error("فيديو الشخص ما انقرا؛ ما انرسل التوليد.");
    const taskId = await createVideoTask({ model: o.model, prompt: o.prompt, imageUrls, audioUrls: track ? [track] : (spoken as string[]), videoUrls: [...(refVideo ? [refVideo] : []), ...(cast as string[])], videoKind: o.refVideoKind === "plan" ? "plan" : refVideo ? "ad" : "person", durationSec: o.durationSec, resolution: o.resolution, ratio: o.ratio, generateAudio: o.generateAudio, ...(o.draftId ? { draftId: o.draftId } : {}), ...(o.frames ? { frames: true } : {}) });
    await client.from("film_jobs").update({ provider_task_id: taskId }).eq("id", jobId);
    // Keep watching for a while; the page's polling (checkVideos) finishes the rest
    const until = Date.now() + WATCH_MS;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 10_000));
      const task = await getVideoTask(taskId);
      if (["succeeded", "failed", "cancelled", "expired"].includes(task.status)) {
        await finishVideo(project, jobId, assetId, o, task);
        return;
      }
    }
  } catch (err) {
    console.error("film video failed", err);
    // a provider's refusal says why in Arabic, with its own reply after it (so a failure can be told apart)
    const why = err instanceof ProviderError ? `${err.userMessage} (${err.detail.replace(/https?:\/\/\S+/g, "…")})` : String(err instanceof Error ? err.message : err);
    await client.from("film_assets").update({ status: "failed", error: maskPlatformFault(why.slice(0, 300)) }).eq("id", assetId);
    await failJob(jobId, err);
  }
}

/** Copies a finished video to our storage at once (the provider's link lasts 24 hours) and settles its cost. */
async function finishVideo(
  project: FilmProject,
  jobId: string,
  assetId: string,
  { model, durationSec, resolution, refVideoSec }: { model: VideoModel; durationSec: number; resolution: VideoResolution; refVideoSec?: number },
  task: VideoTask,
) {
  const client = db();
  // Only one request finishes a job: the first one to mark it
  const { data: claimed } = await client.from("film_jobs").update({ error: "saving" }).eq("id", jobId).eq("status", "running").is("error", null).select("id");
  if (!claimed?.length) return;
  try {
    if (task.status !== "succeeded" || !task.videoUrl) throw new Error(task.error ?? `Seedance: ${task.status}`);
    const res = await fetch(task.videoUrl);
    if (!res.ok) throw new Error(`video download ${res.status}`);
    const file = Buffer.from(await res.arrayBuffer());
    const path = `${projectDir(project)}/director/${assetId}.mp4`;
    const up = await storage.from(FILM_BUCKET).upload(path, file, { contentType: "video/mp4", upsert: true });
    if (up.error) throw up.error;
    await client.from("film_assets").update({ status: "generated", storage_path: path, mime: "video/mp4", bytes: file.length, error: null }).eq("id", assetId);
    // Kling 4.5's 480p draft: its id is kept for «اعتمد بـ1080p»
    if (task.draftId) {
      const { data: cur } = await client.from("film_assets").select("meta").eq("id", assetId).single();
      await client.from("film_assets").update({ meta: { ...((cur?.meta ?? {}) as Record<string, unknown>), draftId: task.draftId } }).eq("id", assetId);
    }
    // The real token count when the provider reports it, otherwise the estimate
    // ModelArk's tokens already count a reference video's seconds (its price is per token of the input video and the output)
    const cost = task.tokens ? videoUsd(model, resolution, task.tokens) : videoCostUsd(model, resolution, durationSec, refVideoSec);
    await succeedJob(jobId, { costUsd: cost, ...(task.paidPerSecond ? { paidUsd: Number((task.paidPerSecond * durationSec).toFixed(4)) } : {}), units: task.tokens ?? durationSec });
    await countUse(project.user_id, "film.video_ok");
  } catch (err) {
    console.error("film video finish failed", err);
    await client.from("film_assets").update({ status: "failed", error: maskPlatformFault(String(err instanceof Error ? err.message : err).slice(0, 300)) }).eq("id", assetId);
    await failJob(jobId, err);
  }
}

/**
 * Generated videos are kept VIDEO_KEEP_DAYS days (free storage is small); older files are removed and the
 * client is told so. The record stays, so the page can say which videos were removed.
 */
export async function purgeOldVideos(project: FilmProject) {
  const cutoff = new Date(Date.now() - VIDEO_KEEP_DAYS * 86_400_000).toISOString();
  const { data } = await db()
    .from("film_assets")
    .select("id,storage_path,meta")
    .eq("project_id", project.id)
    .eq("kind", "video")
    // «المشهد الناجح» is kept: it is the film's finished scene, not a take
    // (and «✨ لمسات الإعلان»'s final video, the ad itself)
    .not("ref_key", "in", '("SCENE","AD-FINAL")')
    .not("storage_path", "is", null)
    .lt("created_at", cutoff);
  const found = (data ?? []) as Pick<FilmAsset, "id" | "storage_path" | "meta">[];
  // a video still used in an edit of «حيدرة كت» stays until that edit's own clean-up (3 days after its export)
  const inEdit = await filmPathsInUse(found.map((a) => a.storage_path!)).catch(() => new Set<string>());
  const old = found.filter((a) => !inEdit.has(a.storage_path!));
  if (!old.length) return;
  const { error } = await storage.from(FILM_BUCKET).remove(old.map((a) => a.storage_path!));
  if (error) return console.error("video purge failed", error);
  for (const a of old) {
    await db().from("film_assets").update({ storage_path: null, meta: { ...a.meta, removed_at: new Date().toISOString() } }).eq("id", a.id);
  }
}

/** Running videos: finished ones are saved, stale ones given up. Called by the page and its polling. */
export async function checkVideos(project: FilmProject) {
  // «لامحدود»: a slow video whose wait is over goes now
  await sendHeldFilmVideos(project.id).catch((e) => console.error("film held", e));
  const { data } = await db().from("film_jobs").select("*").eq("project_id", project.id).eq("operation", VIDEO_OP).eq("status", "running");
  const jobs = (data ?? []) as FilmJob[];
  let running = 0;
  // «✂️ عدّل قطعة»: its pieces are followed on their own (several HappyWan requests in one job)
  const edits = await checkRangeEdits(project, jobs.filter((j) => Date.now() - new Date(j.started_at ?? j.created_at).getTime() <= VIDEO_STALE_MS)).catch(() => new Set<string>());
  for (const j of jobs) {
    if (Date.now() - new Date(j.started_at ?? j.created_at).getTime() > VIDEO_STALE_MS) {
      await failJob(j.id, "انتهى وقت التوليد قبل ما يكمل");
      if (j.asset_id) await db().from("film_assets").update({ status: "failed", error: "انتهى وقت التوليد" }).eq("id", j.asset_id);
      continue;
    }
    if (edits.has(j.id)) {
      const { data: still } = await db().from("film_jobs").select("status").eq("id", j.id).maybeSingle();
      if (still?.status === "running") running++;
      continue;
    }
    if (j.provider_task_id && j.asset_id && !j.error) {
      const task = await getVideoTask(j.provider_task_id).catch(() => null);
      if (task && ["succeeded", "failed", "cancelled", "expired"].includes(task.status)) {
        const { data: a } = await db().from("film_assets").select("meta").eq("id", j.asset_id).single();
        const meta = (a?.meta ?? {}) as { model?: VideoModel; durationSec?: number; resolution?: VideoResolution; refVideoSec?: number };
        await finishVideo(project, j.id, j.asset_id, { model: meta.model ?? "seedance-2.5", durationSec: meta.durationSec ?? 10, resolution: meta.resolution ?? DEFAULT_VIDEO_RESOLUTION, refVideoSec: meta.refVideoSec }, task);
        continue;
      }
    }
    running++;
  }
  // the lip-syncs of takes («👄 طابق الشفايف») are checked with the videos
  return running + (await checkLipsyncs(project).catch(() => 0));
}

const KIND_FOR = (r: Reply): DirectorKind => {
  if (r.stage === 2) return "dir_understanding";
  if (r.questions?.length) return "dir_questions";
  if (r.stage === 6 && r.generation_map?.length) return "dir_map";
  if (r.gen_id && r.prompt) return "dir_generation";
  return "dir_note";
};

/** A turn's words, for the skill picker (pictures left out). */
const turnText = (t: { content: unknown }): string =>
  typeof t.content === "string" ? t.content : Array.isArray(t.content) ? t.content.map((p: { type?: string; text?: string }) => (p?.type === "text" ? p.text ?? "" : "")).join("\n") : "";

export async function runDirectorReply(projectId: string, jobId: string) {
  try {
    const versions = await directorVersions(projectId);
    // capped and trimmed (lib/film/conversation): the first message with its references is always read in full, the
    // Super Director's skill too (only its latest copy), earlier versions of a generation read as a stub
    const { turns, usd: handoffUsd } = await stageTurns(projectId, STAGE, { robot: "المخرج الذكي", pin: (c) => c.includes(SUPER_DIRECTOR_MARK), once: [SUPER_DIRECTOR, "(مهارة «المخرج الخارق»: نصها الكامل في رسالة لاحقة)"] });
    if (turns.at(-1)?.role !== "user") throw new Error("nothing to answer");
    const system = `${DIRECTOR_PROMPT}\n\n${DIRECTOR_APP_INTEGRATION(superDirectorOn(versions))}`;
    // an hour's cache: the director's replies are spaced by Seedance renders and the person watching them (often more than
    // 5 minutes), so on the 5-minute cache most replies wrote the whole conversation again (measured: 6 replies ≈ $2.10
    // cold vs ≈ $1.02 kept for an hour — the 2× write is paid once, every later reply reads)
    // «اختر رحلتك»: until his understanding is approved the director reads and restates; after it he plans and writes the shots
    const task = versions.some((v) => v.kind === "dir_understanding" && v.status === "approved") ? "director.shots" : "director.understanding";
    const { data: owner } = await db().from("film_projects").select("user_id,intake").eq("id", projectId).maybeSingle();
    const trialWan = await trialOnWan(owner?.user_id as string | undefined);
    // «ستوديو الأنمي»: every shot written as anime animation (any generator); per message, so the system stays cached
    // «قدرة المخرج الخارق»: while he plans and writes the shots, the skills this step needs ride with it (from the library)
    const skills = task === "director.shots" ? await pickFilmSkills(`Film director, writing the next step (generation map or one generation's analysis and Seedance/Kling/Wan/PixVerse video prompt).\n${turns.slice(-2).map(turnText).join("\n\n")}`) : { ids: [], usd: 0, tokens: 0 };
    const note = [trialWan ? TRIAL_WAN_NOTE : "", isAnimeProject(owner) ? ANIME_DIRECTOR_RULES : "", task === "director.shots" ? FILM_SECRETS_DIRECTOR : "", filmSkillsNote(skills.ids)].filter(Boolean).join("\n\n");
    const result = await forTask(task, () => callClaudeJson<Reply>({ system, turns, schema: DIRECTOR_SCHEMA, maxTokens: MAX_TOKENS, cacheTtl: "1h", ...(note ? { turnNote: note } : {}) }));
    logReplyTokens("director", projectId, result.usage);
    const r = result.data;
    const kind = KIND_FOR(r);
    // Questions about one generation (after video notes) belong to it, like the generation itself
    const ref = kind === "dir_generation" || (kind === "dir_questions" && r.gen_id) ? r.gen_id.trim() : "";

    const client = db();
    const same = versions.filter((v) => v.kind === kind && v.ref_key === ref);
    const old = same.filter((v) => v.status === "awaiting_approval" || v.status === "draft").map((v) => v.id);
    if (old.length) await client.from("film_versions").update({ status: "superseded" }).in("id", old);
    const isGen = kind === "dir_generation";
    const { error } = await client.from("film_versions").insert({
      project_id: projectId,
      stage: STAGE,
      kind,
      ref_key: ref,
      version: (same.at(-1)?.version ?? 0) + 1,
      body: r.content,
      data: {
        notes: r.notes,
        suggestion: r.suggestion?.trim() || undefined,
        questions: kind === "dir_questions" ? r.questions : undefined,
        generation_map: kind === "dir_map" ? r.generation_map : undefined,
        prompt: isGen ? r.prompt : undefined,
        references: isGen ? r.references : undefined,
        dialogue_ar: isGen && r.dialogue_ar?.length ? r.dialogue_ar : undefined,
        video_model: isGen ? r.video_model || (trialWan ? "wan-3.0" : "seedance-2.5") : undefined,
        duration_sec: isGen ? r.duration_sec : undefined,
        ratio: isGen ? r.ratio || "16:9" : undefined,
        generate_audio: isGen ? r.generate_audio : undefined,
        // what this reply cost (shown on its card, in coins)
        cost_usd: claudeCost(result.usage),
        // the reply's own job: a video made from this version that fails through our account gives it back (lib/prompt-refund)
        job_id: jobId,
        // its tokens by kind, so a cache hit or miss can be checked against the cost
        usage: replyTokens(result.usage),
      },
      // A note (e.g. "the generation set is complete") needs no approval
      status: kind === "dir_note" ? "approved" : "awaiting_approval",
      approved_at: kind === "dir_note" ? new Date().toISOString() : null,
      created_by: "assistant",
    });
    if (error) throw error;
    // The reply joins the conversation only once its deliverable is stored, so a failure stays retryable
    await client.from("film_messages").insert({ project_id: projectId, stage: STAGE, role: "assistant", content: result.raw });
    await succeedJob(jobId, { costUsd: claudeCost(result.usage) + handoffUsd + skills.usd, units: totalTokens(result.usage) + skills.tokens });
  } catch (err) {
    console.error("director reply failed", err);
    await failJob(jobId, err);
  }
}
