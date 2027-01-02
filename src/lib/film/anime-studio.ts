// «ستوديو الأنمي» on Higgsfield Anime Studio's path (config/film-anime-studio.ts): the project's state lives in
// film_projects.intake.anime (v 2); its pictures are film_assets images keyed by the element (CHR-01, CHR-01-V2…), drawn by
// the sheet maker's painter; its videos are film_assets videos keyed by the scene (EP1-SC01…), made by the director's
// engine (so Kling 4.5's «اعتمد بـ1080p», the polling and «لامحدود» all work as they do for a film). Server only.

import { createHash, randomUUID } from "node:crypto";
import { after } from "next/server";
import sharp from "sharp";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { isUuid } from "@/lib/jawad/server/uploads";
import { JAWAD_BUCKET } from "@/lib/jawad/server/runtime";
import { callClaudeJson, callClaudeSearch, claudeCost, totalTokens, type ClaudePart } from "./anthropic";
import { filmSkillsNote, pickFilmSkills } from "./skill-picker";
import { FILM_SECRETS_DIRECTOR } from "@config/film-secrets";
import { forTask } from "./claude-model";
import { SCREENWRITER_PROMPT } from "@config/film-prompts/screenwriter";
import { IMAGE_ESTIMATE_USD } from "./images";
import { startImage } from "./sheets";
import { finalizeKlingDraft, klingDraftOpen, MAX_VIDEOS_AT_ONCE, submitVideo, VIDEO_OP } from "./director";
import { confirmPlanVideo, dropPlan, makePlan, NEW_PLAN_USD, ownPlan, planJobs, planOf, planSettled, queuePlan, type PlanAsk, type PlanJob, planUploadUrl, planVideoOf, savePlan, scenePlansOf, templatePlan, type TemplateChoice } from "./video-plan";
import { aspectOf, PLAN_GENERAL_NOTE_SHORT, planDigest, withPlanNote, type VideoPlan } from "@config/film-plan";
import { addStyleRefs, styleRefsOf, styleRefsView } from "./style-refs";
import { confirmTrack, dropTrack, ownTracks, trackUploadUrl, hasTrack, uploadedVoiceTrack, voiceFiles, VOICE_TRACK_SHORT, voiceTrackNote } from "./voice-track";
import { linesOf, outgrown, voiceBlock, voicesBrief, voicesFor, voicesSig, withVoices, type VoicedLine } from "./voices-first";
import { PERSON_VIDEO, personBrief, personNoteShort, personVideosFor, takesPersonVideo, withPersonNote, type PersonClip, type PersonGo, type PersonNote } from "./person-video";
import { voicesOf, type VoiceRow } from "./sound-takes";
import { animeLines } from "./anime-lines";
import { failJob, payerOf, startJob, succeedJob, type StartJobInput } from "./usage";
import { ownUpload } from "./intake";
import { passFit, unlimitedTicket } from "@/lib/jawad/server/unlimited";
import { atCostFor, loadPricing, priceOf } from "@/lib/coins";
import { generatorOfFilmModel } from "./studio-models";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { DEFAULT_VIDEO_RESOLUTION, VIDEO_MODELS, VIDEO_OPEN_RESOLUTIONS, videoCostUsd, type VideoModel, type VideoResolution } from "@config/film";
import { findStyle } from "@config/film-styles";
import { ANIME_STYLE_IDS, isAnimeStyle } from "@config/film-anime";
import { isReadyId, ownHeroPrompt } from "@config/film-anime-ready";
import {
  ANIME_EXTRACT_RULES,
  ANIME_PROMPT_RULES,
  MASOOM_LIGHT_REF,
  ANIME_KEY,
  MAX_TAKES,
  SHEET_HOLD_MS,
  atOf,
  elementKey,
  elementPrompt,
  elementResearchRules,
  FACE_KEY,
  faceKey,
  facePrompt,
  lookOf,
  MAX_PHOTOS,
  photoReadRules,
  photoReadSchema,
  readElementResearch,
  RESEARCH_TOPIC_MAX,
  type ElementSeen,
  type PhotoUse,
  emptyAnimeState,
  fitPrompt,
  fpsLine,
  REAL_FPS_LINE,
  REAL_SCENE_NOTE,
  GENRES,
  MAX_SCENE_REFS,
  modesFor,
  nextElementId,
  normalizeBuilder,
  normalizeScene,
  type SceneBuilder,
  PACES,
  PALETTES,
  parseKey,
  pick,
  pictureKeys,
  planBlock,
  promptTarget,
  OPENING_PACE,
  PROMPT_LIMIT,
  promptSize,
  readAnimeState,
  readyScenes,
  afterLoop,
  refsFor,
  sentAs,
  keepPast,
  onModel,
  promptFate,
  toMake,
  courseSentUsd,
  sentUsd,
  sheetSeconds,
  usesSheet,
  type AnimeElement,
  type AnimeElementKind,
  type AnimeEpisode,
  type AnimeScene,
  type AnimeState,
  episodeTitle,
  episodeCut,
  asOne,
  isAnimeModel,
  episodeGroups,
  groupScene,
  groupKey,
  GROUP_KEY,
  type EpisodeBy,
  type EpisodeGroup,
  cleanPeople,
  peopleOf,
} from "@config/film-anime-studio";
import { createEditorProject, importAssets, requireEditorProject, runCommands, assetInfo, assetViews } from "@/lib/editor/server";
import { firstCut } from "@/lib/editor/first-cut";
import { readTimeline } from "@/lib/editor/model";
import { countUse } from "@/lib/feature-use";
import { ANIME_GIFT, characterCount, fitGiftScenes, giftReadingNote, type GiftView } from "@config/anime-gift";
import { trialReadingNote, type CourseTrialView } from "@config/course-trial";
import { claimGift, giftCovers, giftError, giftFits, giftHeld, giftView, setGiftPay, trialShown } from "./anime-gift";
import { courseTrialView } from "./course-trial";
import { courseHalalas } from "@config/coins";
import { COURSE_PRICE_SAYS, type CoursePriceView } from "@config/course-price";
import { coursePriceView, hasCoursePrice, shownPrice } from "./course-price";

type User = { id: string; email?: string | null };
const db = () => createAdminClient();
const OP = "anime";

// ───────────── the state ─────────────

export function animeState(project: FilmProject): AnimeState {
  const s = readAnimeState(project.intake);
  if (!s) throw new UserError("هذا المشروع مو من ستوديو الأنمي الجديد.", 409);
  return s;
}

export async function saveState(project: FilmProject, state: AnimeState) {
  const { data } = await db().from("film_projects").select("intake").eq("id", project.id).single();
  const intake = { ...((data?.intake && typeof data.intake === "object" ? data.intake : {}) as Record<string, unknown>), anime: state };
  const { error } = await db().from("film_projects").update({ intake, updated_at: new Date().toISOString() }).eq("id", project.id);
  if (error) throw error;
  project.intake = intake;
}

export interface QuickAnime {
  builder?: Partial<SceneBuilder>;
  /** 0 or missing = تلقائي: the length comes from how much the idea says (autoSeconds) */
  seconds?: number;
}

/** A new anime project: its name and idea, then the page with its tabs. With `quick` (the chat at the studio's door): the
 *  idea becomes the script with the chosen look and length, and the page reads it at once into its scenes and characters
 *  (the owner, 21 December 2026: «مايولد لين الشخص بعد ماتنصنع الشخصيات يولد») — nothing is generated until the person does. */
export async function createAnimeProject(user: User, title: string, idea: string, opts: { style?: string; ratio?: string; quick?: QuickAnime; /** «هدية ستوديو الأنمي»: this work is the person's one free film */ gift?: { device: string; ip: string } } = {}): Promise<{ id: string }> {
  // the chat sends only the idea: its first words name the work
  const t = (title.trim() || idea.trim().split(/\s+/).slice(0, 6).join(" ")).slice(0, 120);
  if (!t) throw new UserError("اكتب فكرتك للمخرج.", 400);
  const state = emptyAnimeState(idea.trim().slice(0, 6000));
  if (isAnimeStyle(opts.style)) state.builder = { ...state.builder, style: String(opts.style) };
  if (opts.quick?.builder) state.builder = normalizeBuilder(opts.quick.builder, state.builder);
  if (opts.ratio && ["16:9", "9:16", "1:1"].includes(opts.ratio)) state.brief = { ...state.brief, ratio: opts.ratio };
  if (opts.quick) {
    state.script = { text: idea.trim().slice(0, 60000) };
    const asked = Math.round(Number(opts.quick.seconds)) || 0;
    if (asked > 0) state.brief = { ...state.brief, seconds: Math.max(3, Math.min(VIDEO_MODELS["kling-4.5"].maxSeconds, asked)) };
  }
  if (opts.gift) {
    if ((state.brief.seconds ?? 0) > ANIME_GIFT.seconds) throw giftError("seconds");
    state.brief = { ...state.brief, seconds: state.brief.seconds ?? ANIME_GIFT.seconds };
  }
  const id = randomUUID();
  const claim = opts.gift ? await claimGift(user.id, id, opts.gift.device, opts.gift.ip) : null;
  const row: Record<string, unknown> = { id, user_id: user.id, title: t, story: idea.trim().slice(0, 6000) || t, kind: "film", workflow_version: 2, intake: { anime: state } };
  const { data, error } = await db().from("film_projects").insert(row).select("id").single();
  if (error || !data) {
    await claim?.undo();
    throw error ?? new Error("insert failed");
  }
  await countUse(user.id, "film.project_created");
  return { id: data.id as string };
}

// ───────────── what the page shows ─────────────

export interface AnimeView {
  state: AnimeState;
  /** the work's style is a real one («البلوكبستر»): photographed, not drawn */
  real: boolean;
  /** element key → its pictures (newest first) */
  pictures: Record<string, { id: string; url: string | null; status: string; chosen: boolean; error: string | null }[]>;
  /** scene id → its videos (newest first) */
  videos: Record<string, { id: string; url: string | null; status: string; chosen: boolean; error: string | null; model: string; resolution: string; seconds: number; draftOpen: boolean; finalOf: string | null; createdAt: string; scenes?: string[]; /** made with the person's voices */ voiced?: boolean; /** made with a real person's video */ person?: boolean }[]>;
  /** scene id → its «📐 تخطيط بالكود» */
  plans: Record<string, { id: string; status: string; meta: Record<string, unknown>; url: string }>;
  /** element id → the person's own pictures of it (first added first) */
  photos: Record<string, { id: string; url: string | null; use: PhotoUse }[]>;
  /** character id → «🎥 فيديو الشخص»: the short video of the real person he is drawn from */
  clips: Record<string, PersonClip & { url: string | null }>;
  /** character id → its face in the work's style, drawn from its pictures before the sheet (newest first) */
  faces: Record<string, AnimeView["pictures"][string]>;
  /** each episode's coming one-generation groups («المخرج الذكي»), as they would be made now (a group of one scene goes by that scene) */
  runs: Record<string, { id: string; scenes: string[]; voices?: false }[]>;
  /** a one-generation video's group → what making its scenes again would be made in */
  again: Record<string, { id: string; scenes: string[] }[]>;
  /** «🎨 مراجع الستايل» of the work, in the order they go */
  styleRefs: Awaited<ReturnType<typeof styleRefsView>>;
  /** «تسجيل واحد للحوار كله»: the person's own recordings, each with the scene or group (`genId`) whose video it goes with */
  tracks: Awaited<ReturnType<typeof ownTracks>>;
  /** «الأصوات قبل التوليد»: each line's finished voice, by the line's key (`changed`: its words changed since) */
  voices: Record<string, { url: string | null; ms: number; changed: boolean }>;
  running: number;
  /** generation id → its plan being written now, or why the last one failed */
  planning: Record<string, PlanJob>;
  /** «هدية ستوديو الأنمي»: this work is the person's free film */
  gift: GiftView | null;
  /** «تجربة الدورة»: where to write the course's code, or that the trial ended (while it runs it is `gift`) */
  trial: CourseTrialView | null;
  /** «سعر الدورة»: where to write its code, or that the person's videos are at it (then every button says its price) */
  price: CoursePriceView | null;
}

export async function assetsOf(projectId: string) {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).in("kind", ["image", "video"]).order("created_at", { ascending: false });
  return (data ?? []) as FilmAsset[];
}

/** The picture standing for an element key: the chosen one, else the newest drawn. */
const pictureOf = (assets: FilmAsset[], key: string) =>
  assets.find((a) => a.kind === "image" && a.ref_key === key && a.status === "approved" && a.storage_path) ?? assets.find((a) => a.kind === "image" && a.ref_key === key && a.status === "generated" && a.storage_path);
/** The take standing for a scene: the chosen one, else the newest made. */
const takeOf = (assets: FilmAsset[], sceneId: string) =>
  assets.find((a) => a.kind === "video" && a.ref_key === sceneId && a.status === "approved" && a.storage_path) ?? assets.find((a) => a.kind === "video" && a.ref_key === sceneId && a.status === "generated" && a.storage_path);

const FOLLOW_MS = 5 * 60_000;
export async function animeView(project: FilmProject): Promise<AnimeView> {
  const state = animeState(project);
  const assets = await assetsOf(project.id);
  const mine = assets.filter((a) => (a.kind === "image" ? ANIME_KEY.test(a.ref_key) || FACE_KEY.test(a.ref_key) : state.scenes.some((s) => s.id === a.ref_key) || GROUP_KEY.test(a.ref_key)) && a.status !== "rejected");
  const scenePlans = await scenePlansOf(project.id, state.scenes.map((s) => s.id));
  const approved = approvedOf(scenePlans);
  const runs: AnimeView["runs"] = {};
  const again: AnimeView["again"] = {};
  // a group's plan shows while the group is still the one it was made for (a new one under its id starts with none)
  const settled: string[] = [];
  for (const ep of state.episodes) {
    const next = nextRuns(state, ep, assets, approved);
    runs[ep.id] = next.map(({ g, run }) => ({ id: planHome(g, run), scenes: g.scenes, ...(run.length > 1 && g.voices === false ? { voices: false as const } : {}) }));
    settled.push(...next.filter((x) => x.kept && x.run.length > 1).map((x) => x.g.id));
    for (const a of mine) {
      const held = a.kind === "video" && GROUP_KEY.test(a.ref_key) && a.ref_key.startsWith(`${ep.id}-G`) && !again[a.ref_key] ? a.meta?.scenes : null;
      if (!Array.isArray(held)) continue;
      const redo = nextRuns(state, ep, assets, approved, held.map(String));
      again[a.ref_key] = redo.map(({ g, run }) => ({ id: planHome(g, run), scenes: g.scenes }));
      settled.push(...redo.filter((x) => x.kept && x.run.length > 1).map((x) => x.g.id));
    }
  }
  const [planning, groupPlans, ups, styleRefs, tracks, spoken] = await Promise.all([planJobs(project.id), scenePlansOf(project.id, [...new Set(settled)]), uploadsOf(project.id), styleRefsView(project.id), ownTracks(project.id).catch(() => []), lineVoices(project.id, state)]);
  const own = ups.filter((a) => !isClip(a));
  const planned = new Map([...scenePlans, ...groupPlans]);
  const paths = [...[...mine, ...planned.values(), ...ups].map((a) => a.storage_path), ...Object.values(spoken).map((v) => v.path)].filter((p): p is string => !!p);
  const signed = paths.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(paths, 3600)).data ?? []) : [];
  const url = (p: string | null) => (p ? signed.find((s) => s.path === p)?.signedUrl ?? null : null);
  const pictures: AnimeView["pictures"] = {};
  const videos: AnimeView["videos"] = {};
  const photos: AnimeView["photos"] = {};
  const faces: AnimeView["faces"] = {};
  const clips: AnimeView["clips"] = {};
  for (const a of ups) if (isClip(a)) clips[a.ref_key] = { ...clipOf(a), url: url(a.storage_path) };
  for (const a of own) (photos[a.ref_key] ??= []).push({ id: a.id, url: url(a.storage_path), use: purposeOf(a) });
  for (const a of mine) {
    if (a.kind === "image") {
      const face = FACE_KEY.test(a.ref_key);
      // the faces of pictures the person took away since are not shown
      if (face && !state.elements.some((e) => faceKey(e.id) === a.ref_key && e.seen?.sig === a.meta?.sig)) continue;
      const chosen = pictureOf(mine, a.ref_key)?.id === a.id;
      ((face ? faces : pictures)[face ? a.ref_key.slice(0, -2) : a.ref_key] ??= []).push({ id: a.id, url: url(a.storage_path), status: a.status, chosen, error: a.error });
    } else {
      const m = (a.meta ?? {}) as { model?: string; resolution?: string; durationSec?: number; finalOf?: string; scenes?: string[] };
      (videos[a.ref_key] ??= []).push({ id: a.id, url: url(a.storage_path), status: a.status, chosen: takeOf(mine, a.ref_key)?.id === a.id, error: a.error, model: m.model ?? "", resolution: m.resolution ?? "", seconds: Number(m.durationSec ?? 0), draftOpen: klingDraftOpen(a), finalOf: m.finalOf ?? null, createdAt: a.created_at, ...(Array.isArray(m.scenes) ? { scenes: m.scenes } : {}), ...(voicedTake(a) ? { voiced: true } : {}), ...(Array.isArray(a.meta?.castVideos) ? { person: true } : {}) });
    }
  }
  // a face just in whose sheet follows by itself: still being made, so the page keeps looking until the sheet starts
  const following = mine.filter((a) => a.meta?.then === "sheet" && (a.status === "generated" || a.status === "approved") && Date.now() - new Date(a.created_at).getTime() < FOLLOW_MS && !mine.some((b) => b.ref_key === a.ref_key.slice(0, -2) && b.created_at > a.created_at));
  const running = mine.filter((a) => a.status === "generating" || a.status === "queued").length + following.length;
  const plans: AnimeView["plans"] = {};
  for (const [id, a] of planned) plans[id] = { id: a.id, status: a.status, meta: a.meta ?? {}, url: url(a.storage_path) ?? "" };
  const voices = Object.fromEntries(Object.entries(spoken).map(([key, v]) => [key, { url: url(v.path), ms: v.ms, changed: v.changed }]));
  const [gift, price] = await Promise.all([giftView(project), project.series_id ? null : coursePriceView(project.user_id)]);
  return { state, real: isRealStyle(state.builder.style), pictures, videos, plans, runs, again, styleRefs, tracks, voices, photos, clips, faces, running, planning, gift, trial: gift?.kind === "trial" || project.series_id ? null : await courseTrialView(project.user_id), price };
}

// ───────────── «الأصوات قبل التوليد» ─────────────

/** A video made with the person's voices: the lines' own, or his one recording of the dialogue. */
export const voicedTake = (a: Pick<FilmAsset, "meta">) => Array.isArray(a.meta?.voiceTracks) || typeof a.meta?.voiceTrack === "string";

/** Each line's voice as it stands now: its file, its length and whether its words changed since. */
async function lineVoices(projectId: string, state: AnimeState): Promise<Record<string, { path: string; ms: number; changed: boolean }>> {
  const lines = animeLines(state);
  if (!lines.length) return {};
  const { data } = await db().from("film_assets").select("id,ref_key,storage_path,status,created_at,meta").eq("project_id", projectId).eq("kind", "audio").like("ref_key", "line:%").order("created_at", { ascending: true });
  // (a voice whose length was not read is taken for its words' usual pace)
  return Object.fromEntries(Object.entries(voicesOf(lines, (data ?? []) as VoiceRow[])).map(([key, { row, changed }]) => [key, { path: row.storage_path!, ms: Number(row.meta?.durationMs) || 80 * String(row.meta?.text ?? "").length || 1000, changed }]));
}
type LineVoices = Awaited<ReturnType<typeof lineVoices>>;

/**
 * What a generation says when finished voices go with it (none: the generator speaks by itself), checked before the
 * director writes anything or a coin is spent: voices the person made for it that do not fit stop it with the way out.
 * (His own one recording goes before them, and is checked by itself.)
 */
async function checkVoices(project: FilmProject, state: AnimeState, s: AnimeScene, run: AnimeScene[] | undefined, voices: LineVoices): Promise<VoicedLine[]> {
  const lines = linesOf(state.elements, run ?? [s], voices);
  const go = voicesFor(s, run ?? [s], lines);
  if (go.why === "long" && !(await hasTrack(project.id, planHome(s, run)))) throw new UserError(go.text!, 409);
  return go.pack ? lines : [];
}

// ───────────── the actions ─────────────

export type AnimeAction =
  | { action: "brief"; title?: string; idea?: string; genre?: string; ratio?: string; style?: string }
  | { action: "script"; text?: string; pdf?: { name: string; fileId: string } | null }
  | { action: "script_write"; text?: string }
  | { action: "extract" }
  | { action: "element_save"; id: string; name?: string; about?: string; look?: string; controls?: Record<string, string>; faceLight?: boolean; /** «👥 مجموعة أشخاص»: how many different people (1: one character) */ people?: number }
  | { action: "element_add"; kind: AnimeElementKind; name: string; about?: string; look?: string; people?: number }
  | { action: "element_remove"; id: string }
  | { action: "element_draw"; key: string }
  | { action: "element_version"; id: string; note: string }
  | { action: "picture_pick"; assetId: string }
  | { action: "element_upload"; key: string; fileId: string }
  | { action: "element_photo"; id: string; fileId: string; use: PhotoUse }
  | { action: "element_photo_remove"; photoId: string }
  | { action: "element_photo_look"; id: string; same: boolean }
  // «🎥 فيديو الشخص»: a short video of the real person a character is drawn from (`fileId`: the piece the browser cut)
  | { action: "element_clip"; id: string; fileId: string; sound?: boolean; clothes?: boolean }
  | { action: "element_clip_set"; id: string; on?: boolean; clothes?: boolean }
  | { action: "element_clip_remove"; id: string }
  | { action: "element_face"; id: string }
  | { action: "element_research"; id: string; topic: string }
  | { action: "element_research_undo"; id: string }
  | { action: "scene_save"; scene: Partial<AnimeScene> & { id: string } }
  | { action: "scene_add"; episode: string; title?: string }
  | { action: "scene_remove"; id: string }
  | { action: "scene_write"; id: string }
  | { action: "scene_generate"; id: string; resolution?: string; takes?: number; /** the price on the button, in halalas («سعر الدورة»; missing: it showed none) */ shown?: number }
  | { action: "plan"; genId: string; on: boolean; note?: string; /** a line under each shot */ notes?: { shot: number; text: string }[]; /** the shot being watched (from 1) */ shot?: number; /** «تقطيع أوبننق أنمي» (missing: the scene's own pace) */ fast?: boolean }
  | ({ action: "plan_template"; genId: string } & TemplateChoice)
  | { action: "plan_save"; genId: string; plan: VideoPlan }
  | { action: "plan_video_url"; genId: string; own?: boolean }
  | { action: "plan_video_confirm"; genId: string; path: string; seconds: number }
  // «تسجيل واحد للحوار كله»: the person's own recording (a shouted line, the scene's dialogue) of a scene or a group
  | { action: "voice_url"; genId: string; mime: string }
  | { action: "voice_confirm"; genId: string; path: string }
  | { action: "voice_remove"; genId: string }
  // «أرسلها مع التوليد»: whether a scene's (or a group's) finished voices go with its video
  | { action: "voices_send"; genId: string; on: boolean }
  | { action: "video_final"; assetId: string; shown?: number }
  | { action: "video_pick"; assetId: string }
  | { action: "director_run"; episode: string; by?: EpisodeBy; /** «ولّده مرة ثانية»: these scenes only, whatever takes they have */ scenes?: string[]; /** the one-generation way's quality (missing: 480p) */ resolution?: string; shown?: number }
  | { action: "episode_by"; episode: string; by: EpisodeBy }
  | { action: "episode_model"; episode: string; model: string }
  | { action: "director_stop"; episode: string }
  | { action: "assemble"; episode: string }
  | { action: "gift_pay"; on: boolean }
  // what another action would take now, with nothing written, made or changed (the connector says it before it asks for a yes)
  | { action: "price"; of: AnimeAction };
/** What is paid when it is not free: a page that still says «مجاني» from an ended trial is told before any of it. */
const PAID_ACTIONS: ReadonlySet<AnimeAction["action"]> = new Set(["script_write", "extract", "element_draw", "element_version", "element_photo", "element_face", "element_research", "scene_write", "scene_generate", "director_run"]);

export async function animeAction(project: FilmProject, user: User, input: AnimeAction): Promise<{ ok: true; warning?: string; editorId?: string; upload?: { path: string; token: string }; plan?: VideoPlan; price?: StepPrice }> {
  const state = animeState(project);
  if (PAID_ACTIONS.has(input.action)) await trialShown(project, (input as { /** «تجربة الدورة» runs on the page */ trial?: unknown }).trial);
  switch (input.action) {
    case "brief": {
      if (typeof input.idea === "string") state.brief.idea = input.idea.slice(0, 6000);
      if (GENRES.some((g) => g.id === input.genre)) state.brief.genre = String(input.genre);
      if (["16:9", "9:16", "1:1"].includes(String(input.ratio))) state.brief.ratio = String(input.ratio);
      if ((ANIME_STYLE_IDS as readonly string[]).includes(String(input.style))) state.builder = { ...state.builder, style: String(input.style) };
      if (typeof input.title === "string" && input.title.trim()) await db().from("film_projects").update({ title: input.title.trim().slice(0, 120) }).eq("id", project.id);
      await saveState(project, state);
      return { ok: true };
    }
    case "script": {
      if (typeof input.text === "string") state.script.text = input.text.slice(0, 60000);
      if (input.pdf === null) delete state.script.pdf;
      else if (input.pdf && typeof input.pdf.fileId === "string") state.script.pdf = { name: String(input.pdf.name ?? "").slice(0, 200), fileId: input.pdf.fileId };
      await saveState(project, state);
      return { ok: true };
    }
    case "script_write":
      return writeScript(project, user, state, typeof input.text === "string" ? input.text : undefined);
    case "extract":
      return extract(project, user, state);
    case "element_save": {
      const e = state.elements.find((x) => x.id === input.id);
      if (!e) throw new UserError("العنصر ما انلقى.", 404);
      if (typeof input.name === "string" && input.name.trim()) e.name = input.name.trim().slice(0, 80);
      if (typeof input.about === "string") e.about = input.about.slice(0, 600);
      // the look on the card is the one that stands now: from its pictures when it has them (lookOf)
      if (typeof input.look === "string") setLook(e, input.look);
      if (e.kind === "character" && input.controls && typeof input.controls === "object") {
        const c = input.controls;
        e.controls = { body: String(c.body ?? "").slice(0, 300), face: String(c.face ?? "").slice(0, 300), hair: String(c.hair ?? "").slice(0, 300), outfit: String(c.outfit ?? "").slice(0, 300) };
      }
      if (e.kind === "character" && typeof input.faceLight === "boolean") {
        if (input.faceLight) e.faceLight = true;
        else delete e.faceLight;
      }
      if (e.kind === "character" && input.people !== undefined) {
        const n = cleanPeople(input.people);
        if (n) e.people = n;
        else delete e.people;
      }
      await saveState(project, state);
      return { ok: true };
    }
    case "element_add": {
      const kind: AnimeElementKind = input.kind === "location" || input.kind === "prop" ? input.kind : "character";
      if (kind === "character" && characterCount(state) >= ANIME_GIFT.characters && (await giftHeld(project)) === "film") throw giftError("characters");
      if (!String(input.name ?? "").trim()) throw new UserError("اكتب اسم العنصر.", 400);
      const e: AnimeElement = { id: nextElementId(state.elements, kind), kind, name: String(input.name).trim().slice(0, 80), about: String(input.about ?? "").slice(0, 600), look: String(input.look ?? "").slice(0, 3000), versions: [{ v: 1, note: "" }], ...(kind === "character" ? { controls: {}, ...(cleanPeople(input.people) ? { people: cleanPeople(input.people) } : {}) } : {}) };
      state.elements.push(e);
      await saveState(project, state);
      return { ok: true };
    }
    case "element_remove": {
      state.elements = state.elements.filter((e) => e.id !== input.id);
      // a later element may take this id: it never starts with this one's pictures of the person's
      await db().from("film_assets").update({ status: "rejected" }).eq("project_id", project.id).eq("kind", "upload").eq("ref_key", input.id).eq("status", "uploaded");
      for (const s of state.scenes) {
        s.elements = s.elements.filter((k) => parseKey(k)?.id !== input.id);
        s.refs = s.refs.filter((k) => parseKey(k)?.id !== input.id);
      }
      await saveState(project, state);
      return { ok: true };
    }
    case "element_draw":
      await drawElement(project, user, state, input.key);
      return { ok: true };
    case "element_version": {
      const e = state.elements.find((x) => x.id === input.id);
      if (!e) throw new UserError("العنصر ما انلقى.", 404);
      const note = String(input.note ?? "").trim().slice(0, 600);
      if (!note) throw new UserError("اكتب وش تغيّر في هذي النسخة (مثل: المعطف انشق، المكان تدمّر).", 400);
      const v = Math.max(...e.versions.map((x) => x.v)) + 1;
      e.versions.push({ v, note });
      await saveState(project, state);
      await drawElement(project, user, state, elementKey(e.id, v));
      return { ok: true };
    }
    case "element_upload":
      await uploadElementPicture(project, user.id, state, input.key, input.fileId);
      return { ok: true };
    case "element_photo":
      await addPhoto(project, user.id, state, input);
      return { ok: true };
    case "element_photo_remove": {
      const all = await photosOf(project.id);
      const photo = all.find((a) => a.id === input.photoId);
      if (!photo) throw new UserError("الصورة ما انلقت.", 404);
      await db().from("film_assets").update({ status: "rejected" }).eq("id", photo.id);
      const e = state.elements.find((x) => x.id === photo.ref_key);
      if (e?.seen && !all.some((a) => a.id !== photo.id && a.ref_key === e.id)) {
        forgetPictures(e);
        await saveState(project, state);
      }
      return { ok: true };
    }
    case "element_clip":
      await addClip(project, user.id, state, input);
      return { ok: true };
    case "element_clip_set": {
      const a = (await uploadsOf(project.id)).filter(isClip).findLast((x) => x.ref_key === input.id);
      if (!a) throw new UserError("الفيديو ما انلقى.", 404);
      const { off, clothes, ...rest } = a.meta ?? {};
      const goes = typeof input.on === "boolean" ? input.on : !off;
      const { error } = await db().from("film_assets").update({ meta: { ...rest, ...(goes ? {} : { off: true }), ...((typeof input.clothes === "boolean" ? input.clothes : clothes) ? { clothes: true } : {}) } }).eq("id", a.id);
      if (error) throw error;
      return { ok: true };
    }
    case "element_clip_remove":
      await dropClips(project.id, elementOf(state, input.id).id);
      return { ok: true };
    case "element_photo_look": {
      const e = elementOf(state, input.id);
      if (input.same === true) e.photoLook = "same";
      else delete e.photoLook;
      await saveState(project, state);
      return { ok: true };
    }
    case "element_face":
      await drawFace(project, user, state, elementOf(state, input.id));
      return { ok: true };
    case "element_research":
      await researchElement(project, user, state, elementOf(state, input.id), input.topic);
      return { ok: true };
    case "element_research_undo": {
      const e = elementOf(state, input.id);
      if (!e.research?.was) return { ok: true };
      setLook(e, e.research.was.look);
      if (e.research.was.outfit !== undefined) e.controls = { ...e.controls, outfit: e.research.was.outfit };
      delete e.research;
      await saveState(project, state);
      return { ok: true };
    }
    case "picture_pick": {
      const { data: a } = await db().from("film_assets").select("*").eq("id", input.assetId).eq("project_id", project.id).maybeSingle();
      if (!a || a.kind !== "image" || !(ANIME_KEY.test(a.ref_key) || FACE_KEY.test(a.ref_key)) || !a.storage_path) throw new UserError("الصورة ما انلقت.", 404);
      await db().from("film_assets").update({ status: "generated" }).eq("project_id", project.id).eq("kind", "image").eq("ref_key", a.ref_key).eq("status", "approved");
      await db().from("film_assets").update({ status: "approved" }).eq("id", a.id);
      return { ok: true };
    }
    case "scene_save": {
      const at = state.scenes.findIndex((s) => s.id === input.scene.id);
      if (at < 0) throw new UserError("المشهد ما انلقى.", 404);
      const old = state.scenes[at];
      const merged = normalizeScene({ ...old, ...input.scene, id: old.id, episode: old.episode, pastPrompts: old.pastPrompts }, state.builder);
      if (!merged) throw new UserError("طلب غير صحيح.", 400);
      // a change to what the prompt is written from: the director writes it again before the next generation
      const fields = ["summary", "dialogue", "elements", "state_in", "state_out", "seconds", "model", "mode", "refs", "start", "end", "builder", "sound"] as const;
      // (another generator alone, with what it changes by itself, keeps the prompt: promptFate)
      const was = merged.model === old.model ? old : { ...old, ...onModel(old, merged.model) };
      const touched = fields.some((k) => JSON.stringify(merged[k] ?? null) !== JSON.stringify(was[k] ?? null));
      const edited = (merged.prompt ?? "") !== (old.prompt ?? "");
      // the person's own edit of the prompt stays; an unchanged prompt written for the old scene is written again
      // (one the new generator cannot take stays in the box until it is written again; what only the change tells — fewer
      // seconds, another way in — is acted on now)
      const cut = merged.model !== old.model && promptFate(merged) === "send" && promptFate(merged, old) === "write";
      if (!edited && (touched || cut)) forget(merged);
      // one he changed, emptied or swapped for an earlier is kept beside the box
      else if (edited) {
        const kept = { ...old };
        keepPast(kept);
        merged.pastPrompts = kept.pastPrompts;
      }
      // (his own words are never written again because of the voices)
      if (edited) delete merged.promptVoices;
      state.scenes[at] = merged;
      const loop = afterLoop(state.scenes);
      if (loop) throw new UserError(`ترتيب «بعد» يرجع لنفسه عند ${loop}؛ صحّحه.`, 400);
      await saveState(project, state);
      return { ok: true };
    }
    case "scene_add": {
      const ep = state.episodes.find((e) => e.id === input.episode) ?? (state.episodes[0] ??= { id: "EP1", title: "الحلقة ١" });
      const n = state.scenes.filter((s) => s.episode === ep.id).length + 1;
      let id = `${ep.id}-SC${String(n).padStart(2, "0")}`;
      while (state.scenes.some((s) => s.id === id)) id += "B";
      const s = normalizeScene({ id, episode: ep.id, title: String(input.title ?? "").slice(0, 200) || `مشهد ${n}`, model: (await giftHeld(project)) ? ANIME_GIFT.model : "kling-4.5", mode: "refs", builder: state.builder }, state.builder)!;
      state.scenes.push(s);
      await saveState(project, state);
      return { ok: true };
    }
    case "scene_remove": {
      state.scenes = state.scenes.filter((s) => s.id !== input.id);
      for (const s of state.scenes) s.after = s.after.filter((a) => a !== input.id);
      await saveState(project, state);
      return { ok: true };
    }
    case "scene_write": {
      const s = state.scenes.find((x) => x.id === input.id);
      if (!s) throw new UserError("المشهد ما انلقى.", 404);
      await writePrompts(project, user, state, [s]);
      await saveState(project, state);
      return { ok: true };
    }
    case "scene_generate": {
      const s = state.scenes.find((x) => x.id === input.id);
      if (!s) throw new UserError("المشهد ما انلقى.", 404);
      // the free film is one generation: spent on one scene of several, the rest would have none
      const held = await giftHeld(project);
      if (state.scenes.length > 1 && held === "film") throw giftError("scenes");
      const resolution = openResolution(input.resolution);
      const takes = takesOf(input.takes);
      // (said before the director writes anything for it)
      await giftCovers(project, videoAsk(state, s, resolution, takes, !!(await planVideoOf(project.id, s.id))));
      const price = await agreedPrice(project, user, state, [{ s, wanted: resolution }], input.shown, takes);
      // «📐 تخطيط الفيديو» comes before every generation (the owner, 25 December 2026), one way in «المشاهد» and in «المخرج
      // الذكي» (the owner, 28 December 2026: «ارسى على بر»): the director plans by himself when there is no plan, and the
      // person may watch, change and approve one first. A plan made since the prompt was written asks for a new prompt.
      // (a prompt that was there with no plan stays: it may be the person's own words)
      await dropStale(project, state, s, held);
      if (promptFate(s) === "write") {
        await writePrompts(project, user, state, [s]);
        await saveState(project, state);
      } else if (await ownHero(project, state, [s])) await saveState(project, state);
      const warning = await startSceneVideo(project, user, state, s, resolution, takes, undefined, price?.check);
      return { ok: true, warning };
    }
    // «📐 تخطيط بالكود» of a scene (config/film-plan.ts), the same as the director's of a film
    case "plan": {
      const { s, run } = await planTarget(project, state, input.genId);
      if (!input.on) {
        await dropPlan(project.id, s.id);
        return { ok: true };
      }
      const held = await giftHeld(project);
      if (held) throw giftError("plan", held);
      // (in the background: what follows reads the work again, for the person may have changed it meanwhile)
      const then = async () => {
        const { data } = await db().from("film_projects").select("*").eq("id", project.id).single();
        const fresh = data as FilmProject;
        await (await planTarget(fresh, animeState(fresh), input.genId)).replan();
      };
      await writeScenePlan(project, user, state, s, { note: input.note, notes: input.notes, shot: input.shot }, run, input.fast, voicesTold(state, s, run, await lineVoices(project.id, state)).text, then);
      return { ok: true };
    }
    // «📚 ابدأ من لقطة جاهزة»: the same plan from a ready template, free
    case "plan_template": {
      const { s, replan } = await planTarget(project, state, input.genId);
      // the free film's one generation takes no plan video, whoever drew it; in «تجربة الدورة» a ready template is open (the
      // owner, 31 December 2026): it costs nothing, and the director writes the prompt on it
      if ((await giftHeld(project)) === "film") throw giftError("plan");
      const { people, place, called } = sceneCast(state, s);
      const plan = await templatePlan(project.id, { ref_key: s.id, id: null, body: "", data: { duration_sec: s.seconds, ratio: state.brief.ratio } }, people, place, called.find((e) => e.kind === "prop")?.name ?? "", input);
      await replan();
      return { ok: true, plan };
    }
    case "plan_save": {
      const { s, replan } = await planTarget(project, state, input.genId);
      await savePlan(project.id, s.id, input.plan);
      await replan();
      return { ok: true };
    }
    case "plan_video_url": {
      // (an approved plan goes as a video, whose seconds are paid: not in «تجربة الدورة»)
      if ((await giftHeld(project)) === "trial") throw giftError("plan", "trial");
      const { s } = await planTarget(project, state, input.genId);
      if (input.own) await ownPlan(project.id, s.id);
      return { ok: true, upload: await planUploadUrl(project, s.id) };
    }
    case "plan_video_confirm":
      if ((await giftHeld(project)) === "trial") throw giftError("plan", "trial");
      await confirmPlanVideo(project, (await planTarget(project, state, input.genId)).s.id, String(input.path ?? ""), Number(input.seconds));
      return { ok: true };
    case "voice_url":
      return { ok: true, upload: await trackUploadUrl(project, (await planTarget(project, state, input.genId)).s.id, input.mime) };
    case "voice_confirm":
      await confirmTrack(project, (await planTarget(project, state, input.genId)).s.id, input.path);
      return { ok: true };
    case "voice_remove":
      await dropTrack(project.id, String(input.genId));
      return { ok: true };
    case "voices_send": {
      const { held } = await planTarget(project, state, input.genId);
      if (input.on === false) held.voices = false;
      else delete held.voices;
      await saveState(project, state);
      return { ok: true };
    }
    case "video_final": {
      const held = await giftHeld(project);
      if (held) throw giftError("model", held);
      await finalizeKlingDraft(project, user, input.assetId, { course: await courseBuyer(project, user), check: shownPrice(input.shown) });
      return { ok: true };
    }
    case "video_pick": {
      const { data: a } = await db().from("film_assets").select("*").eq("id", input.assetId).eq("project_id", project.id).maybeSingle();
      if (!a || a.kind !== "video" || !(state.scenes.some((s) => s.id === a.ref_key) || GROUP_KEY.test(a.ref_key)) || !a.storage_path) throw new UserError("الفيديو ما انلقى.", 404);
      await db().from("film_assets").update({ status: "generated" }).eq("project_id", project.id).eq("kind", "video").eq("ref_key", a.ref_key).eq("status", "approved");
      await db().from("film_assets").update({ status: "approved" }).eq("id", a.id);
      return { ok: true };
    }
    case "episode_by": {
      const ep = state.episodes.find((e) => e.id === input.episode);
      if (!ep) throw new UserError("الحلقة ما انلقت.", 404);
      if (input.by === "scenes") ep.by = "scenes";
      else delete ep.by;
      await saveState(project, state);
      return { ok: true };
    }
    case "episode_model": {
      const ep = state.episodes.find((e) => e.id === input.episode);
      if (!ep) throw new UserError("الحلقة ما انلقت.", 404);
      if (!isAnimeModel(input.model)) throw new UserError("المولّد ما انلقى.", 400);
      ep.model = input.model;
      await saveState(project, state);
      return { ok: true };
    }
    case "director_run": {
      const ep = state.episodes.find((e) => e.id === input.episode);
      if (ep && input.by) {
        if (input.by === "scenes") ep.by = "scenes";
        else delete ep.by;
      }
      return ep?.by === "scenes" ? directorRun(project, user, state, input.episode, input.shown) : directorRunOne(project, user, state, input.episode, openResolution(input.resolution), input.shown, Array.isArray(input.scenes) ? input.scenes.map(String) : undefined);
    }
    case "director_stop": {
      for (const s of state.scenes) if (s.episode === input.episode) unqueue(s);
      await saveState(project, state);
      return { ok: true };
    }
    case "price":
      return { ok: true, price: await stepPrice(project, user, state, input.of) };
    case "gift_pay":
      await setGiftPay(project, input.on === true);
      return { ok: true };
    case "assemble":
      return { ok: true, editorId: await assemble(project, user, state, input.episode) };
  }
  throw new UserError("طلب غير معروف.", 400);
}

// ───────────── «استخرج العناصر» ─────────────

interface Extracted {
  episodes: { id: string; title: string }[];
  scenes: { id: string; episode: string; title: string; summary: string; dialogue: string; elements: string[]; state_in: string; state_out: string; after: string[]; seconds: number }[];
  elements: { id: string; kind: AnimeElementKind; name: string; about: string; look: string }[];
}

const S = { type: "string" } as const;
const EXTRACT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["episodes", "scenes", "elements"],
  properties: {
    episodes: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "title"], properties: { id: S, title: S } } },
    scenes: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["id", "episode", "title", "summary", "dialogue", "elements", "state_in", "state_out", "after", "seconds"],
        properties: { id: S, episode: S, title: S, summary: S, dialogue: S, elements: { type: "array", items: S }, state_in: S, state_out: S, after: { type: "array", items: S }, seconds: { type: "integer" } },
      },
    },
    elements: {
      type: "array",
      items: { type: "object", additionalProperties: false, required: ["id", "kind", "name", "about", "look"], properties: { id: S, kind: { type: "string", enum: ["character", "location", "prop"] }, name: S, about: S, look: S } },
    },
  },
} as const;

/** «حوّلها لسكربت» (the owner, 21 December 2026): our screenwriter turns the person's story or idea into a screenplay at once —
 *  no questions, no restating, no waiting for «اعتمد». It replaces the script's text, which the person then edits freely. */
const DIRECT_SCRIPT = `## WEBSITE DIRECT MODE (the website's owner: this overrides the whole workflow and its approval gates above)
Skip Stages 1–4 and 6 entirely: do NOT restate your understanding, do NOT ask any question, do NOT wait for «اعتمد», write no notes.
Read my story or idea and deliver the descriptive screenplay (Stage 5) at once, complete, in ONE reply:
# السيناريو
## المشهد 01 — داخلي / خارجي — المكان — الوقت
[what the audience sees and hears, in order; dialogue lines under the speaker's name]
… until the story's end. Keep my events, meaning and ending; where a small detail is missing, choose what serves my story best without changing it.
The spoken dialogue is Modern Standard Arabic (فصحى) only. Return JSON: {"script": "<the screenplay in Arabic Markdown>"}.`;

/** What each Claude work of the studio is held at before it starts. */
const WRITING_USD = { script: 0.4, extract: 0.6, photos: 0.06, prompt: 0.15 } as const;

/** One Claude work of the studio as a paid job — free inside «هدية ستوديو الأنمي». */
async function startWriting(project: FilmProject, user: User, what: string, estimateUsd: number) {
  const ask = { kind: "writing" as const, usd: estimateUsd };
  const free = await giftCovers(project, ask);
  return startJob({ projectId: project.id, user, service: "anthropic", operation: OP, idempotencyKey: `${what}:${crypto.randomUUID()}`, estimateUsd, units: 0, unit: "tokens", side: what === "anime-photos", ...(free ? { gift: free } : {}) });
}

async function writeScript(project: FilmProject, user: User, state: AnimeState, given?: string) {
  const story = (given ?? state.script.text).trim() || state.brief.idea.trim();
  if (!story) throw new UserError("اكتب قصتك أو فكرتك أول.", 400);
  const style = findStyle(state.builder.style);
  const text = [
    `اسم العمل: ${project.title}`,
    `النوع: ${pick(GENRES, state.brief.genre).label} · الشكل: ${state.brief.ratio}${state.brief.seconds ? ` · المدة الكلية: ${state.brief.seconds} ثانية تقريبًا` : ""}`,
    `الستايل (للعلم فقط، لا تكتب فيه): ${style?.name ?? state.builder.style}`,
    `## قصتي / فكرتي\n${story.slice(0, 60000)}`,
  ].join("\n\n");
  const { job } = await startWriting(project, user, "anime-script", WRITING_USD.script);
  let script: string;
  try {
    const r = await forTask("script.screenplay", () => callClaudeJson<{ script: string }>({ system: `${SCREENWRITER_PROMPT}\n\n${DIRECT_SCRIPT}`, turns: [{ role: "user", content: [{ type: "text", text }] }], schema: SCRIPT_SCHEMA, maxTokens: 32000, effort: "medium" }));
    await succeedJob(job.id, { costUsd: claudeCost(r.usage), units: totalTokens(r.usage) });
    script = r.data.script.trim();
  } catch (e) {
    await failJob(job.id, e);
    throw new UserError("ما قدرت أكتب السكربت الحين؛ جرّب مرة ثانية.", 502);
  }
  if (!script) throw new UserError("ما طلع سكربت؛ جرّب مرة ثانية.", 502);
  state.script = { text: script.slice(0, 60000) };
  await saveState(project, state);
  return { ok: true as const };
}

const SCRIPT_SCHEMA = { type: "object", additionalProperties: false, required: ["script"], properties: { script: { type: "string" } } } as const;

async function extract(project: FilmProject, user: User, state: AnimeState) {
  const text = state.script.text.trim();
  const pdf = state.script.pdf ? await ownUpload(user.id, state.script.pdf.fileId, "doc") : null;
  if (state.script.pdf && !pdf) throw new UserError("ملف السكربت ما انلقى (ربما انحذف). ارفعه من جديد.", 400);
  if (!text && !pdf && !state.brief.idea.trim()) throw new UserError("اكتب السكربت أو ارفعه أول.", 400);
  const style = findStyle(state.builder.style);
  const gift = await giftFits(project, state.extracted);
  const content: ClaudePart[] = [
    {
      type: "text",
      text: [
        `اسم العمل: ${project.title}`,
        `الفكرة (الملخص): ${state.brief.idea || "—"}`,
        `النوع: ${pick(GENRES, state.brief.genre).label} · الشكل: ${state.brief.ratio}`,
        ...(state.brief.seconds ? [`المدة الكلية اللي اختارها: ${state.brief.seconds} ثانية — خل مجموع ثواني المشاهد بقدرها.`] : []),
        `الستايل: ${style?.name ?? state.builder.style} — ${style?.text ?? ""}`,
        ...(gift ? [(gift === "trial" ? trialReadingNote : giftReadingNote)(Math.min(state.brief.seconds ?? ANIME_GIFT.seconds, ANIME_GIFT.seconds))] : []),
        text ? `## السكربت\n${text}` : pdf ? "## السكربت ملف PDF مرفق بعد هذا النص: اقرأه كله." : "## ما فيه سكربت: ابنِ الحلقات والمشاهد من الفكرة نفسها بأمانة، بلا إضافة أحداث كبيرة من عندك.",
      ].join("\n\n"),
    },
  ];
  if (pdf) content.push({ type: "doc", url: pdf.url, name: pdf.name });
  const { job } = await startWriting(project, user, "anime-extract", WRITING_USD.extract);
  let r: { data: Extracted; usage: Parameters<typeof claudeCost>[0] };
  try {
    r = await forTask("script.handoff", () => callClaudeJson<Extracted>({ system: ANIME_EXTRACT_RULES, turns: [{ role: "user", content }], schema: EXTRACT_SCHEMA, maxTokens: 32000, effort: "medium" }));
    await succeedJob(job.id, { costUsd: claudeCost(r.usage), units: totalTokens(r.usage) });
  } catch (e) {
    await failJob(job.id, e);
    throw new UserError("ما قدرت أستخرج العناصر الحين؛ جرّب مرة ثانية.", 502);
  }
  const d = r.data;
  // the ids are made safe and unique (CHR-01 …; EP1-SC01 …), and every reference follows them
  const idMap = new Map<string, string>();
  const elements: AnimeElement[] = [];
  for (const e of d.elements) {
    const kind: AnimeElementKind = e.kind === "location" || e.kind === "prop" ? e.kind : "character";
    // the free film has four characters: anyone past them stays in the scenes' words only
    if (gift && kind === "character" && characterCount({ elements }) >= ANIME_GIFT.characters) continue;
    // an element already drawn under the same name keeps its id, its pictures and its versions
    const same = state.elements.find((x) => x.kind === kind && x.name.trim() === e.name.trim());
    // a new element never takes an id an earlier element had (its pictures stay with that id)
    const id = same && !elements.some((x) => x.id === same.id) ? same.id : nextElementId([...state.elements, ...elements], kind);
    idMap.set(e.id, id);
    elements.push({ ...(same ?? { versions: [{ v: 1, note: "" }] }), id, kind, name: e.name.trim().slice(0, 80) || id, about: e.about.slice(0, 600), look: same?.research ? same.look : e.look.slice(0, 3000), ...(kind === "character" ? { controls: same?.controls ?? {}, ...(same?.faceLight || /FACE = LIGHT/i.test(e.look) ? { faceLight: true } : {}) } : {}) } as AnimeElement);
  }
  const episodes = (d.episodes.length ? (gift ? d.episodes.slice(0, 1) : d.episodes) : [{ id: "EP1", title: "الحلقة ١" }]).map((e, i) => ({ id: `EP${i + 1}`, title: e.title.slice(0, 200) || `الحلقة ${i + 1}`, was: e.id }));
  const epOf = (id: string) => episodes.find((e) => e.was === id)?.id ?? episodes[0].id;
  const sceneIds = new Map<string, string>();
  const counts: Record<string, number> = {};
  for (const s of d.scenes) {
    const ep = epOf(s.episode);
    counts[ep] = (counts[ep] ?? 0) + 1;
    sceneIds.set(s.id, `${ep}-SC${String(counts[ep]).padStart(2, "0")}`);
  }
  const read = d.scenes
    .map((s) => {
      const els = s.elements.map((k) => idMap.get(k) ?? k).filter((k) => elements.some((e) => e.id === k));
      const old = state.scenes.find((x) => x.id === sceneIds.get(s.id));
      return normalizeScene(
        {
          id: sceneIds.get(s.id),
          episode: epOf(s.episode),
          title: s.title,
          summary: s.summary,
          dialogue: s.dialogue,
          elements: els,
          state_in: s.state_in,
          state_out: s.state_out,
          after: s.after.map((a) => sceneIds.get(a)).filter(Boolean),
          seconds: s.seconds,
          model: gift ? ANIME_GIFT.model : (old?.model ?? "kling-4.5"),
          mode: gift ? "refs" : (old?.mode ?? "refs"),
          refs: els.slice(0, MAX_SCENE_REFS),
          builder: { ...state.builder, genre: state.brief.genre },
        },
        state.builder,
      );
    })
    .filter((s): s is AnimeScene => !!s);
  const scenes = gift && read.length ? fitGiftScenes(read, Math.min(state.brief.seconds ?? ANIME_GIFT.seconds, ANIME_GIFT.seconds)) : read;
  state.episodes = episodes.map(({ id, title }) => ({ id, title }));
  state.elements = elements;
  state.scenes = afterLoop(scenes) ? scenes.map((s) => ({ ...s, after: [] })) : scenes;
  state.extracted = true;
  await saveState(project, state);
  return { ok: true as const };
}

// ───────────── element pictures ─────────────

const elementOf = (state: AnimeState, id: unknown): AnimeElement => {
  const e = state.elements.find((x) => x.id === id);
  if (!e) throw new UserError("العنصر ما انلقى.", 404);
  return e;
};
/** The look that stands now is changed where it is kept: read from its pictures, or its own. */
function setLook(e: AnimeElement, look: string) {
  if (e.seen) e.seen.look = look.slice(0, 3000);
  else e.look = look.slice(0, 3000);
}

/** Saves one element over the work as it stands now: what was changed or started while Claude read or searched stays. */
async function saveElement(project: FilmProject, e: AnimeElement) {
  const { data } = await db().from("film_projects").select("intake").eq("id", project.id).single();
  const now = readAnimeState(data?.intake);
  if (!now?.elements.some((x) => x.id === e.id)) return;
  now.elements = now.elements.map((x) => (x.id === e.id ? e : x));
  await saveState(project, now);
}

/** Its pictures are gone: the written look stands again. */
function forgetPictures(e: AnimeElement) {
  delete e.seen;
  delete e.research?.was;
}

/**
 * The style's own board, sent with every base sheet and every face of the work (after the person's pictures): «كتاب القصص
 * السينمائي» is drawn from its approved master, the words alone lose its paint. Every other style is drawn from its text.
 */
/** A real style («البلوكبستر»): its pictures are photographed and its scenes filmed, nothing is drawn. */
const isRealStyle = (styleId: string) => !!findStyle(styleId)?.photoreal;
const styleBoardOf = (styleId: string): string | null => (styleId === "storybook-cinema" ? (findStyle(styleId)?.master ?? null) : null);

async function drawElement(project: FilmProject, user: User, state: AnimeState, key: string) {
  const k = parseKey(key);
  const e = k && state.elements.find((x) => x.id === k.id);
  if (!k || !e) throw new UserError("العنصر ما انلقى.", 404);
  const version = e.versions.find((x) => x.v === k.v);
  if (!version) throw new UserError("هذي النسخة ما انلقت.", 404);
  // the base look is drawn from the person's own pictures when he put some; a version, from the look before it
  const real = isRealStyle(state.builder.style);
  const own = k.v === 1 ? await ownPictures(project, user, e, real) : null;
  const people = peopleOf(e);
  // (a group may go by its name alone: «زوار»)
  if (!own && !e.look.trim() && !e.about.trim() && !people) throw new UserError("اكتب وصف العنصر أول، أو ارفع له صورة.", 400);
  const assets = await assetsOf(project.id);
  if (own?.face) {
    const face = faceOf(assets, e);
    // «الوجه أول»: his face in the style, then the sheet from it by itself
    if (!face?.storage_path) return void (await drawFace(project, user, state, e, true));
    own.refs = [face, ...own.ideas];
  }
  const style = findStyle(state.builder.style);
  // a version is drawn FROM the one before it (the base look, or the last version): the same element, changed
  const refs: FilmAsset[] = own?.refs ?? [];
  if (k.v > 1) {
    const prev = [...e.versions].filter((x) => x.v < k.v).reverse().map((x) => pictureOf(assets, elementKey(e.id, x.v))).find(Boolean);
    if (!prev) throw new UserError("ارسم الشكل الأساسي أول؛ النسخة تنرسم منه.", 409);
    refs.push(prev);
  }
  const pictures = own ? { keep: own.face ? 1 : own.keep.length, as: own.face ? ("face" as const) : e.photoLook === "same" ? ("same" as const) : ("style" as const), seen: e.seen, ideas: own.ideas.length } : undefined;
  // a style with its own board is drawn from it; a version follows the picture before it, «مثل الصورة بالضبط» its own picture
  const board = k.v === 1 && !(pictures?.keep && pictures.as === "same" && !e.faceLight) ? styleBoardOf(state.builder.style) : null;
  const prompt = elementPrompt({ kind: e.kind, look: people ? [`«${e.name}»`, lookOf(e)].filter(Boolean).join(" — ") : lookOf(e), controls: e.controls, faceLight: e.faceLight, people, styleText: style?.text ?? "Japanese 2D anime", change: k.v > 1 ? version.note : undefined, pictures, board: !!board, real });
  // «أي معصوم يكون النور نفس صورة الإمام علي»: the face light of Imam Ali's battle sheet rides as the last picture
  const siteRefs = [...(board ? [board] : []), ...(e.kind === "character" && e.faceLight ? [MASOOM_LIGHT_REF] : [])];
  const ask = { kind: "picture" as const, characters: e.kind === "character" ? characterCount(state) : 0 };
  const free = await giftCovers(project, ask);
  await startImage(project, user, { sheetId: key, prompt, refs, siteRefs, kind: "sheet", versionId: null, meta: { anime: true }, ...(free ? { gift: free } : {}) });
}

// ───────────── the person's own pictures of an element: kept features, or inspiration ─────────────

const purposeOf = (a: FilmAsset): PhotoUse => (a.meta?.use === "idea" ? "idea" : "keep");
/** Every live file the person put up for his elements (kind «upload», keyed by the element), first added first. */
async function uploadsOf(projectId: string): Promise<FilmAsset[]> {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "upload").eq("status", "uploaded").order("created_at", { ascending: true });
  return ((data ?? []) as FilmAsset[]).filter((a) => a.meta?.anime === true && a.storage_path);
}
/** The pictures among them. */
const photosOf = async (projectId: string) => (await uploadsOf(projectId)).filter((a) => !isClip(a));

// ───────────── «🎥 فيديو الشخص»: the short video of the real person a character is drawn from ─────────────

const isClip = (a: Pick<FilmAsset, "meta">) => a.meta?.use === "clip";
const clipOf = (a: FilmAsset): PersonClip => ({ id: a.id, seconds: Number(a.meta?.seconds) || PERSON_VIDEO.maxSec, ...(a.meta?.off === true ? { off: true } : {}), ...(a.meta?.clothes === true ? { clothes: true } : {}), ...(a.meta?.sound === true ? { sound: true } : {}) });
const dropClips = async (projectId: string, id: string, but?: string) => {
  for (const a of (await uploadsOf(projectId)).filter((x) => isClip(x) && x.ref_key === id && x.id !== but)) await db().from("film_assets").update({ status: "rejected" }).eq("id", a.id);
};

/** The piece the browser cut, one of the person's ready video uploads, kept in the project in the place of the one before. */
async function addClip(project: FilmProject, userId: string, state: AnimeState, input: { id: string; fileId: string; sound?: boolean; clothes?: boolean }) {
  const e = elementOf(state, input.id);
  if (!takesPersonVideo(e)) throw new UserError("فيديو الشخص لشخصية وحدة ملامحها تنرسم، مب للمجموعة ولا للوجه النور.", 409);
  if (!isUuid(input.fileId)) throw new UserError("ارفع الفيديو أول.", 400);
  const { data: row } = await db().from("jawad_uploads").select("*").eq("id", input.fileId).eq("user_id", userId).maybeSingle();
  if (!row || row.kind !== "video" || row.status !== "ready" || !row.storage_path || row.mime !== "video/mp4") throw new UserError("الفيديو ما انلقى أو ما جهز. ارفعه من جديد.", 400);
  // (its length as the server read it from the file: the generation is priced by it)
  const seconds = Math.round(Number(row.duration_ms) / 100) / 10;
  if (!(seconds >= PERSON_VIDEO.minSec - 0.05 && seconds <= PERSON_VIDEO.maxSec + 0.2)) throw new UserError(`قص من الفيديو ${PERSON_VIDEO.minSec} إلى ${PERSON_VIDEO.maxSec} ثواني.`, 400);
  const { data: blob, error: dl } = await storage.from(JAWAD_BUCKET).download(row.storage_path);
  if (dl || !blob) throw new UserError("تعذّر نسخ الفيديو للمشروع؛ جرّب مرة ثانية.", 502);
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const path = `${projectDir(project)}/anime/person-${e.id}-${randomUUID()}.mp4`;
  const up = await storage.from(FILM_BUCKET).upload(path, bytes, { contentType: "video/mp4", upsert: false });
  if (up.error) throw up.error;
  const { data: kept, error } = await db().from("film_assets").insert({ project_id: project.id, kind: "upload", ref_key: e.id, storage_path: path, mime: "video/mp4", bytes: bytes.length, status: "uploaded", meta: { anime: true, use: "clip", seconds, ...(input.sound === true ? { sound: true } : {}), ...(input.clothes === true ? { clothes: true } : {}) } }).select("id").single();
  if (error || !kept) throw error ?? new Error("insert failed");
  await dropClips(project.id, e.id, kept.id as string);
}

/** The real people's videos that go with a generation (person-video.ts), with their files; `plan`: its plan video's seconds. */
async function castVideos(project: FilmProject, state: AnimeState, s: AnimeScene, assets: FilmAsset[], plan: number): Promise<{ go: PersonGo[]; seconds: number; paths: string[] }> {
  const rows = new Map((await uploadsOf(project.id)).filter(isClip).map((a) => [a.ref_key, a]));
  if (!rows.size) return { go: [], seconds: 0, paths: [] };
  const clips = Object.fromEntries([...rows].map(([id, a]) => [id, clipOf(a)]));
  const { go, seconds } = personVideosFor(state, s, clips, { plan, drawn: (key) => !!pictureOf(assets, key), free: !!(await giftHeld(project)) });
  return { go, seconds, paths: go.map((g) => rows.get(g.e.id)!.storage_path!) };
}
/** The seconds of the plan video that goes with a generation (0: none does). */
async function planSecondsOf(projectId: string, home: string, s: AnimeScene): Promise<number> {
  const plan = await planVideoOf(projectId, home);
  return plan && !planBlock(s, plan.seconds) ? plan.seconds : 0;
}
/** The room their shortest note needs after a prompt (with the plan's note, when one goes too). */
const personRoom = (s: Pick<AnimeScene, "model">, go: PersonGo[], plan: boolean) => (go.length ? promptSize(s.model)(personNoteShort({ go, from: plan ? 2 : 1, picture: () => MAX_SCENE_REFS, voice: true, real: true })) + (plan ? PLAN_GENERAL_NOTE_SHORT.length : 0) : 0);
/** A prompt the director wrote before a real person's video came, too long for it now: he writes it again. */
async function crowded(project: FilmProject, state: AnimeState, s: AnimeScene, run: AnimeScene[] | undefined, assets: FilmAsset[]): Promise<boolean> {
  if (!s.prompt) return false;
  const plan = await planSecondsOf(project.id, planHome(s, run), s);
  const { go } = await castVideos(project, state, s, assets, plan);
  return go.length > 0 && promptSize(s.model)(s.prompt) + personRoom(s, go, plan > 0) > PROMPT_LIMIT[s.model];
}

/** The face standing for a character's pictures now: the chosen one, else the newest drawn, else the one being drawn. */
function faceOf(assets: FilmAsset[], e: AnimeElement): FilmAsset | undefined {
  const mine = assets.filter((a) => a.kind === "image" && a.ref_key === faceKey(e.id) && a.meta?.sig === e.seen?.sig);
  return pictureOf(mine, faceKey(e.id)) ?? mine.find((a) => a.status === "generating");
}

/** A picture of the person's for an element, kept in the project (upright, at most 2048 px, so the painter sees it as he does). */
async function addPhoto(project: FilmProject, userId: string, state: AnimeState, input: { id: string; fileId: string; use: PhotoUse }) {
  const e = elementOf(state, input.id);
  const use: PhotoUse = input.use === "idea" ? "idea" : "keep";
  const has = (await photosOf(project.id)).filter((a) => a.ref_key === e.id && purposeOf(a) === use).length;
  if (has >= MAX_PHOTOS) throw new UserError(`لين ${MAX_PHOTOS} صور لكل نوع؛ شيل وحدة أول.`, 409);
  const f = await readyUpload(userId, input.fileId);
  const bytes = await sharp(f.bytes).rotate().resize({ width: 2048, height: 2048, fit: "inside", withoutEnlargement: true }).flatten({ background: "#ffffff" }).png().toBuffer();
  const path = `${projectDir(project)}/anime/photo-${e.id}-${randomUUID()}.png`;
  const up = await storage.from(FILM_BUCKET).upload(path, bytes, { contentType: "image/png", upsert: false });
  if (up.error) throw up.error;
  const { error } = await db().from("film_assets").insert({ project_id: project.id, kind: "upload", ref_key: e.id, storage_path: path, mime: "image/png", bytes: bytes.length, status: "uploaded", meta: { anime: true, use, fileName: f.name } });
  if (error) throw error;
}

/** What an element's own pictures are for, and the mark they are read under (`own`: its own features are kept from them). */
function pictureUse(e: AnimeElement, all: FilmAsset[], real: boolean) {
  const keep = all.filter((a) => purposeOf(a) === "keep");
  const ideas = all.filter((a) => purposeOf(a) === "idea");
  const people = peopleOf(e);
  // (a group has no face of its own to draw first: the people of the pictures stand among the others)
  const own = keep.length > 0 && e.kind === "character" && !e.faceLight && !people;
  const sig = createHash("sha1").update(JSON.stringify([keep.map((a) => a.id), ideas.map((a) => a.id), !!e.faceLight, ...(people ? [people] : [])])).digest("hex");
  return { keep, ideas, refs: [...keep, ...ideas], face: own && e.photoLook !== "same" && !real, own, people, sig };
}

/**
 * The element's pictures, read by Claude once for this set of them (its look, and a character's features word for word);
 * null when it has none. `face`: its own face has to be drawn in the style first, and the sheet from that face (in a
 * `real` style his photo is already the face: the sheet is made straight from it, one picture).
 */
async function ownPictures(project: FilmProject, user: User, e: AnimeElement, real = false): Promise<{ keep: FilmAsset[]; ideas: FilmAsset[]; refs: FilmAsset[]; face: boolean } | null> {
  const all = (await photosOf(project.id)).filter((a) => a.ref_key === e.id);
  if (!all.length) {
    if (e.seen) {
      forgetPictures(e);
      await saveElement(project, e);
    }
    return null;
  }
  const { own, people, sig, ...out } = pictureUse(e, all, real);
  const { keep, ideas } = out;
  if (e.seen?.sig === sig) return out;

  const signed = (await storage.from(FILM_BUCKET).createSignedUrls(out.refs.map((a) => a.storage_path!), 3600)).data ?? [];
  const content: ClaudePart[] = [
    {
      type: "text",
      text: [
        `Name: ${e.name}`,
        `About: ${e.about || "—"}`,
        `Written description: ${e.look || "—"}`,
        ...(keep.length ? [people ? `The first ${keep.length === 1 ? "picture shows" : `${keep.length} pictures show`} people who stand in the group.` : `The first ${keep.length === 1 ? "picture is" : `${keep.length} pictures are`} of the ${e.kind === "location" ? "place" : e.kind === "prop" ? "object" : "character"} itself.`] : []),
        ...(ideas.length ? [`The ${keep.length ? "last" : ""} ${ideas.length === 1 ? "picture is" : `${ideas.length} pictures are`} inspiration only.`] : []),
      ].join("\n"),
    },
    ...out.refs.flatMap((_, i): ClaudePart[] => (signed[i]?.signedUrl ? [{ type: "image", url: signed[i].signedUrl }] : [])),
  ];
  const { job } = await startWriting(project, user, "anime-photos", WRITING_USD.photos);
  let d: Omit<ElementSeen, "sig"> & { about?: string };
  try {
    const r = await forTask("script.handoff", () => callClaudeJson<Omit<ElementSeen, "sig"> & { about?: string }>({ system: photoReadRules(e.kind, keep.length, own, e.faceLight, people), turns: [{ role: "user", content }], schema: photoReadSchema(own), maxTokens: 6000, effort: "low" }));
    await succeedJob(job.id, { costUsd: claudeCost(r.usage), units: totalTokens(r.usage) });
    d = r.data;
  } catch (err) {
    await failJob(job.id, err);
    throw new UserError("ما قدرت أقرا صورك الحين؛ جرّب مرة ثانية.", 502);
  }
  if (!e.about.trim() && d.about) e.about = d.about.slice(0, 600);
  e.seen = { sig, look: (d.look || lookOf(e)).slice(0, 3000), ...(own ? { who: d.who, gender: d.gender, likeness: d.likeness, outfit: d.outfit, lower_body: d.lower_body } : {}) };
  // the look before the search is not the one that stands now: there is nothing to put back
  delete e.research?.was;
  await saveElement(project, e);
  return out;
}

/** A character's face in the work's style from its own pictures; `sheet`: its sheet follows by itself once the face is in. */
async function drawFace(project: FilmProject, user: User, state: AnimeState, e: AnimeElement, sheet = false) {
  const own = await ownPictures(project, user, e, isRealStyle(state.builder.style));
  if (!own?.face || !e.seen) throw new UserError("ارفع صورته أول (بنفس ملامحه وبستايلنا).", 409);
  const sig = e.seen.sig;
  if ((await assetsOf(project.id)).some((a) => a.kind === "image" && a.ref_key === faceKey(e.id) && a.meta?.sig === sig && a.status === "generating")) throw new UserError("وجهه ينرسم الحين؛ انتظره شوي.", 409);
  const style = findStyle(state.builder.style);
  const board = styleBoardOf(state.builder.style);
  const ask = { kind: "picture" as const, characters: characterCount(state) };
  const free = await giftCovers(project, ask);
  const then = async () => {
    // the work as it is now: the person may have changed it while the face was drawn
    const { data } = await db().from("film_projects").select("*").eq("id", project.id).single();
    const now = data ? (data as FilmProject) : null;
    const st = now && readAnimeState(now.intake);
    const el = st?.elements.find((x) => x.id === e.id);
    // (pictures changed meanwhile, or no face came: nothing is drawn by itself again)
    if (!now || !st || el?.seen?.sig !== sig || el.photoLook === "same" || el.faceLight || peopleOf(el) || !faceOf(await assetsOf(project.id), el)?.storage_path) return;
    await drawElement(now, user, st, e.id);
  };
  await startImage(project, user, { sheetId: faceKey(e.id), prompt: facePrompt(e.seen, style?.text ?? "Japanese 2D anime", own.keep.length, e.controls, !!board), refs: own.keep, ...(board ? { siteRefs: [board] } : {}), kind: "portrait", versionId: null, meta: { anime: true, sig, ...(sheet ? { then: "sheet" } : {}) }, ...(sheet ? { then } : {}), ...(free ? { gift: free } : {}) });
}

/** «🔎 ابحث»: the robot searches the topic the person set and writes the element's look from what it found. */
async function researchElement(project: FilmProject, user: User, state: AnimeState, e: AnimeElement, given: unknown) {
  const topic = String(given ?? "").replace(/\s+/g, " ").trim().slice(0, RESEARCH_TOPIC_MAX);
  if (!topic) throw new UserError("اكتب وش يبحث عنه (مثل: لبس تجار الأحساء قبل ١٠٠ سنة).", 400);
  const keeps = e.kind === "character" && !!e.seen?.likeness;
  const { job } = await startWriting(project, user, "anime-research", 0.3);
  let found: ReturnType<typeof readElementResearch>;
  let sources: string[];
  try {
    const r = await callClaudeSearch({
      system: elementResearchRules(e.kind, !!e.seen, peopleOf(e)),
      prompt: [`موضوع البحث: ${topic}`, `العنصر: ${e.name}${e.about ? ` — ${e.about}` : ""}`, `CURRENT LOOK:\n${lookOf(e) || "—"}`, `العمل (للسياق فقط): ${project.title}\n${state.brief.idea.slice(0, 1500)}`].join("\n\n"),
      maxUses: 5,
      maxTokens: 5000,
    });
    // paid whatever it says: the search was made
    await succeedJob(job.id, { costUsd: r.usd, units: 0 });
    found = readElementResearch(r.text);
    sources = r.sources;
  } catch (err) {
    await failJob(job.id, err);
    throw new UserError("ما قدرت أبحث الحين؛ جرّب مرة ثانية.", 502);
  }
  if (!found) throw new UserError("ما طلع من البحث وصف واضح؛ اكتب الموضوع بتفصيل أكثر.", 409);
  const was = e.research?.was ?? { look: lookOf(e), ...(keeps ? { outfit: e.controls?.outfit ?? "" } : {}) };
  setLook(e, found.look);
  // a character with his own face: the search dresses him, his features stay from his pictures
  if (keeps && found.outfit) e.controls = { ...e.controls, outfit: found.outfit };
  e.research = { topic, facts: found.facts, sources, was };
  await saveElement(project, e);
}

// ───────────── «⬆️ ارفع صورته»: the person's own picture as the element's ─────────────

const PIC_EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" };

/** One of the person's ready image uploads, read. */
async function readyUpload(userId: string, fileId: unknown) {
  if (!isUuid(fileId)) throw new UserError("ارفع الصورة أول.", 400);
  const { data: row } = await db().from("jawad_uploads").select("*").eq("id", String(fileId)).eq("user_id", userId).maybeSingle();
  if (!row || row.kind !== "image" || row.status !== "ready" || !row.storage_path) throw new UserError("الصورة ما انلقت أو ما جهزت. ارفعها من جديد.", 400);
  const mime = String(row.mime ?? "");
  const ext = PIC_EXT[mime];
  if (!ext) throw new UserError("ارفع الصورة PNG أو JPG أو WebP.", 400);
  const { data: blob, error: dl } = await storage.from(JAWAD_BUCKET).download(row.storage_path);
  if (dl || !blob) throw new UserError("تعذّر نسخ الصورة للمشروع؛ جرّب مرة ثانية.", 502);
  return { bytes: new Uint8Array(await blob.arrayBuffer()), mime, ext, name: String(row.file_name ?? "").slice(0, 120) };
}

/**
 * One of the person's ready image uploads becomes the element's (or version's) picture, chosen at once: it goes to the
 * generators as that element's reference exactly like a drawn one (a sheet of his own, a master, a photo), and a version
 * is drawn from it. Free: no generation.
 */
async function uploadElementPicture(project: FilmProject, userId: string, state: AnimeState, key: string, fileId: unknown) {
  const k = parseKey(String(key));
  const e = k && state.elements.find((x) => x.id === k.id);
  if (!k || !e || !e.versions.some((v) => v.v === k.v)) throw new UserError("العنصر ما انلقى.", 404);
  const { bytes, mime, ext, name } = await readyUpload(userId, fileId);
  const refKey = elementKey(k.id, k.v);
  const path = `${projectDir(project)}/anime/upload-${refKey}-${Date.now()}.${ext}`;
  const up = await storage.from(FILM_BUCKET).upload(path, bytes, { contentType: mime, upsert: false });
  if (up.error) throw up.error;
  await db().from("film_assets").update({ status: "generated" }).eq("project_id", project.id).eq("kind", "image").eq("ref_key", refKey).eq("status", "approved");
  const { error } = await db().from("film_assets").insert({ project_id: project.id, kind: "image", ref_key: refKey, storage_path: path, mime, bytes: bytes.length, status: "approved", meta: { anime: true, uploaded: true, fileName: name } });
  if (error) throw error;
}

// ───────────── the smart director: prompts ─────────────

const PROMPT_SCHEMA = { type: "object", additionalProperties: false, required: ["prompt"], properties: { prompt: S } } as const;

/** The scene's pictures, in the order they go to the generator (refs: up to the model's count; frames: start, end). */
function scenePictures(state: AnimeState, s: AnimeScene, assets: FilmAsset[]): { key: string; asset: FilmAsset }[] {
  return pictureKeys(s).flatMap((key) => {
    const asset = pictureOf(assets, key);
    return asset ? [{ key, asset }] : [];
  });
}

function sceneBrief(state: AnimeState, s: AnimeScene, pics: { key: string }[], run?: AnimeScene[], voiced = "", /** what the site adds after the prompt */ reserve = 0) {
  const limit = PROMPT_LIMIT[s.model] - reserve;
  const style = findStyle(s.builder.style);
  const real = isRealStyle(s.builder.style);
  const sheet = usesSheet(s);
  const els = s.elements.flatMap((key) => {
    const k = parseKey(key);
    const e = k && state.elements.find((x) => x.id === k.id);
    if (!k || !e) return [];
    const ver = e.versions.find((x) => x.v === k.v);
    const n = pics.findIndex((p) => p.key === key);
    const where = n < 0 ? "no picture: describe it fully in words" : sheet ? `PANEL ${n + 1} of the reference sheet` : s.mode === "frames" ? `it is in the ${n ? "END" : "START"} frame picture` : `reference picture <<<image_${n + 1}>>>`;
    const people = peopleOf(e);
    return [`- ${atOf(e, k.v)} (${people ? `GROUP OF ${people}` : e.kind}) — ${lookOf(e) || e.name}${ver?.note ? ` · THIS VERSION: ${ver.note}` : ""}${people ? ` · ${people} different people standing in one picture, extras of the place${e.faceLight ? " · FACE = LIGHT: every face is a soft white glow, never draw eyes or features" : ": each keeps his own face and clothes, nobody appears twice"}` : e.kind === "character" ? (e.faceLight ? " · FACE = LIGHT: its face is a soft white glow, never draw eyes or features" : real ? " · keep the real face of its picture exactly" : " · its picture has an eye strip: lock the eyes to it") : ""} · ${where}`];
  });
  const prev = s.after.map((id) => state.scenes.find((x) => x.id === id)).filter(Boolean) as AnimeScene[];
  const sound = s.sound && s.model !== "kling-4.5";
  const pal = pick(PALETTES, s.builder.palette);
  const gen = pick(GENRES, s.builder.genre);
  const pace = pick(PACES, s.builder.pace);
  return [
    `GENERATOR: ${VIDEO_MODELS[s.model].label} · LIMIT: ${limit} characters (never over) · TARGET: about ${Math.min(promptTarget(s.model, s.seconds), Math.floor(limit * 0.9))} characters · ${sound ? "it makes its own sound (dialogue and effects)" : "SILENT: it makes no sound"}`,
    `WAY IN: ${sheet ? `a REFERENCE SHEET of ${pics.length} numbered panels sent as the start frame (write the START FRAME = REFERENCE SHEET block and the INPUT MAP)` : s.mode === "refs" ? (pics.length ? "reference pictures, named by their tags" : "text only (no picture is drawn yet)") : s.mode === "frames" ? `start frame${pics.length > 1 ? " and end frame" : ""}` : "text only"}`,
    `LENGTH: ${s.seconds} seconds of film${sheet ? " (after the quarter-second sheet)" : ""} · SHAPE: ${state.brief.ratio}`,
    `STYLE: ${style?.name ?? s.builder.style} — ${style?.text ?? ""}`,
    `PALETTE: ${pal.id === "auto" ? "Auto — choose one that fits the scene" : pal.en}`,
    `GENRE: ${gen.id === "auto" ? "Auto — from the scene" : gen.en}`,
    `TEMPO: ${pace.id === "auto" ? "Auto — choose the cuts the scene needs" : pace.en}`,
    real ? `MOTION: ${REAL_FPS_LINE}` : `DRAWINGS: ${fpsLine(s.builder.fps)}`,
    ...(run && run.length > 1
      ? [`SCENES IN THIS ONE GENERATION (${run.length}, in order; times count from the start of the film${sheet ? ", after the sheet" : ""}):\n${groupLines(run)}`]
      : [
          `SCENE ${s.id} «${s.title}»: ${(run?.[0] ?? s).summary}`,
          `STATE IN: ${s.state_in || "—"}\nSTATE OUT: ${s.state_out || "—"}`,
        ]),
    prev.length ? `IT FOLLOWS: ${prev.map((p) => `${p.id} (ended: ${p.state_out || p.summary.slice(0, 200)})`).join("; ")}` : "",
    `ELEMENTS:\n${els.join("\n") || "- (none listed)"}`,
    run && run.length > 1 ? "" : (run?.[0] ?? s).dialogue.trim() ? `DIALOGUE (Modern Standard Arabic, word for word):\n${(run?.[0] ?? s).dialogue.trim()}` : "DIALOGUE: none",
    voiced,
    real ? REAL_SCENE_NOTE : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

/** Each scene of a one-generation group with its time window, states and lines. */
function groupLines(run: AnimeScene[]) {
  let t = 0;
  return run
    .map((x) => {
      const a = t;
      t += x.seconds;
      return [`— ${a.toFixed(1)}-${t.toFixed(1)} s · SCENE ${x.id} «${x.title}»: ${x.summary}`, `  STATE IN: ${x.state_in || "—"} · STATE OUT: ${x.state_out || "—"}`, x.dialogue.trim() ? `  DIALOGUE (Modern Standard Arabic, word for word):\n  ${x.dialogue.trim().replace(/\n/g, "\n  ")}` : "  DIALOGUE: none"].join("\n");
    })
    .join("\n");
}

/** The elements a scene calls, its characters (one each, whatever their versions) and its place's name. */
function sceneCast(state: AnimeState, s: AnimeScene) {
  const called = s.elements.flatMap((k) => state.elements.filter((e) => e.id === parseKey(k)?.id));
  // (a group is a crowd of the place, never one of the plan's coloured characters)
  const people = [...new Map(called.filter((e) => e.kind === "character" && !peopleOf(e)).map((e) => [e.id, { id: e.id, name: e.name }])).values()];
  const groups = [...new Map(called.filter(peopleOf).map((e) => [e.id, `«${e.name}»: ${peopleOf(e)} people`])).values()];
  return { called, people, groups, place: called.find((e) => e.kind === "location")?.name ?? "" };
}

/** What a prompt was written on: this plan, as it stands. */
const planSig = (a: FilmAsset) => createHash("sha1").update(JSON.stringify([a.id, a.meta?.plan ?? null])).digest("hex");
/** The scene a one-generation group's plan is kept under: a group of one scene is that scene, with its own plan. */
const planHome = (s: Pick<AnimeScene, "id">, run?: AnimeScene[]) => (run?.length === 1 ? run[0].id : s.id);
/** What the director planned by himself was planned for: a plan nobody approved is made again when the scenes change, or the voices it was timed on. */
const planFor = (run: AnimeScene[], voiced: string) => createHash("sha1").update(JSON.stringify([...run.map((x) => [x.title, x.summary, x.dialogue, x.state_in, x.state_out, x.seconds, x.elements]), ...(voiced === "none" ? [] : [voiced])])).digest("hex");
/** The plans the person watched and approved for the scenes of a run (scene id → its plan). */
const approvedPlans = async (projectId: string, run: AnimeScene[]) => approvedOf(await scenePlansOf(projectId, run.map((x) => x.id)));
const approvedOf = (all: Map<string, FilmAsset>) => new Map([...all].filter(([, a]) => a.status === "approved" && a.meta?.plan));

/**
 * The generation a plan or a recording belongs to: a scene, or one of the episode's coming one-generation groups (EP1-G1,
 * as «المخرج الذكي» would make it now; its place among the episode's groups is kept from here on). `replan`: the plan
 * changed — a generator that takes no reference video follows it through its prompt, so the director writes that again.
 */
async function planTarget(project: FilmProject, state: AnimeState, genId: unknown): Promise<{ s: AnimeScene; run?: AnimeScene[]; /** the scene or the group as it is kept */ held: { prompt?: string; voices?: false }; replan: () => Promise<void> }> {
  const id = String(genId);
  const ep = GROUP_KEY.test(id) ? state.episodes.find((e) => id.startsWith(`${e.id}-G`)) : undefined;
  const hit = ep ? (await settleRuns(project, state, ep, await assetsOf(project.id))).find((x) => x.g.id === id && x.run.length > 1) : undefined;
  if (ep && !hit) throw new UserError("مشاهد هذا التوليد تغيّرت؛ حدّث الصفحة وجرّب من جديد.", 409);
  const s = hit ? groupScene(hit.g.id, hit.run) : sceneOf(state, id);
  const held: { prompt?: string; voices?: false } = hit ? hit.g : s;
  const replan = async () => {
    if (!planBlock(s, s.seconds) || !held.prompt) return;
    if (hit) delete held.prompt;
    else forget(s);
    await saveState(project, state);
  };
  return { s, ...(hit ? { run: hit.run } : {}), held, replan };
}

/**
 * What the director is told of a generation's voices (the plan's shots and the prompt's are timed on them), and what he
 * knew by it. Voices that do not go with the video are laid on its mouths later: the shots leave them their time too.
 */
function voicesTold(state: AnimeState, s: AnimeScene, run: AnimeScene[] | undefined, voices: LineVoices) {
  const lines = linesOf(state.elements, run ?? [s], voices);
  return { text: voicesBrief(lines, !!voicesFor(s, run ?? [s], lines).pack), sig: voicesSig(lines) };
}

/** The director's plan of one generation — a scene, or a one-generation group of scenes (`run`) — kept under its id. */
async function writeScenePlan(project: FilmProject, user: User, state: AnimeState, s: AnimeScene, asked: PlanAsk = {}, run?: AnimeScene[], fast = s.builder.pace === OPENING_PACE, voiced = "", /** written in the background, and what follows it */ then?: () => Promise<void>): Promise<VideoPlan | undefined> {
  const { people, groups, place } = sceneCast(state, s);
  // the place's and objects' pictures: the plan's 3D models are built from them
  const assets = await assetsOf(project.id);
  const seen = new Set<string>();
  const sheets = s.elements.flatMap((key) => {
    const k = parseKey(key), e = k && state.elements.find((x) => x.id === k.id);
    const asset = e && e.kind !== "character" ? pictureOf(assets, key) : undefined;
    if (!e || !asset || seen.has(asset.id)) return [];
    seen.add(asset.id);
    return [{ asset, name: e.name, place: e.kind === "location" }];
  }).sort((a, b) => Number(b.place) - Number(a.place));
  // the scenes' plans the person approved in «المشاهد» go into the group's plan as they are
  const approved = run && run.length > 1 ? await approvedPlans(project.id, run) : new Map<string, FilmAsset>();
  const kept = [...approved].map(([id, a]) => `SCENE ${id} (its times count from this scene's own start):\n${planDigest(a.meta.plan as VideoPlan, aspectOf(state.brief.ratio))}`);
  const crowd = groups.length ? `GROUPS OF EXTRAS IN THE PLACE (never lettered characters: draw them as "crowd", or a few as grey people with mark "·" where the action needs them):\n${groups.map((g) => `- ${g}`).join("\n")}` : "";
  const body = run && run.length > 1 ? [`SCENES IN THIS ONE GENERATION (in order):\n${groupLines(run)}`, kept.length ? `PLANS THE CLIENT APPROVED FOR THESE SCENES (keep each one's shots, camera and blocking exactly, moved to its scene's window):\n${kept.join("\n\n")}` : "", crowd, voiced].filter(Boolean).join("\n\n") : [`${s.title}: ${s.summary}`, crowd, s.dialogue && `DIALOGUE:\n${s.dialogue}`, voiced, s.state_in && `AT THE START: ${s.state_in}`, s.state_out && `AT THE END: ${s.state_out}`].filter(Boolean).join("\n\n");
  const source = { ref_key: planHome(s, run), id: null, body, data: { duration_sec: s.seconds, ratio: state.brief.ratio, prompt: s.prompt, video_model: s.model, ...(fast ? { tempo: "opening" as const } : {}) } };
  if (!then) return makePlan(project, user, source, people, place, asked, sheets);
  await queuePlan(project, user, source, people, place, asked, sheets, then);
}

/** The plan a prompt would be written on: one the director made by himself for other words or voices no longer stands. */
async function standingPlan(projectId: string, home: string, plannedFor: string) {
  const kept = await planOf(projectId, home);
  return kept?.meta?.auto && kept.meta.auto !== plannedFor && kept.status !== "approved" ? null : kept;
}

async function writePrompts(project: FilmProject, user: User, state: AnimeState, scenes: AnimeScene[], runs?: Map<string, AnimeScene[]>) {
  const assets = await assetsOf(project.id);
  const { job } = await startWriting(project, user, "anime-prompt", WRITING_USD.prompt * scenes.length);
  let cost = 0;
  let tokens = 0;
  const held = await giftHeld(project);
  const [styled, voices] = await Promise.all([styleRefsOf(project.id).then((x) => x.length), lineVoices(project.id, state)]);
  try {
    await Promise.all(
      scenes.map(async (s) => {
        const pics = scenePictures(state, s, assets);
        // the plan comes before the prompt: a generation without one gets it from the director now (not the free film,
        // whose plan is not free), and the prompt is written ON it — its shots, times, camera path and blocking
        const run = runs?.get(s.id);
        const home = planHome(s, run);
        const voiced = voicesTold(state, s, run, voices);
        const plannedFor = planFor(run ?? [s], voiced.sig);
        if (!held) await planSettled(project.id, home);
        let kept = await standingPlan(project.id, home, plannedFor);
        let planned = kept?.meta?.plan as VideoPlan | undefined;
        // (a ready plan video the person put up has no plan to read: it stays as it is)
        if (!kept && !held) {
          planned = await writeScenePlan(project, user, state, s, {}, run, undefined, voiced.text).catch(() => undefined);
          if (planned) kept = await planOf(project.id, home);
          if (kept) await db().from("film_assets").update({ meta: { ...kept.meta, auto: plannedFor } }).eq("id", kept.id);
        }
        const planSec = await planSecondsOf(project.id, home, s);
        const cast = await castVideos(project, state, s, assets, planSec);
        const reserve = personRoom(s, cast.go, planSec > 0);
        const brief = [sceneBrief(state, s, pics, run, voiced.text, reserve), personBrief(cast.go), planned ? `CAMERA AND BLOCKING PLAN (the approved previs of this generation — keep its shots, their times and order, the camera path and lens of each, and where everyone stands and moves; write them as the prompt's shot list):\n${planDigest(planned, aspectOf(state.brief.ratio))}` : "", styled && s.mode !== "frames" && !usesSheet(s) ? "STYLE PICTURES: finished pictures of the client's own work go with this prompt, and the site names them itself. LOOK is one or two lines that agree with them; do not number or describe them." : ""].filter(Boolean).join("\n\n");
        // «قدرة المخرج الخارق»: the skills this scene needs, from the library
        const skills = await pickFilmSkills(`Anime studio: write ONE ${s.model} video prompt (${s.seconds} s) for this scene.\n${brief}`);
        cost += skills.usd;
        tokens += skills.tokens;
        const note = [FILM_SECRETS_DIRECTOR, filmSkillsNote(skills.ids)].filter(Boolean).join("\n\n");
        const r = await forTask("director.shots", () => callClaudeJson<{ prompt: string }>({ system: ANIME_PROMPT_RULES, turns: [{ role: "user", content: note ? `${brief}\n\n${note}` : brief }], schema: PROMPT_SCHEMA, maxTokens: Math.min(32000, Math.ceil(promptTarget(s.model, s.seconds) / 2.5) + 3000), effort: "medium" }));
        cost += claudeCost(r.usage);
        tokens += totalTokens(r.usage);
        keepPast(s);
        s.prompt = fitPrompt(r.data.prompt, s.model, reserve);
        s.promptModel = s.model;
        s.promptVoices = voiced.sig;
        if (kept?.meta?.plan) s.promptPlan = planSig(kept);
        else delete s.promptPlan;
      }),
    );
    await succeedJob(job.id, { costUsd: cost, units: tokens });
  } catch (e) {
    await failJob(job.id, e);
    throw new UserError("المخرج ما قدر يكتب البرومبت الحين؛ جرّب مرة ثانية.", 502);
  }
}

// ───────────── videos ─────────────

/** A seven-segment digit as SVG rects (no font is needed on the server). */
function digitSvg(d: number, x: number, y: number, w: number, h: number) {
  const segs = ["1111110", "0110000", "1101101", "1111001", "0110011", "1011011", "1011111", "1110000", "1111111", "1111011"][d] ?? "0000000";
  const t = Math.max(3, Math.round(w / 5));
  const r = [
    [x, y, w, t],
    [x + w - t, y, t, h / 2],
    [x + w - t, y + h / 2, t, h / 2],
    [x, y + h - t, w, t],
    [x, y + h / 2, t, h / 2],
    [x, y, t, h / 2],
    [x, y + h / 2 - t / 2, w, t],
  ];
  return r.map((q, i) => (segs[i] === "1" ? `<rect x="${q[0]}" y="${q[1]}" width="${q[2]}" height="${q[3]}" fill="#111"/>` : "")).join("");
}

/** Kling 4.5's reference sheet: the scene's pictures as numbered panels on one picture of the work's shape. */
async function panelSheet(project: FilmProject, sceneId: string, ratio: string, pics: FilmAsset[]): Promise<FilmAsset> {
  const [W, H] = ratio === "9:16" ? [1152, 2048] : ratio === "1:1" ? [1536, 1536] : [2048, 1152];
  const n = pics.length;
  let [cols, rows] = n <= 1 ? [1, 1] : n <= 2 ? [2, 1] : n <= 4 ? [2, 2] : n <= 6 ? [3, 2] : n <= 8 ? [4, 2] : [5, 2];
  if (H > W) [cols, rows] = [rows, cols];
  const gap = 12;
  const cw = Math.floor((W - gap * (cols + 1)) / cols);
  const ch = Math.floor((H - gap * (rows + 1)) / rows);
  const layers: { input: Buffer; left: number; top: number }[] = [];
  for (let i = 0; i < n; i++) {
    const f = await storage.from(FILM_BUCKET).download(pics[i].storage_path!);
    if (f.error) throw f.error;
    const img = await sharp(Buffer.from(await f.data.arrayBuffer())).resize({ width: cw, height: ch, fit: "contain", background: "#1a1a1f" }).png().toBuffer();
    const left = gap + (i % cols) * (cw + gap);
    const top = gap + Math.floor(i / cols) * (ch + gap);
    layers.push({ input: img, left, top });
    const b = Math.round(Math.min(cw, ch) * 0.12);
    const num = String(i + 1);
    const dw = Math.round(b * 0.45);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${b + 8}" height="${b + 8}"><rect width="${b + 8}" height="${b + 8}" rx="${b / 5}" fill="#f5d90a"/>${[...num].map((c, j) => digitSvg(Number(c), 4 + (b - dw * num.length - 4 * (num.length - 1)) / 2 + j * (dw + 4), 4 + b * 0.18, dw, b * 0.64)).join("")}</svg>`;
    layers.push({ input: Buffer.from(svg), left: left + 10, top: top + 10 });
  }
  const png = await sharp({ create: { width: W, height: H, channels: 3, background: "#0d0d10" } }).composite(layers).png().toBuffer();
  const path = `${projectDir(project)}/anime/sheet-${sceneId}-${Date.now()}.png`;
  const up = await storage.from(FILM_BUCKET).upload(path, png, { contentType: "image/png", upsert: true });
  if (up.error) throw up.error;
  const { data, error } = await db().from("film_assets").insert({ project_id: project.id, kind: "image", ref_key: `PANELS-${sceneId}`, storage_path: path, mime: "image/png", bytes: png.length, status: "approved", meta: { anime: true, panels: pics.map((p) => p.ref_key) } }).select().single();
  if (error) throw error;
  return data as FilmAsset;
}

const sceneOf = (state: AnimeState, id: unknown): AnimeScene => {
  const s = state.scenes.find((x) => x.id === id);
  if (!s) throw new UserError("المشهد ما انلقى.", 404);
  return s;
};

/** The quality the person chose, when it is one the site offers. */
const openResolution = (r: unknown): VideoResolution => ((VIDEO_OPEN_RESOLUTIONS as readonly string[]).includes(String(r)) ? (r as VideoResolution) : DEFAULT_VIDEO_RESOLUTION);

/** A scene's generation as the gift's rules read it. */
const videoAsk = (state: AnimeState, s: AnimeScene, resolution: string, takes: number, plan: boolean) => ({ kind: "video" as const, model: s.model, resolution, seconds: s.seconds, characters: characterCount(state), takes, plan });

/** How many takes a press asks for: 1 to MAX_TAKES. */
const takesOf = (n: unknown) => Math.max(1, Math.min(MAX_TAKES, Math.round(Number(n) || 1)));

/** «سعر الدورة»: does whoever pays for this work have it? (A series pays from its own wallet.) */
const courseBuyer = async (project: FilmProject, user: User) => !project.series_id && (await hasCoursePrice(await payerOf(project.id, user)));

/**
 * The page showed a price on its button (`shown`: «سعر الدورة»; missing: it showed none, and nothing is asked here). What these
 * generations take now is held to it before the director writes a word for them, and `check` holds the wallet to it as each one
 * is paid. `each`: every generation's own part of it, for those that wait their turn.
 */
async function agreedPrice(project: FilmProject, user: User, state: AnimeState, gens: PricedGen[], shown: unknown, takes = 1): Promise<{ each: number[]; check: (need: number) => void } | null> {
  const check = shownPrice(shown);
  if (!check) return null;
  const { prices, now } = await videosPrice(project, user, state, gens, takes);
  if (now > Number(shown)) throw new UserError(COURSE_PRICE_SAYS.higher(now), 409);
  return { each: prices.map((p) => Math.min(p, Number(shown))), check };
}

interface PricedGen { s: AnimeScene; run?: AnimeScene[]; wanted: VideoResolution }
/** What these generations take now: each one's own price, and what leaves the wallet for them (`now`: without what is free). */
async function videosPrice(project: FilmProject, user: User, state: AnimeState, gens: PricedGen[], takes = 1): Promise<{ prices: number[]; now: number }> {
  const payer = await payerOf(project.id, user);
  const [course, atCost, assets] = await Promise.all([courseBuyer(project, user), atCostFor(payer.id, payer.email), assetsOf(project.id), loadPricing()]);
  const drawn = (key: string) => !!pictureOf(assets, key);
  let now = 0;
  const prices: number[] = [];
  for (const { s, run, wanted } of gens) {
    const plan = await planSecondsOf(project.id, planHome(s, run), s);
    const ref = plan + (await castVideos(project, state, s, assets, plan)).seconds;
    const price = takes * (course ? courseHalalas(courseSentUsd(s, wanted, drawn, ref)) : priceOf(sentUsd(s, wanted, drawn, ref), "video", atCost));
    prices.push(price);
    // (what the free film or the course's trial covers takes nothing)
    if (!(await giftCovers(project, videoAsk(state, s, sentAs(s, wanted, drawn).resolution, takes, ref > 0)).catch(() => null))) now += price;
  }
  return { prices, now };
}

// ───────────── the price of a step, said before it ─────────────

/** What a paid step would take from the wallet now, in halalas. */
export interface StepPrice {
  total: number;
  /** its videos: never more than this is taken when it goes back as the action's `shown` */
  video: number;
  /** each generation it starts: its scenes, and what is asked for */
  made: { scenes: string[]; generator: VideoModel; resolution: VideoResolution; seconds: number }[];
  /** Claude's reading and writing for it, at what is held before it starts (settled to its real use after) */
  writing: number;
  pictures: number;
}

/** Nothing is written, made or saved here: the step's own rules are read on a copy of the work. */
async function stepPrice(project: FilmProject, user: User, live: AnimeState, of: AnimeAction): Promise<StepPrice> {
  const state = structuredClone(live);
  const payer = await payerOf(project.id, user);
  const [atCost, held] = await Promise.all([atCostFor(payer.id, payer.email), giftHeld(project), loadPricing()]);
  const out: StepPrice = { total: 0, video: 0, made: [], writing: 0, pictures: 0 };
  const write = async (usd: number, plan = false) => void (out.writing += !plan && (await giftCovers(project, { kind: "writing", usd })) ? 0 : priceOf(usd, "claude", atCost));
  const draw = async (usd: number, characters: number) => void (out.pictures += (await giftCovers(project, { kind: "picture", characters })) ? 0 : priceOf(usd, "image", atCost));
  const voices = await lineVoices(project.id, state);
  /** the prompts the director would write, each with the plan it has none of (`fresh`: a group that was never here) */
  const prompts = async (gens: { s: AnimeScene; run?: AnimeScene[]; fresh?: boolean }[]) => {
    if (!gens.length) return;
    await write(WRITING_USD.prompt * gens.length);
    if (held) return;
    for (const { s, run, fresh } of gens) if (fresh || !(await standingPlan(project.id, planHome(s, run), planFor(run ?? [s], voicesTold(state, s, run, voices).sig)))) await write(NEW_PLAN_USD, true);
  };
  const film = async (gens: PricedGen[], takes = 1) => {
    out.video = (await videosPrice(project, user, state, gens, takes)).now;
    const drawn = ((assets) => (key: string) => !!pictureOf(assets, key))(await assetsOf(project.id));
    out.made = gens.flatMap(({ s, run, wanted }) => Array.from({ length: takes }, () => ((sent) => ({ scenes: (run ?? [s]).map((x) => x.id), generator: s.model, resolution: sent.resolution, seconds: sent.durationSec }))(sentAs(s, wanted, drawn))));
  };
  switch (of.action) {
    case "script_write":
      await write(WRITING_USD.script);
      break;
    case "extract":
      await write(WRITING_USD.extract);
      break;
    case "element_draw":
    case "element_version": {
      const k = of.action === "element_draw" ? parseKey(String(of.key)) : { id: String(of.id), v: 2 };
      const e = elementOf(state, k?.id);
      const characters = e.kind === "character" ? characterCount(state) : 0;
      const photos = k!.v === 1 ? (await photosOf(project.id)).filter((a) => a.ref_key === e.id) : [];
      if (k!.v === 1 && !photos.length && !e.look.trim() && !e.about.trim() && !peopleOf(e)) throw new UserError("اكتب وصف العنصر أول، أو ارفع له صورة.", 400);
      if (photos.length) {
        const use = pictureUse(e, photos, isRealStyle(state.builder.style));
        const read = e.seen?.sig === use.sig;
        if (!read) await write(WRITING_USD.photos);
        if (use.face && !(read && faceOf(await assetsOf(project.id), e)?.storage_path)) await draw(IMAGE_ESTIMATE_USD.portrait, characters);
      }
      await draw(IMAGE_ESTIMATE_USD.sheet, characters);
      break;
    }
    case "scene_generate": {
      const s = sceneOf(state, of.id);
      if (state.scenes.length > 1 && held === "film") throw giftError("scenes");
      const wanted = openResolution(of.resolution);
      const takes = takesOf(of.takes);
      await giftCovers(project, videoAsk(state, s, wanted, takes, !!(await planVideoOf(project.id, s.id))));
      await film([{ s, wanted }], takes);
      await dropStale(project, state, s, held);
      if (promptFate(s) === "write") await prompts([{ s }]);
      break;
    }
    case "director_run": {
      const ep = state.episodes.find((e) => e.id === of.episode);
      const scenes = state.scenes.filter((s) => s.episode === of.episode);
      if (!ep || !scenes.length) throw new UserError("ما فيه مشاهد في هذي الحلقة.", 409);
      if (of.by === "scenes") ep.by = "scenes";
      else if (of.by) delete ep.by;
      const assets = await assetsOf(project.id);
      if (ep.by === "scenes") {
        const todo = toMake(scenes, new Set([...doneScenes(assets), ...busyScenes(assets)]));
        await checkGiftRun(project, state, todo, todo.length);
        await film(todo.map((s) => ({ s, wanted: DEFAULT_VIDEO_RESOLUTION })));
        await dropOutgrown(project, state, todo, assets);
        await prompts(todo.filter((s) => promptFate(s) === "write").map((s) => ({ s })));
        break;
      }
      const only = Array.isArray(of.scenes) ? of.scenes.map(String) : undefined;
      const runs = nextRuns(state, ep, assets, await approvedPlans(project.id, scenes), only);
      if (!runs.length) throw new UserError("مشاهد هذا التوليد انحذفت من الحلقة.", 409);
      await checkGiftRun(project, state, runs.flatMap((x) => x.run), runs.length, openResolution(of.resolution));
      const made = groupGens(runs, openResolution(of.resolution));
      await film(made.map((m) => ({ s: m.scene, run: m.run, wanted: m.wanted })));
      await dropStaleGroups(project, state, made, assets);
      await prompts(made.filter((m) => !m.scene.prompt).map((m) => ({ s: m.scene, run: m.run, fresh: !m.kept && m.run.length > 1 })));
      break;
    }
    case "video_final": {
      if (held) throw giftError("model", held);
      const a = (await assetsOf(project.id)).find((x) => x.id === of.assetId);
      if (!a || !klingDraftOpen(a)) throw new UserError("هذا الفيديو مو مسودة Kling 4.5 بدقة 480p، أو انتهت مدتها (١٤ يوم).", 409);
      const seconds = Math.max(3, Math.min(45, Math.round(Number(a.meta?.durationSec ?? 5))));
      const usd = videoCostUsd("kling-4.5", "1080p", seconds);
      out.video = (await courseBuyer(project, user)) ? courseHalalas(usd) : priceOf(usd, "video", atCost);
      out.made = [{ scenes: Array.isArray(a.meta?.scenes) ? a.meta.scenes.map(String) : [a.ref_key], generator: "kling-4.5", resolution: "1080p", seconds }];
      break;
    }
    default:
      throw new UserError("هذي الخطوة ما لها سعر.", 400);
  }
  out.total = out.video + out.writing + out.pictures;
  return out;
}

/** `check`: given what each take is about to take from the wallet, when the page showed a price (agreedPrice). */
async function startSceneVideo(project: FilmProject, user: User, state: AnimeState, s: AnimeScene, wanted: VideoResolution, takes = 1, run?: AnimeScene[], check?: (need: number) => void): Promise<string | undefined> {
  if (!s.prompt) throw new UserError("ما فيه برومبت لهذا المشهد بعد.", 409);
  const over = promptSize(s.model)(s.prompt) - PROMPT_LIMIT[s.model];
  if (over > 0) throw new UserError(`برومبتك أطول من حد ${VIDEO_MODELS[s.model].label} بـ${over} ${s.model === "pixverse-v7" ? "بايت" : "حرف"}؛ قصّره، أو اضغط «خل المخرج يكتب البرومبت» ويبقى برومبتك محفوظ جنبه.`, 409);
  if (!modesFor(s.model).includes(s.mode)) throw new UserError(`${VIDEO_MODELS[s.model].label} ما يقبل هذي الطريقة؛ غيّرها من أداة الأنمي.`, 409);
  const assets = await assetsOf(project.id);
  const pics = scenePictures(state, s, assets);
  if (s.mode === "frames" && !pics.length) throw new UserError("اختر صورة البداية من عناصرك (ولازم تكون مرسومة).", 409);
  let warning: string | undefined;
  if (s.mode === "refs" && pics.length < (s.refs.length ? s.refs : s.elements).slice(0, refsFor(s.model)).length) warning = "بعض العناصر ما لها صورة بعد؛ انوصفت بالكلام بدال صورتها.";
  // «📐 تخطيط بالكود»: the scene's approved plan goes as reference video 1, for the camera, the cuts and the blocking only
  // (a generator that takes no reference video — Kling —, start/end frames, or a plan too long for it: the plan does not go
  // as a video; the director wrote the prompt on it instead, see writePrompts)
  // (a group of one scene goes with that scene's own approved plan; a group of several with the group's)
  const home = planHome(s, run);
  const recorded = await planVideoOf(project.id, home);
  const plan = recorded && !planBlock(s, recorded.seconds) ? recorded : null;
  // «🎥 فيديو الشخص»: the videos of the real people its characters are drawn from go after the plan's, each for who he is only
  const cast = await castVideos(project, state, s, assets, plan?.seconds ?? 0);
  const size = promptSize(s.model);
  const room = PROMPT_LIMIT[s.model];
  const kept = personRoom(s, cast.go, !!plan) || (plan ? PLAN_GENERAL_NOTE_SHORT.length : 0);
  let prompt = s.prompt;
  // the person's own one recording of the dialogue goes as the reference sound (Kling takes none: it goes on in the edit)
  const track = !voiceBlock(s) && (await hasTrack(project.id, home)) ? await uploadedVoiceTrack(project, home, s.model) : null;
  if (track) prompt += size(prompt + voiceTrackNote(track)) <= room ? voiceTrackNote(track) : VOICE_TRACK_SHORT;
  // «الأصوات قبل التوليد»: else the lines' finished voices go, each named in the prompt where its line is said
  const voices = track ? {} : await lineVoices(project.id, state);
  const spoken = track ? [] : await checkVoices(project, state, s, run, voices);
  const sent = spoken.length ? await voiceFiles(project, home, s.model, spoken.filter((l) => l.ms), (key) => voices[key].path) : null;
  if (sent) prompt = withVoices(prompt, spoken, sent.pack, { room: room - kept, size });
  // «🎨 مراجع الستايل» first among the pictures (a start frame or Kling 4.5's sheet is a picture of the film itself)
  let refs = pics.map((p) => p.asset);
  if (s.mode !== "frames" && !usesSheet(s)) {
    const styled = await addStyleRefs(project.id, { prompt, refs, model: s.model, max: VIDEO_MODELS[s.model].maxImages, room: room - kept, size, drawn: !isRealStyle(s.builder.style) });
    ({ prompt, refs } = styled);
    warning = [warning, styled.warning].filter(Boolean).join(" ") || undefined;
  }
  if (plan) {
    const row = plan.plan ? await planOf(project.id, home) : null;
    const written = !!row && s.promptPlan === planSig(row);
    const at = (id: string) => refs.findIndex((a) => parseKey(a.ref_key)?.id === id) + 1;
    const noted = withPlanNote(prompt, { plan: plan.plan, legend: plan.legend, room: room - personRoom(s, cast.go, false), size, aspect: aspectOf(state.brief.ratio), drawn: !isRealStyle(s.builder.style), written, stale: !written && !!s.promptPlan, label: (a) => (at(a.id) ? `<<<image_${at(a.id)}>>>` : undefined) });
    if (noted.over) throw new UserError(`البرومبت طويل على ${VIDEO_MODELS[s.model].label} مع التخطيط؛ قصّره ${noted.over} حرف.`, 409);
    prompt = noted.prompt;
  }
  if (cast.go.length) {
    const note: PersonNote = { go: cast.go, from: plan ? 2 : 1, picture: (key) => refs.findIndex((a) => a.ref_key === key) + 1, voice: s.sound && !track && !sent, real: isRealStyle(s.builder.style) };
    const noted = withPersonNote(prompt, note, { room, size });
    if (noted.over) throw new UserError(`البرومبت طويل على ${VIDEO_MODELS[s.model].label} مع فيديو ${cast.go.map((g) => g.e.name).join(" و")}؛ قصّره ${noted.over} حرف، أو شيل علامة «ينرسل مع التوليد» من فيديوه في «العناصر».`, 409);
    prompt = noted.prompt;
  }
  // (as the page counts it for its price: sentAs)
  const { sheet, durationSec, resolution } = sentAs(s, wanted, (key) => pics.some((p) => p.key === key));
  if (track && track.seconds > durationSec) throw new UserError(`التسجيل ${Math.ceil(track.seconds)} ثانية والفيديو ${durationSec}؛ قصّر التسجيل أو طوّل المشهد.`, 409);
  const n = takesOf(takes);
  // (a real person's video is outside the free film and «لامحدود», as the plan's is: its seconds are billed)
  const withRefVideo = !!plan || cast.go.length > 0;
  const ask = videoAsk(state, s, resolution, n, withRefVideo);
  const free = await giftCovers(project, ask);
  const payer = await payerOf(project.id, user).catch(() => user);
  const course = !free && !project.series_id && (await hasCoursePrice(payer));
  // «لامحدود»: a running pass of another quality makes it free at its own quality. With «سعر الدورة» only while it really does:
  // past the pass's balance each take is made as the person chose it, at the price he saw for it
  const generatorId = generatorOfFilmModel(s.model);
  const fit = withRefVideo || free ? null : ((await passFit(payer.id, generatorId, { resolution, duration: durationSec }, undefined, "film").catch(() => null))?.resolution as VideoResolution | undefined);
  const qualityNow = async () => (fit && (!course || (await unlimitedTicket(payer.id, generatorId, { resolution: fit, duration: durationSec }, undefined, "film").catch(() => null))) ? fit : resolution);
  const { count } = await db().from("film_jobs").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("operation", VIDEO_OP).eq("status", "running");
  if ((count ?? 0) + n > MAX_VIDEOS_AT_ONCE) throw new UserError(`فيه ${count ?? 0} فيديوهات تتولد الحين (الحد ${MAX_VIDEOS_AT_ONCE})، انتظر شوي.`, 409);
  if (sheet) refs = [await panelSheet(project, s.id, state.brief.ratio, refs)];
  const frames = s.mode === "frames" || sheet;
  const meta = { model: s.model, durationSec, ratio: state.brief.ratio, generateAudio: s.sound && s.model !== "kling-4.5", anime: true, ...(frames ? { frames: true } : {}), ...(sheet ? { sheetMs: SHEET_HOLD_MS } : {}), ...(track ? { voiceTrack: track.path } : {}), ...(sent ? { voiceTracks: sent.paths, voiced: sent.pack.files.flat().map((l) => l.key) } : {}), ...(plan ? { refVideo: plan.path, refVideoKind: "plan" as const } : {}), ...(cast.go.length ? { castVideos: cast.paths } : {}), ...(withRefVideo ? { refVideoSec: (plan?.seconds ?? 0) + cast.seconds } : {}), ...(run ? { scenes: run.map((x) => x.id), sceneSec: run.map((x) => x.seconds) } : {}) };
  for (let i = 0; i < n; i++) await startOneTake(project, user, { id: s.id, model: s.model, prompt }, { ...meta, resolution: await qualityNow() }, refs, { gift: free ?? undefined, course, check }, sheetSeconds(s, durationSec, sheet));
  return warning;
}

async function startOneTake(project: FilmProject, user: User, s: Pick<AnimeScene, "id" | "model"> & { prompt: string }, meta: Record<string, unknown> & { model: AnimeScene["model"]; durationSec: number; resolution: VideoResolution; ratio: string; generateAudio: boolean; refVideo?: string; refVideoSec?: number; refVideoKind?: "plan"; castVideos?: string[] }, refs: FilmAsset[], pay: Pick<StartJobInput, "gift" | "course" | "check">, sheetSec = 0) {
  const { resolution, durationSec } = meta;
  const { data: asset, error } = await db().from("film_assets").insert({ project_id: project.id, kind: "video", ref_key: s.id, version_id: null, status: "generating", meta }).select().single();
  if (error) throw error;
  const { job, holdMs } = await startJob({
    projectId: project.id,
    user,
    service: "seedance",
    operation: VIDEO_OP,
    idempotencyKey: `video:${asset.id}`,
    estimateUsd: videoCostUsd(s.model, resolution, durationSec, meta.refVideoSec),
    units: durationSec,
    unit: "seconds",
    assetId: asset.id,
    ...pay,
    ...(pay.course && sheetSec ? { courseUsd: videoCostUsd(s.model, resolution, durationSec - sheetSec, meta.refVideoSec) } : {}),
    ...(meta.refVideo || meta.castVideos ? {} : { unlimited: { generatorId: generatorOfFilmModel(s.model), settings: { resolution, duration: durationSec }, hold: true } }),
  }).catch(async (e) => {
    await db().from("film_assets").delete().eq("id", asset.id);
    throw e;
  });
  after(() => countUse(project.user_id, "film.video_started"));
  if (holdMs && holdMs > 0) {
    const until = new Date(Date.now() + holdMs).toISOString();
    await db().from("film_assets").update({ meta: { ...meta, held: { until, prompt: s.prompt, refIds: refs.map((r) => r.id) } } }).eq("id", asset.id);
    return;
  }
  after(() => submitVideo(project, job.id, asset.id, { prompt: s.prompt, refs, ...meta }));
}

// ───────────── the smart director: an episode ─────────────

const doneScenes = (assets: FilmAsset[]) => new Set(assets.filter((a) => a.kind === "video" && ["generated", "approved"].includes(a.status) && a.storage_path).map((a) => a.ref_key));
const busyScenes = (assets: FilmAsset[]) => new Set(assets.filter((a) => a.kind === "video" && a.status === "generating").map((a) => a.ref_key));

/** The prompt leaves the box for the scene's earlier ones: the director writes another. */
const forget = (s: AnimeScene) => {
  keepPast(s);
  delete s.prompt;
};

/** A scene's prompt that no longer stands leaves the box before its video: a plan was made since, or voices its shot cannot hold. */
async function dropStale(project: FilmProject, state: AnimeState, s: AnimeScene, held: Awaited<ReturnType<typeof giftHeld>>) {
  // (the free film goes without plans; the 24-hour trial has the ready templates, written on and never sent as a video)
  const kept = held === "film" ? null : await planOf(project.id, s.id);
  if (kept?.meta?.plan && kept.status !== "approved" && s.promptPlan !== planSig(kept)) forget(s);
  await dropOutgrown(project, state, [s], await assetsOf(project.id));
}
/** «الأصوات قبل التوليد»: a voice made since that a shot cannot hold: the director times the scene on it.
 *  (The person's own words are never written over: they are told what to shorten.) */
async function dropOutgrown(project: FilmProject, state: AnimeState, scenes: AnimeScene[], assets: FilmAsset[]) {
  const voices = await lineVoices(project.id, state);
  for (const s of scenes) if (outgrown(s.prompt, s.promptVoices, await checkVoices(project, state, s, undefined, voices)) || (s.promptVoices && (await crowded(project, state, s, undefined, assets)))) forget(s);
}

/**
 * «حط صورتك مكان البطل» in a ready project (lib/film/anime-ready): its hero has another picture now, so the prompt the shot
 * came with tells him by that picture, no more by the first hero's hair and age. The first words stay beside the box.
 */
async function ownHero(project: FilmProject, state: AnimeState, scenes: AnimeScene[], assets?: FilmAsset[]): Promise<boolean> {
  const { ready } = state;
  if (!ready || !isReadyId(ready.id)) return false;
  const now = pictureOf(assets ?? (await assetsOf(project.id)), ready.hero);
  if (!now || now.meta?.ready === true) return false;
  let changed = false;
  for (const s of scenes) {
    const own = ownHeroPrompt(ready.id, s.prompt);
    if (!own) continue;
    keepPast(s);
    s.prompt = own;
    changed = true;
  }
  return changed;
}

/** No longer waiting its turn. */
const unqueue = (s: AnimeScene) => {
  delete s.queued;
  delete s.agreed;
  delete s.again;
};

/** «🎬 ولّد الحلقة»: every scene of the episode without a take is queued (all of them again when each has one: toMake); the prompts are written; the free ones start now. */
async function directorRun(project: FilmProject, user: User, state: AnimeState, episode: string, shown?: unknown) {
  const scenes = state.scenes.filter((s) => s.episode === episode);
  if (!scenes.length) throw new UserError("ما فيه مشاهد في هذي الحلقة.", 409);
  const assets = await assetsOf(project.id);
  const done = doneScenes(assets);
  const busy = busyScenes(assets);
  const todo = toMake(scenes, new Set([...done, ...busy]));
  await checkGiftRun(project, state, todo, todo.length);
  const price = await agreedPrice(project, user, state, todo.map((s) => ({ s, wanted: DEFAULT_VIDEO_RESOLUTION })), shown);
  await dropOutgrown(project, state, todo, assets);
  const missing = todo.filter((s) => promptFate(s) === "write");
  if (missing.length) await writePrompts(project, user, state, missing);
  await ownHero(project, state, todo, assets);
  todo.forEach((s, i) => {
    unqueue(s);
    s.queued = true;
    if (done.has(s.id) || busy.has(s.id)) s.again = true;
    if (price) s.agreed = price.each[i];
  });
  await saveState(project, state);
  const warning = await startQueued(project, user, state);
  return { ok: true as const, warning };
}

/** The free film's one generation holds every scene still to make: said before the director writes for it. */
async function checkGiftRun(project: FilmProject, state: AnimeState, todo: AnimeScene[], generations: number, resolution: VideoResolution = DEFAULT_VIDEO_RESOLUTION) {
  const held = await giftHeld(project);
  if (!held) return;
  const odd = todo.find((s) => s.model !== ANIME_GIFT.model) ?? todo[0];
  await giftCovers(project, { ...videoAsk(state, odd, resolution, 1, false), seconds: todo.reduce((n, s) => n + s.seconds, 0) });
  if (generations > 1) throw giftError("scenes", held);
}

/** What a group's prompt was written for: a change in any of it asks the director for a new one. */
function groupSig(run: AnimeScene[], approved: Map<string, FilmAsset>) {
  const text = JSON.stringify(run.map((x) => [x.id, x.title, x.summary, x.dialogue, x.state_in, x.state_out, x.seconds, x.elements, x.refs, x.mode, x.model, x.builder, x.sound]));
  const plans = run.flatMap((x) => (approved.has(x.id) ? [planSig(approved.get(x.id)!)] : []));
  return createHash("sha1").update(plans.length ? `${text}${plans.join()}` : text).digest("hex");
}

/** The episode's groups that have a video already, whatever came of it. */
const takenGroups = (ep: AnimeEpisode, assets: FilmAsset[]) => new Set(assets.filter((a) => a.kind === "video" && GROUP_KEY.test(a.ref_key) && a.ref_key.startsWith(`${ep.id}-G`)).map((a) => a.ref_key));

interface NextRun { g: EpisodeGroup; run: AnimeScene[]; /** the group was here before, for the same scenes and words (its plan and prompt stand) */ kept: boolean; /** kept, but for another generator: its prompt is written again */ moved?: true }
/** The generations an episode's scenes without a take would be made in now, each with its id. */
function nextRuns(state: AnimeState, ep: AnimeEpisode, assets: FilmAsset[], approved: Map<string, FilmAsset>, /** these scenes, whatever takes they have */ only?: string[]): NextRun[] {
  const covered = coveredScenes(assets);
  const scenes = state.scenes.filter((s) => s.episode === ep.id);
  const one = asOne(ep, scenes);
  const todo = only ? one.filter((s) => only.includes(s.id)) : toMake(one, covered);
  const taken = takenGroups(ep, assets);
  // a group made of the same scenes, words and settings keeps its id, plan and prompt (no new Claude call), made before or
  // not: made again, its videos are takes of the same group; a new one takes a free id
  const runs = episodeGroups(todo).map((run) => ({ run, sig: groupSig(run, approved) }));
  // (the same scenes on another generator stay the same group: the plan the person paid for stands, its prompt does not)
  const moved = (run: AnimeScene[]) => (ep.groups ?? []).find((g) => g.model !== run[0].model && g.sig === groupSig(asOne(ep, scenes, g.model).filter((s) => run.some((x) => x.id === s.id)), approved));
  const old = runs.map(({ run, sig }) => (ep.groups ?? []).find((g) => g.sig === sig) ?? moved(run));
  const reserved = new Set([...taken, ...(only ? (ep.groups ?? []).map((g) => g.id) : []), ...old.flatMap((g) => (g ? [g.id] : []))]);
  let n = 0;
  const nextId = () => {
    do n++;
    while (reserved.has(groupKey(ep.id, n)));
    reserved.add(groupKey(ep.id, n));
    return groupKey(ep.id, n);
  };
  return runs.map(({ run, sig }, i) => {
    const g = old[i];
    const now = { scenes: run.map((x) => x.id), model: run[0].model, sig };
    if (!g) return { g: { id: nextId(), ...now }, run, kept: false };
    if (g.sig === sig) return { g, run, kept: true };
    return { g: { id: g.id, ...now, ...(g.voices === false ? { voices: false as const } : {}) }, run, kept: true, moved: true as const };
  });
}
/** The same, kept on the episode: from here on each group has its id. A new group under an id used before starts clean. */
async function settleRuns(project: FilmProject, state: AnimeState, ep: AnimeEpisode, assets: FilmAsset[], only?: string[]): Promise<NextRun[]> {
  const todo = state.scenes.filter((s) => s.episode === ep.id);
  const runs = nextRuns(state, ep, assets, await approvedPlans(project.id, todo), only);
  const fresh = runs.filter((x) => !x.kept);
  for (const x of fresh) if (x.run.length > 1 && (ep.groups ?? []).some((g) => g.id === x.g.id)) await Promise.all([dropPlan(project.id, x.g.id), dropTrack(project.id, x.g.id)]);
  // (the ones made before stay, each with its prompt, to be made again)
  const taken = takenGroups(ep, assets);
  ep.groups = [...runs.map((x) => x.g), ...(ep.groups ?? []).filter((g) => (only || taken.has(g.id)) && !runs.some((x) => x.g.id === g.id))].slice(0, 40);
  if (fresh.length || runs.some((x) => x.moved)) await saveState(project, state);
  return runs;
}

/** The groups as the scenes they are generated as, with the quality each is made at. */
const groupGens = (runs: NextRun[], resolution: VideoResolution) =>
  runs.map(({ g, run, kept }) => {
    const scene: AnimeScene = { ...groupScene(g.id, run), ...(run.length > 1 && g.voices === false ? { voices: false as const } : {}), prompt: g.prompt, promptModel: g.prompt ? g.model : undefined, promptPlan: g.plan };
    return { g, run, kept, scene, wanted: scene.model === "kling-4.5" ? DEFAULT_VIDEO_RESOLUTION : resolution };
  });
/** A group's prompt that no longer stands is dropped from what is about to be made (the director writes it again). */
async function dropStaleGroups(project: FilmProject, state: AnimeState, made: ReturnType<typeof groupGens>, assets: FilmAsset[]) {
  // (as for a scene: a plan made since the prompt was written, and not approved to go as a video, asks for a new prompt)
  const planned = await scenePlansOf(project.id, made.filter((m) => m.run.length > 1 && m.scene.prompt).map((m) => m.g.id));
  for (const m of made) {
    const kept = planned.get(m.g.id);
    if (kept?.meta?.plan && kept.status !== "approved" && m.g.plan !== planSig(kept)) delete m.scene.prompt;
  }
  // (a group's prompt is always the director's: one written before the voices came knew of none)
  const voices = await lineVoices(project.id, state);
  for (const m of made) if (outgrown(m.scene.prompt, m.g.voiced ?? "none", await checkVoices(project, state, m.scene, m.run, voices)) || (await crowded(project, state, m.scene, m.run, assets))) delete m.scene.prompt;
}

/**
 * «🎬 ولّد الحلقة» on the one-generation path (the default): the episode's scenes without a take go in as few
 * generations as the generator allows (episodeGroups), each with one prompt the director writes for all its scenes.
 */
async function directorRunOne(project: FilmProject, user: User, state: AnimeState, episode: string, resolution: VideoResolution, shown?: unknown, only?: string[]) {
  const ep = state.episodes.find((e) => e.id === episode);
  const scenes = state.scenes.filter((s) => s.episode === episode);
  if (!ep || !scenes.length) throw new UserError("ما فيه مشاهد في هذي الحلقة.", 409);
  const assets = await assetsOf(project.id);
  const covered = coveredScenes(assets);
  for (const s of scenes) if (!covered.has(s.id)) unqueue(s);
  const one = asOne(ep, scenes);
  const todo = only ? one.filter((s) => only.includes(s.id)) : toMake(one, covered);
  if (!todo.length) throw new UserError("مشاهد هذا التوليد انحذفت من الحلقة.", 409);
  // (the free film goes without plans, and none of its scenes has one)
  await checkGiftRun(project, state, todo, episodeGroups(todo).length, resolution);
  const made = groupGens(await settleRuns(project, state, ep, assets, only), resolution);
  const price = await agreedPrice(project, user, state, made.map((m) => ({ s: m.scene, run: m.run, wanted: m.wanted })), shown);
  await dropStaleGroups(project, state, made, assets);
  const missing = made.filter((m) => !m.scene.prompt);
  if (missing.length) {
    await writePrompts(project, user, state, missing.map((m) => m.scene), new Map(missing.map((m) => [m.scene.id, m.run])));
    for (const m of missing) {
      m.g.prompt = m.scene.prompt;
      m.g.voiced = m.scene.promptVoices;
      if (m.scene.promptPlan) m.g.plan = m.scene.promptPlan;
      else delete m.g.plan;
    }
  }
  await saveState(project, state);
  let warning: string | undefined;
  for (const m of made) {
    try {
      warning = (await startSceneVideo(project, user, state, m.scene, m.wanted, 1, m.run, price?.check)) ?? warning;
    } catch (e) {
      warning = `${m.g.id} (${m.run.map((x) => x.id).join("، ")}): ${e instanceof Error ? e.message : "تعذّر"}`;
      break;
    }
  }
  return { ok: true as const, warning };
}

/** Scenes that have a take, or are in one being made: their own, or a one-generation group's that holds them. */
function coveredScenes(assets: FilmAsset[]) {
  const out = new Set<string>();
  for (const a of assets) {
    if (a.kind !== "video" || !(["generated", "approved", "generating"].includes(a.status))) continue;
    if (a.status !== "generating" && !a.storage_path) continue;
    const scenes = (a.meta as { scenes?: unknown } | null)?.scenes;
    if (GROUP_KEY.test(a.ref_key) && Array.isArray(scenes)) for (const x of scenes) out.add(String(x));
    else out.add(a.ref_key);
  }
  return out;
}

/** Starts every queued scene whose earlier scenes are done (called by the run and by the page's polling). */
export async function startQueued(project: FilmProject, user: User, state = animeState(project)): Promise<string | undefined> {
  const queued = state.scenes.filter((s) => s.queued);
  if (!queued.length) return;
  const assets = await assetsOf(project.id);
  const done = doneScenes(assets);
  const busy = busyScenes(assets);
  const ready = new Set(readyScenes(state.scenes, done));
  // (one asked for again has its take already, and so have the scenes before it)
  const free = queued.filter((s) => !busy.has(s.id) && (ready.has(s) || (s.again && s.after.every((a) => done.has(a) || !state.scenes.some((x) => x.id === a)))));
  let warning: string | undefined;
  let changed = false;
  for (const s of free) {
    try {
      // (one that waited is held to the price it was pressed at)
      warning = (await startSceneVideo(project, user, state, s, DEFAULT_VIDEO_RESOLUTION, 1, undefined, shownPrice(s.agreed))) ?? warning;
      unqueue(s);
      changed = true;
    } catch (e) {
      // too many at once, or coins: the scene stays queued and the next poll tries again; anything else stops it
      if (e instanceof UserError && e.status === 409 && /فيديوهات تتولد/.test(e.message)) break;
      unqueue(s);
      changed = true;
      warning = `${s.id}: ${e instanceof Error ? e.message : "تعذّر"}`;
      break;
    }
  }
  if (changed) await saveState(project, state);
  return warning;
}

// ───────────── «التسليمات»: the episode assembled ─────────────

export async function assemble(project: FilmProject, user: User, state: AnimeState, episode: string) {
  const ep = state.episodes.find((e) => e.id === episode);
  if (!ep) throw new UserError("الحلقة ما انلقت.", 404);
  const assets = await assetsOf(project.id);
  const scenes = state.scenes.filter((s) => s.episode === episode);
  const cut = episodeCut(scenes, assets.filter((a) => a.kind === "video"));
  if (!cut.length) throw new UserError("ما فيه مشاهد متولّدة في هذي الحلقة بعد.", 409);
  // the episode's name once: never «… الضربة الأخيرة · الضربة الأخيرة» when the project's title already says it
  const title = episodeTitle(project.title, ep.title);
  const id = await createEditorProject(project.user_id, { title, kind: "horizontal" });
  let p = await requireEditorProject(id, user.id);
  // a take whose scenes play in two places (one between them was made again) comes in once
  const items = [...new Set(cut.map((c) => c.take))].map((take) => {
    const held = take.meta?.scenes as string[] | undefined;
    const its = scenes.filter((x) => (held && GROUP_KEY.test(take.ref_key) ? held.includes(x.id) : x.id === take.ref_key));
    const name = its.length > 1 ? its.map((x) => x.id).join("+") : `${its[0].id} ${its[0].title}`;
    return { source: "film", id: take.id, durationMs: Number(take.meta?.durationSec ?? its.reduce((n, x) => n + x.seconds, 0)) * 1000, name: `${ep.title} · ${name}`.slice(0, 120) };
  });
  await importAssets(p, { items });
  p = await requireEditorProject(id, user.id);
  const tl = readTimeline(p.timeline);
  const views = await assetViews(p.id);
  const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);
  const shots = cut.flatMap(({ take, from, secs }) => {
    const a = views.find((x) => x.sourceId === take.id);
    // what is before it in the take is not in it: the reference sheet held at its opening, and the scenes that play elsewhere
    const skipMs = Math.round(Number(take.meta?.sheetMs ?? 0) + from * 1000) || null;
    // one generation of several scenes is cut where each scene ends, so every scene is a piece of its own
    const cutsMs = secs.slice(0, -1).map((_, i) => Math.round(sum(secs.slice(0, i + 1)) * 1000));
    return a ? [{ assetId: a.id, plannedMs: Math.round(sum(secs) * 1000), skipMs, cutsMs }] : [];
  });
  const cmds = firstCut(tl, shots, new Map(views.map((a) => [a.id, assetInfo(a)])), { title, ratio: state.brief.ratio });
  if (cmds.length) await runCommands(p, cmds, "film");
  state.deliverables = [...state.deliverables.filter((d) => d.episode !== episode), { episode, editorId: id, at: new Date().toISOString() }];
  await saveState(project, state);
  return id;
}

