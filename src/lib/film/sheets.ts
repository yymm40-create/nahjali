import type { GiftAsk } from "@config/anime-gift";
import { isSheetId } from "./sheet-id";
import { sheetNameFromBody } from "@/lib/film/sheet-name";
import { isAnimeProject, isAnimeStyle } from "@config/film-anime";
import { after } from "next/server";
import { maskPlatformFault } from "@/lib/platform-fault";
import { gptImageGenerator, gptImageModel, type GptImagePick } from "@config/jawad/gpt-image";
import { gptImagePickOf } from "@/lib/jawad/server/gpt-image-pick";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { callClaudeJson, claudeCost, totalTokens, type ClaudeTurn } from "./anthropic";
import { forTask, keepClaude } from "./claude-model";
import { addMessage, stageTurns } from "./conversation";
import { FILM_IMAGE_MODEL, generateFilmImage, IMAGE_ESTIMATE_USD, IMAGE_SIZES } from "./images";
import { failJob, JOB_STALE_MS, logReplyTokens, replyTokens, startJob, succeedJob } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmJob, type FilmProject } from "./types";
import { FILM_SECRETS_SHEETS } from "@config/film-secrets";
import { GENERATOR_FACTS, SHEET_APP_INTEGRATION, SHEET_MAKER_PROMPT, SHEET_MAKER_SCHEMA, STYLE_PLACEHOLDER } from "@config/film-prompts/sheet-maker";
import { STYLE_TEST_KEY, promptWithTestStyle, sheetEditHead, sheetEdits, styleTestPictures, testRefFor, type TestRefChoice } from "./style-test-ref";
import { findStyle, type FilmStyle } from "@config/film-styles";
import { blockingKey, blockingLegend, blockingPrompt, isBlockingKey, legendLine, type BlockingMark } from "./blocking";
import { projectKind } from "@config/film";
import { LESSON_SHEETS_NOTE, LESSON_STYLE_ID } from "@config/film-lesson";
import { adSheetsNote } from "@config/film-ad";
import { adPlanOf, brandText } from "./ad-brand";
import { sheetImpact } from "./impact";
import { withCharacterLayout } from "@config/film-prompts/character-sheet";
import { completeHandoff } from "./handoff-guard";
import { CONVERT_SHEETS, convertSheetPrompt, LIKENESS_SCHEMA, LIKENESS_SYSTEM, PORTRAITS_PER_PHOTO, portraitPrompt, type Likeness } from "@config/film-prompts/convert-person";

import { storage } from "@/lib/storage";
const STAGE = "sheets";
const SYSTEM = `${SHEET_MAKER_PROMPT}\n\n${SHEET_APP_INTEGRATION}\n\n${FILM_SECRETS_SHEETS}`;
const ESTIMATE_USD = 0.8;
const MAX_TOKENS = 32000;
export const MASTER_ID = "STY-00";
export const STYLE_TEST_ID = STYLE_TEST_KEY;
export const MAX_REFERENCE_UPLOADS = 4;
// Pictures generated at the same time (all the sheets together, plus a few style tests)
const MAX_IMAGES_AT_ONCE = 24;

// Prefixed so version numbers never collide with the screenwriter's deliverables of the same name
export type SheetKind = "sheet_understanding" | "sheet_questions" | "style_test" | "style" | "sheet_prompt" | "sheet_handoff";
// make: generated · as_is: the user's picture is final · reference: one picture to design the sheet from
// convert: 1–4 photos of a real person turned into the project's style by the approved method
// (config/film-prompts/convert-person.ts): each real photo becomes its own single image, and the sheet is made from the
// chosen single images only
export type MapChoice = "make" | "as_is" | "reference" | "convert";
const multiUpload = (c: MapChoice) => c === "convert";

/** Where a converted person's single images live («CHR-01:P»): never a sheet of their own, never in the library. */
export const portraitKey = (sheetId: string) => `${sheetId}:P`;
const isPortraitKey = (ref: string) => ref.endsWith(":P");
/** The real photos of a map item to convert, in the order they were given. */
const convertUploads = (assets: FilmAsset[], sheetId: string) =>
  assets.filter((a) => a.kind === "upload" && a.ref_key === sheetId && a.meta?.mode === "convert" && a.status === "uploaded");
/** The single image chosen for each real photo (one per photo, in the photos' order): the sheet's only references. */
export function chosenPortraits(assets: FilmAsset[], sheetId: string) {
  return convertUploads(assets, sheetId).flatMap((u) =>
    assets.filter((a) => a.kind === "image" && a.ref_key === portraitKey(sheetId) && a.meta?.from === u.id && a.status === "approved").slice(-1),
  );
}

export interface MapItem {
  id: string;
  kind: "master" | "character" | "environment" | "prop";
  name: string;
  coverage: string;
}

interface Reply {
  stage: number;
  content: string;
  notes: string;
  suggestion: string;
  questions: { question: string; options: string[] }[];
  sheet_map: MapItem[];
  prompt: string;
  sheet_id: string;
  references: { sheet_id: string; role: string }[];
  /** «صورتي كما هي» said in words: the map items whose own picture the person asked to use as it is, with no sheet */
  own_picture_ids?: string[];
}

export interface SheetVersion {
  id: string;
  kind: SheetKind;
  ref_key: string;
  version: number;
  body: string;
  data: {
    notes?: string;
    suggestion?: string;
    questions?: Reply["questions"];
    answers?: string[];
    sheet_map?: MapItem[];
    choices?: Record<string, MapChoice>;
    prompt?: string;
    references?: Reply["references"];
    styleId?: string;
    /** «صورة الاختبار مرجع»: on the approved style's row (src/lib/film/style-test-ref.ts) */
    testRef?: TestRefChoice;
    /** a sheet made from a real person's chosen single images (its pictures use only those) */
    convert?: boolean;
    portraits?: string[];
  };
  status: "draft" | "awaiting_approval" | "approved" | "superseded";
  stale: boolean;
  created_at: string;
}

const db = () => createAdminClient();

/** "@الأخ_الكبير" from a sheet's Arabic name. */
export const atName = (name: string) => "@" + name.trim().replace(/[\s@]+/g, "_").replace(/[^\p{L}\p{N}_-]/gu, "").slice(0, 40);

export async function sheetVersions(projectId: string) {
  const { data } = await db()
    .from("film_versions")
    .select("id,kind,ref_key,version,body,data,status,stale,created_at")
    .eq("project_id", projectId)
    .eq("stage", STAGE)
    .order("created_at", { ascending: true });
  return (data ?? []) as SheetVersion[];
}

export async function sheetAssets(projectId: string) {
  const { data } = await db()
    .from("film_assets")
    .select("*")
    .eq("project_id", projectId)
    .in("kind", ["image", "upload"])
    .neq("ref_key", "")
    .order("created_at", { ascending: true });
  return (data ?? []) as FilmAsset[];
}

const latest = (vs: SheetVersion[], kind: SheetKind, ref = "") => vs.filter((v) => v.kind === kind && v.ref_key === ref).at(-1);
const approvedMap = (vs: SheetVersion[]) => {
  const u = vs.filter((v) => v.kind === "sheet_understanding" && v.status === "approved").at(-1);
  return { map: u?.data.sheet_map ?? [], choices: u?.data.choices ?? {} };
};

/** Map items (after the master) that still need a prompt: not supplied "as is" and none delivered yet. */
export function pendingSheets(vs: SheetVersion[]) {
  const { map, choices } = approvedMap(vs);
  // a real person to convert gets his prompt from the site's method, never from the batch
  return map.filter((m) => m.id !== MASTER_ID && choices[m.id] !== "as_is" && choices[m.id] !== "convert" && !vs.some((v) => v.kind === "sheet_prompt" && v.ref_key === m.id));
}

// «كل الشيتات مع بعض»: after the master, every remaining sheet's prompt is written at once (one request per sheet,
// in parallel), instead of one sheet per reply
const BATCH_REQUEST = "اعتمد. اكتب برومبتات كل الشيتات الباقية دفعة واحدة";
const batchMessage = (items: MapItem[], masterImageId?: string) =>
  `${BATCH_REQUEST}: ${items.map((m) => `${m.id} (${m.name})`).join("، ")}` +
  (masterImageId ? `\nصورة الماستر ${MASTER_ID} المولّدة مرفقة هنا:\n[[image:${masterImageId}]]` : "");

/** The approved picture standing behind each sheet ID (a generated sheet or an upload kept as is). */
export function approvedImages(assets: FilmAsset[]) {
  const out: Record<string, FilmAsset> = {};
  for (const a of assets) if (a.status === "approved" && a.ref_key !== STYLE_TEST_ID && !isPortraitKey(a.ref_key)) out[a.ref_key] = a;
  return out;
}

/** Latest job of a kind for this project; a job stuck "running" past the limit is failed and released. */
export async function latestJob(projectId: string, operation: string, assetId?: string): Promise<FilmJob | null> {
  let q = db().from("film_jobs").select("*").eq("project_id", projectId).eq("operation", operation);
  if (assetId) q = q.eq("asset_id", assetId);
  const { data } = await q.order("created_at", { ascending: false }).limit(1).maybeSingle();
  const job = (data as FilmJob) ?? null;
  if (job?.status === "running" && Date.now() - new Date(job.started_at ?? job.created_at).getTime() > JOB_STALE_MS) {
    await failJob(job.id, "انتهى وقت الطلب قبل ما يكمل");
    return { ...job, status: "failed", error: "انتهى وقت الطلب قبل ما يكمل" };
  }
  return job;
}

/** Image jobs still running (style tests, sheets, a real person's single images), reaped if stale. */
export async function runningImageJobs(projectId: string) {
  const { data } = await db().from("film_jobs").select("*").eq("project_id", projectId).eq("operation", "sheet_image").eq("status", "running");
  const live: FilmJob[] = [];
  for (const j of (data ?? []) as FilmJob[]) {
    if (Date.now() - new Date(j.started_at ?? j.created_at).getTime() > JOB_STALE_MS) {
      await failJob(j.id, "انتهى وقت التوليد قبل ما يكمل");
      if (j.asset_id) await db().from("film_assets").update({ status: "failed", error: "انتهى وقت التوليد" }).eq("id", j.asset_id);
    } else live.push(j);
  }
  return live;
}

/** A real person's features being written from his photos («نوصف ملامحه»), reaped if stale: the page waits for them too. */
export async function runningLikeness(projectId: string) {
  const { data } = await db().from("film_jobs").select("*").eq("project_id", projectId).eq("operation", LIKENESS_OP).eq("status", "running");
  const live: FilmJob[] = [];
  for (const j of (data ?? []) as FilmJob[]) {
    if (Date.now() - new Date(j.started_at ?? j.created_at).getTime() > JOB_STALE_MS) {
      await failJob(j.id, "انتهى وقت الطلب قبل ما يكمل");
      if (j.asset_id) await setUploadMeta(j.asset_id, { likeness_state: "failed", likeness_error: "انتهى وقت الطلب" });
    } else live.push(j);
  }
  return live;
}

const addUserMessage = (projectId: string, content: string) => addMessage(projectId, STAGE, content);

/** The person behind a background job (who pays for what the chain starts next). */
async function jobUser(jobId: string) {
  const { data } = await db().from("film_jobs").select("user_id").eq("id", jobId).maybeSingle();
  return { id: String(data?.user_id ?? "") };
}
async function loadProject(projectId: string) {
  const { data } = await db().from("film_projects").select("*").eq("id", projectId).maybeSingle();
  return data as FilmProject | null;
}

/** Queues the sheet maker's next reply in the background. */
async function queueReply(project: FilmProject, user: { id: string; email?: string | null }, messageId: string, estimateUsd = ESTIMATE_USD) {
  const { count } = await db().from("film_jobs").select("id", { count: "exact", head: true }).like("idempotency_key", `${messageId}%`);
  const { job, created } = await startJob({
    projectId: project.id,
    user,
    service: "anthropic",
    operation: STAGE,
    idempotencyKey: count ? `${messageId}:retry${count}` : messageId,
    estimateUsd,
    units: 0,
    unit: "tokens",
  });
  if (created) after(keepClaude(() => runSheetReply(project.id, job.id)));
  return job.id;
}

export type SheetAction =
  | { action: "start" }
  | { action: "approve"; versionId: string; choices?: Record<string, MapChoice>; count?: number; useTest?: boolean }
  | { action: "answers"; versionId: string; answers: string[] }
  | { action: "revise"; text: string; versionId?: string; mode?: "edit" | "direct" }
  | { action: "retry" }
  | { action: "finish" }
  | { action: "test_styles"; styleIds: string[] }
  | { action: "choose_style"; styleId: string }
  | { action: "generate_image"; sheetId: string; count?: number; useTest?: boolean }
  // «تأكد من فهمي»: how the sheet maker understood an edit, before anything is written or drawn
  | { action: "understand_edit"; sheetId: string; text: string }
  | { action: "write_all" }
  | { action: "approve_all_prompts" }
  | { action: "approve_all_images" }
  | { action: "set_test_ref"; on: boolean; assetId?: string }
  /** «اعتمد المحدد»: these new pictures (one per sheet) */
  | { action: "approve_images"; assetIds: string[] }
  | { action: "approve_image"; assetId: string }
  /** «📐 صورة التموضع»: on (draw / redraw it from the place's approved sheet) or off (it stops going with the place) */
  | { action: "blocking"; sheetId: string; on: boolean; /** «✏️ صحّحها»: what to fix in the next drawing, in the person's words */ note?: string }
  | { action: "unapprove_image"; assetId: string }
  | { action: "reject_image"; assetId: string }
  | { action: "rename"; assetId: string; name: string }
  | { action: "remove_upload"; assetId: string }
  // «صورتي كما هي»: at any time after the map is approved, the person's own picture of an item stands as its picture,
  // with no sheet (assetId: which upload; none: the latest) — and back again («اصنع لها شيت»)
  | { action: "use_own_picture"; sheetId: string; assetId?: string }
  | { action: "sheet_from_picture"; sheetId: string }
  /** an edit of the approved map that was asked for but not approved: dropped, the approved map stays */
  | { action: "cancel_map_edit" }
  // «حوّل شخصية واقعية»: describe his photos and draw a single image of each (all, or the photos named)
  | { action: "convert_start"; sheetId: string; uploadIds?: string[] }
  /** more single images of one real photo; stylize: «طلعت شبه واقعية» */
  | { action: "convert_portraits"; uploadId: string; count?: number; stylize?: boolean }
  /** choose (or un-choose) a single image: one per real photo */
  | { action: "convert_pick"; assetId: string }
  /** the sheet from the chosen single images only */
  | { action: "convert_sheet"; sheetId: string; count?: number }
  /** «🧬 نسخة من العنصر»: a version of an approved element (another outfit, age, state, damage…) as its own new sheet */
  | { action: "make_version"; sheetId: string; note: string };

/** jobId: a reply being written now · images: pictures started by this action (the page follows them) · warning: done, but something to know. */
export type SheetResult = { jobId: string | null; images?: number; warning?: string; understanding?: string };

/** Pictures one press may start for a sheet (attempts side by side). */
export const MAX_ATTEMPTS_AT_ONCE = 5;
const attemptsOf = (n: unknown) => Math.max(1, Math.min(MAX_ATTEMPTS_AT_ONCE, Math.round(Number(n) || 1)));

export async function sheetAction(project: FilmProject, user: { id: string; email?: string | null }, input: SheetAction): Promise<SheetResult> {
  if (project.stage === "screenwriter") throw new UserError("اعتمد السيناريو أول.", 409);
  const versions = await sheetVersions(project.id);
  const assets = await sheetAssets(project.id);
  const convo = await latestJob(project.id, STAGE);
  const busy = () => {
    if (convo?.status === "running") throw new UserError("صانع الشيت يكتب ردّه الحين، انتظر شوي.", 409);
  };
  // A picture that can't start (coins, too many at once) never undoes the approval before it: the page keeps its
  // «ولّد الصورة» button to try again
  // «📎» on a sheet's card: this drawing's own choice to send the style test picture (none: the film's setting)
  const useTest = "useTest" in input && typeof input.useTest === "boolean" ? input.useTest : undefined;
  const tryImage = async (v: SheetVersion, count = 1) => {
    let images = 0;
    try {
      for (let i = 0; i < count; i++) {
        await generateSheet(project, user, v, assets, useTest);
        images++;
      }
      return { images };
    } catch (e) {
      if (e instanceof UserError) return { images, warning: `${images ? `بدأت ${images} صور، والباقي` : "انعتمد، لكن الصورة"} ما بدأت: ${e.message}` };
      throw e;
    }
  };

  switch (input.action) {
    case "start": {
      busy();
      const { count } = await db().from("film_messages").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("stage", STAGE);
      if (count) throw new UserError("صانع الشيت بدأ من قبل.", 409);
      const { data: handoff } = await db()
        .from("film_versions")
        .select("body")
        .eq("project_id", project.id)
        .eq("stage", "screenwriter")
        .eq("kind", "handoff")
        .eq("status", "approved")
        .order("version", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!handoff) throw new UserError("ما لقينا السيناريو المعتمد.", 409);
      // a handoff saved (nearly) empty before the guard: the approved screenplay goes with it
      const { data: screenplay } = await db().from("film_versions").select("body").eq("project_id", project.id).eq("stage", "screenwriter").eq("kind", "screenplay").eq("status", "approved").order("version", { ascending: false }).limit(1).maybeSingle();
      handoff.body = completeHandoff(handoff.body, screenplay?.body);
      // a lesson («🎓 درس لطلابك»): its fixed style and what its map holds are said before the map is planned
      const lesson = projectKind(project) === "lesson" ? `\n\n---\n${LESSON_SHEETS_NOTE}` : "";
      // an ad («📣 إعلان»): the brand's pictures (sent as themselves) and where they go on the map
      const ad = projectKind(project) === "ad" ? `\n\n---\n${adSheetsNote(await brandText(project.id), adPlanOf(project))}` : "";
      const id = await addUserMessage(project.id, `${handoff.body}\n\n---\n${GENERATOR_FACTS}${lesson}${ad}`);
      return { jobId: await queueReply(project, user, id) };
    }

    case "approve": {
      busy();
      const v = versions.find((x) => x.id === input.versionId);
      if (!v || v.status !== "awaiting_approval" || latest(versions, v.kind, v.ref_key)?.id !== v.id) {
        throw new UserError("«اعتمد» يعتمد آخر نسخة معروضة بس. حدّث الصفحة وجرّب.", 409);
      }
      if (v.kind === "sheet_understanding") {
        const jobId = await approveMap(project, user, v, input.choices ?? {}, assets);
        // the style was chosen before (the map edited later): a real person new to convert starts now
        const warning = await startAllConversions(project, user);
        return { jobId, ...(warning ? { warning } : {}) };
      }
      if (v.kind !== "sheet_prompt") throw new UserError("هذا العنصر ما يحتاج اعتماد.", 409);
      await setApproved(v, versions);
      // Approving a prompt starts its picture right away.
      // The master needs its picture first; the course moves on only after the master image is accepted
      const pic = await tryImage({ ...v, status: "approved" }, attemptsOf(input.count));
      if (v.ref_key === MASTER_ID) return { jobId: null, ...pic };
      // One by one (older projects): "اعتمد" asks for the next sheet. Written all at once: nothing more to ask for
      const others = versions.some((x) => x.kind === "sheet_prompt" && x.ref_key !== MASTER_ID && x.ref_key !== v.ref_key && x.status === "awaiting_approval");
      if (others || !pendingSheets(versions).length) return { jobId: null, ...pic };
      const id = await addUserMessage(project.id, "اعتمد");
      return { jobId: await queueReply(project, user, id), ...pic };
    }

    case "answers": {
      busy();
      const v = versions.find((x) => x.id === input.versionId);
      if (!v || v.kind !== "sheet_questions" || v.status !== "awaiting_approval") throw new UserError("هذي الأسئلة مو آخر نسخة.", 409);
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
        input.mode === "direct"
          ? "توجيه / أمر جديد:\n"
          : target?.kind === "sheet_prompt" && target.data.convert
            ? convertEditNote(target)
            : target?.kind === "sheet_prompt"
              ? `تعديل على ${target.ref_key}:\n`
              : "تعديل:\n";
      const id = await addUserMessage(project.id, prefix + text);
      return { jobId: await queueReply(project, user, id) };
    }

    case "retry": {
      if (convo?.status !== "failed") throw new UserError("ما فيه شي يحتاج إعادة.", 409);
      const { data: last } = await db()
        .from("film_messages")
        .select("id,role,content")
        .eq("project_id", project.id)
        .eq("stage", STAGE)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!last || last.role !== "user") throw new UserError("ما فيه شي يحتاج إعادة.", 409);
      // the old handoff request (it timed out): the handoff is now put together here, at once
      if (String(last.content ?? "").startsWith(FINISH_REQUEST)) {
        // (the failed job stays as it was: its balance was already given back)
        await maybeFinish(project, user);
        return { jobId: null };
      }
      return { jobId: await queueReply(project, user, last.id) };
    }

    case "finish": {
      // Every picture is approved but the project never reached the director (e.g. the handoff reply came
      // back as something else): ask the sheet maker for the handoff again. Not counted as an edit.
      busy();
      // Already moved on (e.g. a second press): nothing to do, the page goes to the director
      if (project.stage !== "sheets") return { jobId: null };
      const { map } = approvedMap(versions);
      const images = approvedImages(assets);
      const missing = map.filter((m) => !images[m.id]);
      if (!map.length || missing.length) throw new UserError(`باقي صور ما انعتمدت: ${missing.map((m) => m.name).join("، ")}`, 409);
      return { jobId: await maybeFinish(project, user) };
    }

    case "test_styles": {
      const test = latest(versions, "style_test");
      if (!test?.data.prompt) throw new UserError("برومبت لقطة الاختبار ما جهز للحين.", 409);
      // «ستوديو الأنمي»: only the basic anime styles
      const anime = isAnimeProject(project);
      const ids = [...new Set(input.styleIds)].filter((s) => findStyle(s) && (!anime || isAnimeStyle(s))).slice(0, 4);
      if (!ids.length) throw new UserError("اختر ستايل واحد على الأقل (٤ كحد أقصى).", 400);
      for (const styleId of ids) {
        const prompt = test.data.prompt.replace(STYLE_PLACEHOLDER, findStyle(styleId)!.text);
        await startImage(project, user, { sheetId: STYLE_TEST_ID, prompt, refs: [], kind: "test", versionId: test.id, meta: { styleId } });
      }
      return { jobId: null, images: ids.length };
    }

    case "choose_style": {
      busy();
      const style = findStyle(input.styleId);
      if (!style) throw new UserError("ستايل غير معروف.", 400);
      if (isAnimeProject(project) && !isAnimeStyle(style.id)) throw new UserError("ستوديو الأنمي يقبل ستايلات الأنمي بس.", 400);
      if (latest(versions, "style")?.status === "approved") throw new UserError("الستايل انقفل من قبل.", 409);
      if (!latest(versions, "style_test")) throw new UserError("لقطة الاختبار ما جهزت.", 409);
      await db().from("film_versions").insert({
        project_id: project.id, stage: STAGE, kind: "style", version: 1, body: style.text,
        data: { styleId: style.id }, status: "approved", approved_at: new Date().toISOString(), created_by: "user",
      });
      // «ستايل جاهز الماستر» (e.g. «ستايل نهج علي»): its master is taken as it is, never drawn, and every remaining sheet's
      // prompt is asked for at once (the owner, 12 December 2026); a failure to take it falls back to drawing the master
      const ready = style.master ? await addReadyMaster(project, style, versions) : null;
      // The course: the user sends the selected style text, stored and used verbatim
      const id = await addUserMessage(project.id, ready ? readyMasterMessage(style, ready, pendingSheets(versions)) : `الستايل المعتمد:\n${style.text}`);
      const jobId = await queueReply(project, user, id);
      // «حوّل شخصية واقعية»: with the style known, every real person's photos start turning into it now
      const warning = await startAllConversions(project, user);
      return { jobId, ...(warning ? { warning } : {}) };
    }

    case "blocking": {
      const { map } = approvedMap(versions);
      const item = map.find((m) => m.id === input.sheetId && m.kind === "environment");
      if (!item) throw new UserError("صورة التموضع للأماكن بس.", 400);
      const key = blockingKey(item.id);
      if (!input.on) {
        const off = assets.filter((a) => a.ref_key === key && a.kind === "image" && (a.status === "approved" || a.status === "generated")).map((a) => a.id);
        if (off.length) {
          const { error } = await db().from("film_assets").update({ status: "rejected" }).in("id", off);
          if (error) throw error;
        }
        return { jobId: null };
      }
      const place = approvedImages(assets)[item.id];
      if (!place?.storage_path) throw new UserError("اعتمد صورة المكان أول؛ صورة التموضع تنبني عليها.", 409);
      if (assets.some((a) => a.ref_key === key && a.status === "generating")) throw new UserError("صورة التموضع تتولد الحين.", 409);
      const legend = blockingLegend(map.filter((m) => m.kind === "character"));
      // each character's own approved picture goes along (after the place), so his letter lands on him and no one else
      const approved = approvedImages(assets);
      const sheets = legend.filter((l) => approved[l.id]?.storage_path).slice(0, 6);
      await startImage(project, user, {
        sheetId: key, prompt: blockingPrompt(item, legend, await approvedScreenplay(project.id), sheets.map((l) => l.mark), typeof input.note === "string" ? input.note.slice(0, 1500) : ""),
        refs: [place, ...sheets.map((l) => approved[l.id])], kind: "sheet", versionId: null,
        meta: { blocking_for: item.id, legend, at_name: atName(`${item.name} تموضع`), ...(typeof input.note === "string" && input.note.trim() ? { note: input.note.trim().slice(0, 1500) } : {}) },
      });
      return { jobId: null, images: 1 };
    }

    case "set_test_ref": {
      // «صورة الاختبار مرجع»: on or off, and which test picture of the chosen style — for the pictures drawn from now on
      const style = latest(versions, "style");
      if (!style || style.status !== "approved") throw new UserError("اعتمد الستايل أول.", 409);
      const on = input.on !== false;
      const pics = styleTestPictures(style, assets, (a) => Boolean(a.storage_path));
      const assetId = typeof input.assetId === "string" && input.assetId ? input.assetId : undefined;
      if (assetId && !pics.some((p) => p.id === assetId)) throw new UserError("هذي مو صورة اختبار للستايل المعتمد.", 400);
      if (on && !pics.length) throw new UserError("ما فيه صورة اختبار للستايل المعتمد.", 409);
      const testRef: TestRefChoice = { on, ...(assetId ? { assetId } : style.data.testRef?.assetId ? { assetId: style.data.testRef.assetId } : {}) };
      const { error } = await db().from("film_versions").update({ data: { ...style.data, testRef } }).eq("id", style.id);
      if (error) throw error;
      return { jobId: null };
    }

    case "convert_start": {
      const style = approvedStyle(versions);
      if (!style) throw new UserError("اعتمد الستايل أول؛ الصور الواقعية تتحول له.", 409);
      const n = await convertStart(project, user, input.sheetId, assets, style, input.uploadIds);
      if (!n) throw new UserError("ما فيه صور تنتظر التحويل.", 409);
      return { jobId: null, images: n };
    }

    case "convert_portraits": {
      const style = approvedStyle(versions);
      if (!style) throw new UserError("اعتمد الستايل أول.", 409);
      const up = assets.find((a) => a.id === input.uploadId && a.kind === "upload" && a.meta?.mode === "convert" && a.status === "uploaded");
      const likeness = up?.meta?.likeness as Likeness | undefined;
      if (!up || !likeness) throw new UserError("ملامح هذي الصورة ما انكتبت بعد.", 409);
      const count = Math.max(1, Math.min(MAX_ATTEMPTS_AT_ONCE, Math.round(Number(input.count) || PORTRAITS_PER_PHOTO)));
      let images = 0;
      try {
        for (let i = 0; i < count; i++) {
          await startImage(project, user, portraitJob(up, likeness, style, Boolean(input.stylize)));
          images++;
        }
      } catch (e) {
        if (!(e instanceof UserError) || !images) throw e;
        return { jobId: null, images, warning: `بدأت ${images} صور، والباقي ما بدأ: ${e.message}` };
      }
      return { jobId: null, images };
    }

    case "convert_pick": {
      const a = assets.find((x) => x.id === input.assetId);
      if (!a || a.kind !== "image" || !isPortraitKey(a.ref_key) || !a.storage_path || !["generated", "approved", "rejected"].includes(a.status)) throw new UserError("هذي الصورة ما تنختار.", 409);
      if (a.status === "approved") {
        await db().from("film_assets").update({ status: "generated" }).eq("id", a.id);
        return { jobId: null };
      }
      // one single image per real photo: choosing another puts the old one back with the attempts
      const older = assets.filter((x) => x.ref_key === a.ref_key && x.id !== a.id && x.meta?.from === a.meta?.from && x.status === "approved").map((x) => x.id);
      if (older.length) await db().from("film_assets").update({ status: "generated" }).in("id", older);
      await db().from("film_assets").update({ status: "approved" }).eq("id", a.id);
      return { jobId: null };
    }

    case "convert_sheet": {
      const picks = chosenPortraits(assets, input.sheetId);
      if (!picks.length) throw new UserError("اختر صورة فردية وحدة على الأقل؛ الشيت ينصنع منها، مو من الصورة الواقعية.", 409);
      const main = assets.find((a) => a.id === picks[0].meta?.from);
      const likeness = main?.meta?.likeness as Likeness | undefined;
      if (!likeness) throw new UserError("ملامح الصورة الأولى ما انكتبت.", 409);
      if (assets.some((a) => a.kind === "image" && a.ref_key === input.sheetId && a.status === "generating")) throw new UserError("صورة شيته تتولد الحين، انتظرها.", 409);
      const prompt = convertSheetPrompt(likeness, picks.length);
      const item = approvedMap(versions).map.find((m) => m.id === input.sheetId);
      const same = versions.filter((x) => x.kind === "sheet_prompt" && x.ref_key === input.sheetId);
      const old = same.filter((x) => x.status !== "superseded").map((x) => x.id);
      if (old.length) await db().from("film_versions").update({ status: "superseded" }).in("id", old);
      const body = `شيت «${item?.name ?? input.sheetId}» من ${picks.length > 1 ? `صوره الفردية المختارة (${picks.length})` : "صورته الفردية المختارة"} بس، بدون الصورة الواقعية: نفس الشخصية والستايل، والمتغير الخلفية والوقفات.\n\n${FENCE}\n${prompt}\n${FENCE}`;
      const { data: v, error } = await db().from("film_versions").insert({
        project_id: project.id, stage: STAGE, kind: "sheet_prompt", ref_key: input.sheetId, version: (same.at(-1)?.version ?? 0) + 1, body,
        data: { prompt, convert: true, portraits: picks.map((p) => p.id), references: [] }, status: "approved", approved_at: new Date().toISOString(), created_by: "assistant",
      }).select("id,kind,ref_key,version,body,data,status,stale,created_at").single();
      if (error) throw error;
      const r = await tryImage(v as SheetVersion, Math.max(1, Math.min(MAX_ATTEMPTS_AT_ONCE, Math.round(Number(input.count) || CONVERT_SHEETS))));
      if (!r.images) throw new UserError(r.warning?.replace(/^انعتمد، لكن الصورة ما بدأت: /, "") ?? "ما بدأت الصورة.", 409);
      return { jobId: null, ...r };
    }

    case "generate_image": {
      const prompt = versions.filter((v) => v.kind === "sheet_prompt" && v.ref_key === input.sheetId && v.status === "approved").at(-1);
      if (!prompt?.data.prompt) throw new UserError("اعتمد برومبت هذا الشيت أول.", 409);
      // A second press while its picture is still being made would pay for another one
      if (assets.some((a) => a.kind === "image" && a.ref_key === input.sheetId && a.status === "generating")) throw new UserError("صورته تتولد الحين، انتظرها.", 409);
      const r = await tryImage(prompt, attemptsOf(input.count));
      if (!r.images) throw new UserError(r.warning?.replace(/^انعتمد، لكن الصورة ما بدأت: /, "") ?? "ما بدأت الصورة.", 409);
      return { jobId: null, ...r };
    }

    case "understand_edit": {
      const text = String(input.text ?? "").trim();
      if (!text || text.length > 4000) throw new UserError("اكتب التعديل (٤٠٠٠ حرف كحد أقصى).", 400);
      const prompt = latest(versions, "sheet_prompt", input.sheetId);
      const item = approvedMap(versions).map.find((m) => m.id === input.sheetId);
      if (!prompt) throw new UserError("ما لقيت هذا الشيت.", 404);
      return { jobId: null, understanding: await understandEdit(project, user, { id: input.sheetId, name: item?.name ?? input.sheetId, prompt: prompt.data.prompt ?? prompt.body, text }) };
    }

    case "write_all": {
      busy();
      if (!approvedImages(assets)[MASTER_ID]) throw new UserError("اعتمد صورة الماستر أول.", 409);
      const pending = pendingSheets(versions);
      if (!pending.length) throw new UserError("كل الشيتات وصلت برومبتاتها.", 409);
      const id = await addUserMessage(project.id, batchMessage(pending));
      return { jobId: await queueReply(project, user, id, ESTIMATE_USD * pending.length) };
    }

    case "approve_all_prompts": {
      // Every delivered prompt still waiting is approved, and all their pictures are generated together
      busy();
      if (!approvedImages(assets)[MASTER_ID]) throw new UserError("اعتمد صورة الماستر أول.", 409);
      const ids = [...new Set(versions.filter((x) => x.kind === "sheet_prompt" && x.ref_key !== MASTER_ID).map((x) => x.ref_key))];
      const asIs = approvedMap(versions).choices;
      const waiting = ids.map((id) => latest(versions, "sheet_prompt", id)!).filter((x) => x.status === "awaiting_approval" && asIs[x.ref_key] !== "as_is");
      if (!waiting.length) throw new UserError("ما فيه برومبتات تنتظر الاعتماد.", 409);
      for (const v of waiting) await setApproved(v, versions);
      let images = 0;
      const problems: string[] = [];
      for (const v of waiting) {
        const r = await tryImage({ ...v, status: "approved" });
        images += r.images;
        if (r.warning) problems.push(r.warning);
      }
      const warning = problems.length ? `${waiting.length - images} من الصور ما بدأت: ${problems[0].replace(/^انعتمد، لكن الصورة ما بدأت: /, "")}` : undefined;
      const pending = pendingSheets(versions);
      if (!pending.length) return { jobId: null, images, warning };
      const id = await addUserMessage(project.id, batchMessage(pending));
      return { jobId: await queueReply(project, user, id, ESTIMATE_USD * pending.length), images, warning };
    }

    case "approve_all_images": {
      // The latest new picture of every sheet still without an approved one (the master is approved on its own first)
      const { map } = approvedMap(versions);
      const images = approvedImages(assets);
      const picks = map
        .filter((m) => m.id !== MASTER_ID && !images[m.id])
        .map((m) => assets.filter((a) => a.kind === "image" && a.ref_key === m.id && a.status === "generated").at(-1))
        .filter((a): a is FilmAsset => Boolean(a));
      if (!picks.length) throw new UserError("ما فيه صور جديدة تنتظر الاعتماد.", 409);
      for (const a of picks) {
        const item = map.find((m) => m.id === a.ref_key);
        const { error } = await db().from("film_assets").update({ status: "approved", meta: { ...a.meta, at_name: atName(item?.name ?? a.ref_key) } }).eq("id", a.id).eq("status", "generated");
        if (error) throw error;
      }
      // A reply being written now: the approval is kept, and the page finishes when it's done
      if (convo?.status === "running") return { jobId: convo.id };
      return { jobId: await maybeFinish(project, user) };
    }

    case "approve_images": {
      const ids = Array.isArray(input.assetIds) ? input.assetIds.filter((x): x is string => typeof x === "string") : [];
      const { map } = approvedMap(versions);
      const picks = ids.map((id) => assets.find((a) => a.id === id)).filter((a): a is FilmAsset => Boolean(a && a.kind === "image" && (a.status === "generated" || (a.status === "rejected" && a.storage_path)) && a.ref_key !== STYLE_TEST_ID));
      if (!picks.length) throw new UserError("حدّد صورة أو أكثر.", 400);
      for (const a of picks) {
        const item = map.find((m) => m.id === a.ref_key);
        // it stood on the person's own picture: a sheet again (their picture stays an upload, never «مرفوضة»)
        // (read again each time: two items going back in one press must not undo each other's choice)
        if (approvedMap(versions).choices[a.ref_key] === "as_is") await backToSheet(await sheetVersions(project.id), assets, a.ref_key);
        const older = assets.filter((x) => x.kind === "image" && x.ref_key === a.ref_key && x.id !== a.id && x.status === "approved").map((x) => x.id);
        if (older.length) await db().from("film_assets").update({ status: "rejected" }).in("id", older);
        await db().from("film_assets").update({ status: "approved", meta: { ...a.meta, at_name: keptName(assets, a.ref_key) ?? atName(item?.name ?? a.ref_key) } }).eq("id", a.id);
      }
      if (convo?.status === "running") return { jobId: convo.id };
      return { jobId: await maybeFinish(project, user) };
    }

    case "approve_image": {
      const a = assets.find((x) => x.id === input.assetId);
      // a rejected attempt can be taken back too (it stays under its sheet for that)
      if (!a || a.kind !== "image" || (a.status !== "generated" && !(a.status === "rejected" && a.storage_path)) || a.ref_key === STYLE_TEST_ID) throw new UserError("هذي الصورة ما تنعتمد.", 409);
      // The master's approval asks for every other sheet's prompt, so it waits for a reply being written now
      if (a.ref_key === MASTER_ID) busy();
      const { map } = approvedMap(versions);
      const item = map.find((m) => m.id === a.ref_key);
      // it stood on the person's own picture: a sheet again (their picture stays an upload, never «مرفوضة»)
      const wasOwn = await backToSheet(versions, assets, a.ref_key);
      const older = assets.filter((x) => x.kind === "image" && x.ref_key === a.ref_key && x.id !== a.id && x.status === "approved").map((x) => x.id);
      if (older.length) await db().from("film_assets").update({ status: "rejected" }).in("id", older);
      const name = keptName(assets, a.ref_key) ?? atName(item?.name ?? a.ref_key);
      await db().from("film_assets").update({ status: "approved", meta: { ...a.meta, at_name: name } }).eq("id", a.id);
      // «الرجوع الذكي»: a picture replaced after the director planned the shots → the shots drawn with it are listed
      if ((older.length || wasOwn) && project.stage !== "sheets" && a.ref_key !== MASTER_ID) after(() => sheetImpact(project, a.ref_key, name));
      const laterSheets = versions.some((x) => x.kind === "sheet_prompt" && x.ref_key !== MASTER_ID);
      if (convo?.status === "running") return { jobId: convo.id };
      if (a.ref_key === MASTER_ID && !laterSheets) {
        // The master is in: every other sheet's prompt is written now, all together
        const pending = pendingSheets(versions);
        const id = await addUserMessage(project.id, pending.length ? batchMessage(pending, a.id) : `اعتمد\nصورة الماستر ${MASTER_ID} المولّدة مرفقة هنا:\n[[image:${a.id}]]`);
        return { jobId: await queueReply(project, user, id, ESTIMATE_USD * Math.max(1, pending.length)) };
      }
      return { jobId: await maybeFinish(project, user) };
    }

    case "unapprove_image": {
      // The user can always take an approval back, then generate another picture or send another edit
      const a = assets.find((x) => x.id === input.assetId);
      if (!a || a.kind !== "image" || a.status !== "approved") throw new UserError("هذي الصورة مو معتمدة.", 409);
      const { error } = await db().from("film_assets").update({ status: "generated" }).eq("id", a.id);
      if (error) throw error;
      // Not every sheet is approved any more: the project is back with the sheet maker
      if (project.stage === "director") await db().from("film_projects").update({ stage: "sheets" }).eq("id", project.id);
      return { jobId: null };
    }

    case "reject_image": {
      const a = assets.find((x) => x.id === input.assetId);
      if (!a || a.kind !== "image") throw new UserError("ما لقينا الصورة.", 404);
      await db().from("film_assets").update({ status: "rejected" }).eq("id", a.id);
      return { jobId: null };
    }

    case "remove_upload": {
      const a = assets.find((x) => x.id === input.assetId);
      if (!a || a.kind !== "upload" || a.status !== "uploaded") throw new UserError("ما لقينا الصورة.", 404);
      const { error } = await db().from("film_assets").update({ status: "rejected" }).eq("id", a.id);
      if (error) throw error;
      return { jobId: null };
    }

    case "use_own_picture": {
      const done = await takeOwnPicture(project, versions, assets, input.sheetId, input.assetId);
      // the sheet maker reads it with the person's next message (no reply is asked for)
      await addUserMessage(project.id, ownPictureNote(done.item));
      // a reply being written now: the choice is kept, and the page finishes when it's done
      if (convo?.status === "running") return { jobId: convo.id };
      return { jobId: await maybeFinish(project, user) };
    }

    case "sheet_from_picture": {
      busy();
      const item = approvedMap(versions).map.find((m) => m.id === input.sheetId);
      const choice = item ? await backToSheet(versions, assets, item.id) : null;
      if (!item || !choice) throw new UserError("هذا العنصر مو معتمد بصورتك كما هي.", 409);
      // not every item has its picture any more: the project is back with the sheet maker
      if (project.stage === "director") await db().from("film_projects").update({ stage: "sheets" }).eq("id", project.id);
      if (choice === "convert") return { jobId: null };
      // its sheet was never described: asked for now (written alone, drawn by itself); described before: «ولّد» on its card
      if (versions.some((v) => v.kind === "sheet_prompt" && v.ref_key === item.id)) return { jobId: null };
      if (!approvedImages(assets)[MASTER_ID]) return { jobId: null, warning: "وصف شيتها ينكتب مع باقي الشيتات بعد اعتماد الماستر." };
      const marks = choice === "reference" ? assets.filter((a) => a.kind === "upload" && a.ref_key === item.id && a.status !== "rejected").slice(-1).map((u) => `[[image:${u.id}]]`).join(" ") : "";
      const id = await addUserMessage(project.id, `${batchMessage([item])}\n${item.id} (${item.name}): غيّرت رأيي، ما أبي صورتي كما هي؛ اصنع الشيت${marks ? ` من صورتي بستايل المشروع: ${marks}` : " بستايل المشروع."}`);
      return { jobId: await queueReply(project, user, id) };
    }

    case "cancel_map_edit": {
      busy();
      const last = latest(versions, "sheet_understanding");
      const approved = versions.some((v) => v.kind === "sheet_understanding" && v.status === "approved");
      if (!last || last.status !== "awaiting_approval" || !approved) throw new UserError("ما فيه تعديل خريطة ينتظر الاعتماد.", 409);
      const { error } = await db().from("film_versions").update({ status: "superseded" }).eq("id", last.id).eq("status", "awaiting_approval");
      if (error) throw error;
      await addUserMessage(project.id, "ملاحظة: تراجعت عن تعديل الخريطة الأخير؛ الخريطة المعتمدة قبله باقية كما هي، وكل اللي اعتمدته محفوظ.");
      return { jobId: await maybeFinish(project, user) };
    }

    case "make_version": {
      busy();
      const note = String(input.note ?? "").trim();
      if (note.length < 2 || note.length > 600) throw new UserError("اكتب وش يتغيّر في هالنسخة (٦٠٠ حرف كحد أقصى).", 400);
      const plan = versionPlan(versions, assets, input.sheetId, note);
      const { error: mapError } = await db().from("film_versions").update({ data: { ...plan.understanding.data, sheet_map: plan.map } }).eq("id", plan.understanding.id);
      if (mapError) throw mapError;
      const { data: v, error } = await db().from("film_versions").insert({
        project_id: project.id, stage: STAGE, kind: "sheet_prompt", ref_key: plan.item.id, version: 1, body: plan.body,
        data: { prompt: plan.prompt, references: [{ sheet_id: plan.from.id, role: "identity — the same subject, only the listed change" }] }, status: "approved", approved_at: new Date().toISOString(), created_by: "user",
      }).select("id,kind,ref_key,version,body,data,status,stale,created_at").single();
      if (error) throw error;
      // the sheet maker reads it with the person's next message (no reply is asked for)
      await addUserMessage(project.id, `ملاحظة: سويت نسخة من «${plan.from.name}» (${plan.from.id}) باسم ${plan.item.id} «${plan.item.name}»: ${note}`);
      // a project already with the director: back to the sheets until the new version's picture is approved
      if (project.stage === "director") await db().from("film_projects").update({ stage: "sheets" }).eq("id", project.id);
      const r = await tryImage(v as SheetVersion);
      return { jobId: null, ...r };
    }

    case "rename": {
      const a = assets.find((x) => x.id === input.assetId);
      if (!a || a.status !== "approved") throw new UserError("الاسم يتغيّر للمراجع المعتمدة بس.", 409);
      const name = atName(String(input.name ?? "").replace(/^@/, ""));
      if (name.length < 2) throw new UserError("اكتب اسم صحيح.", 400);
      const clash = assets.some((x) => x.id !== a.id && x.status === "approved" && x.meta?.at_name === name);
      if (clash) throw new UserError("هذا الاسم مستخدم لمرجع ثاني.", 409);
      await db().from("film_assets").update({ meta: { ...a.meta, at_name: name } }).eq("id", a.id);
      return { jobId: null };
    }
  }
}

/** The name the item's approved picture carries now (the director already writes it): kept when the picture is replaced. */
const keptName = (assets: FilmAsset[], sheetId: string) =>
  assets.filter((a) => a.ref_key === sheetId && a.status === "approved").map((a) => a.meta?.at_name).find((n): n is string => typeof n === "string" && n.length > 1);

/**
 * An item that stood on the person's own picture «كما هي» becomes a sheet again (a sheet picture approved for it, or
 * «اصنع لها شيت»): their pictures stay, as uploads, with the choice they had before. Returns that choice (null: it was
 * not standing on their picture).
 */
/** «🧬 نسخة من العنصر»: the new map item, its prompt and the map with it (pure, tested). The version's ID is the
 * element's own with «-V2», «-V3»… so a character's version stays a character («CHR-01-V2»), a prop a prop. */
export function versionPlan(versions: SheetVersion[], assets: FilmAsset[], sheetId: string, note: string) {
  const understanding = versions.filter((v) => v.kind === "sheet_understanding" && v.status === "approved").at(-1);
  const map = understanding?.data.sheet_map ?? [];
  const from = map.find((m) => m.id === sheetId);
  if (!understanding || !from || from.id === MASTER_ID) throw new UserError("اختر عنصر معتمد من الخريطة (مو الماستر).", 404);
  if (!approvedImages(assets)[from.id]) throw new UserError("اعتمد صورة هذا العنصر أول؛ النسخة تنصنع منها.", 409);
  const root = from.id.replace(/-V\d+$/, "");
  let n = 2;
  while (map.some((m) => m.id === `${root}-V${n}`)) n++;
  const short = note.replace(/\s+/g, " ").slice(0, 40);
  const item: MapItem = { id: `${root}-V${n}`, kind: from.kind, name: `${from.name.replace(/ — نسخة:.*$/, "")} — نسخة: ${short}`, coverage: note };
  const base = versions.filter((v) => v.kind === "sheet_prompt" && v.ref_key === from.id && v.status === "approved").at(-1)?.data.prompt ?? "";
  const prompt = [
    `A VERSION of the attached reference ${from.kind === "character" ? "character" : from.kind === "prop" ? "object" : from.kind === "environment" ? "place" : "subject"}: the SAME ${from.kind === "character" ? "person — identical face, eyes, hair, skin tone, age and body proportions unless the change says otherwise" : "design, shape, proportions and identity"}, in the same art style.`,
    `ONLY THIS CHANGES: ${note}`,
    "Everything the change does not mention stays exactly as in the reference.",
    base ? `\nThe original description, for everything that stays:\n${base}` : "",
  ].filter(Boolean).join("\n");
  const body = `🧬 نسخة من «${from.name}» (${from.id}): ${note}\n\n${FENCE}\n${prompt}\n${FENCE}`;
  return { understanding, map: [...map, item], item, from, prompt, body };
}

async function backToSheet(versions: SheetVersion[], assets: FilmAsset[], sheetId: string): Promise<MapChoice | null> {
  const mapV = versions.filter((v) => v.kind === "sheet_understanding" && v.status === "approved").at(-1);
  const plan = mapV ? backToSheetPlan(mapV.data.choices ?? {}, assets, sheetId) : null;
  if (!mapV || !plan) return null;
  for (const u of plan.uploads) {
    const { error } = await db().from("film_assets").update({ status: "uploaded", meta: u.meta }).eq("id", u.id);
    if (error) throw error;
  }
  const { error } = await db().from("film_versions").update({ data: { ...mapV.data, choices: { ...(mapV.data.choices ?? {}), [sheetId]: plan.choice } } }).eq("id", mapV.id);
  if (error) throw error;
  return plan.choice;
}

/**
 * What going back to a sheet changes (nothing written here): the item's choice — the one it had before «صورتي كما هي»
 * (a real person's photos go back to «حوّل»), else a sheet designed from the picture — and every picture of the
 * person's as an upload again, never «مرفوضة». null: the item is not standing on their picture.
 */
export function backToSheetPlan(choices: Record<string, MapChoice>, assets: FilmAsset[], sheetId: string) {
  if (choices[sheetId] !== "as_is") return null;
  const ups = assets.filter((a) => a.kind === "upload" && a.ref_key === sheetId && a.status !== "rejected");
  const was = ups.map((u) => u.meta?.was).find((w): w is MapChoice => w === "reference" || w === "convert" || w === "make");
  const choice: MapChoice = was ?? (ups.length ? "reference" : "make");
  const uploads = ups.map((u) => {
    const meta = { ...(u.meta ?? {}) } as Record<string, unknown>;
    // the use it had before it stood for the item (a reference, a real person's photo); a picture given only «كما هي»
    // becomes the sheet's reference — except for an item that is made from nothing, where it is kept and not used
    const mode = typeof meta.was_mode === "string" ? meta.was_mode : meta.mode === "as_is" || !meta.mode ? (choice === "reference" ? "reference" : "as_is") : meta.mode;
    delete meta.was;
    delete meta.was_mode;
    delete meta.at_name;
    return { id: u.id, meta: { ...meta, mode } };
  });
  return { choice, uploads };
}

/**
 * The map item for a sheet the sheet maker added after the map was approved (it has a prompt, no place on the map):
 * its kind from its ID, its name from the first line of its description. null: no such sheet.
 */
export function mapItemFromPrompt(sheetId: string, versions: Pick<SheetVersion, "kind" | "ref_key" | "body">[]): MapItem | null {
  if (!isSheetId(sheetId) || sheetId === MASTER_ID) return null;
  const v = versions.filter((x) => x.kind === "sheet_prompt" && x.ref_key === sheetId).at(-1);
  if (!v) return null;
  return { id: sheetId, kind: sheetId.startsWith("CHR-") ? "character" : sheetId.startsWith("PRP-") ? "prop" : "environment", name: sheetNameFromBody(v.body) || sheetId, coverage: "" };
}

const ownPictureNote = (item: MapItem) => `ملاحظة: ${item.id} (${item.name}) اعتمدت له صورتي كما هي، بدون شيت. لا تكتب له برومبت إلا إذا طلبت شيته من جديد.`;

/**
 * «صورتي كما هي»: the person's own picture of a map item becomes its approved picture, at any time after the map is
 * approved — whatever was chosen for it on the map and whatever sheets were drawn (they stay under its card, and can be
 * approved again). The name the director already writes for the item is kept.
 */
async function takeOwnPicture(project: FilmProject, versions: SheetVersion[], assets: FilmAsset[], sheetId: string, assetId?: string) {
  const mapV = versions.filter((v) => v.kind === "sheet_understanding" && v.status === "approved").at(-1);
  const inMap = mapV?.data.sheet_map?.find((m) => m.id === sheetId);
  // a sheet added after the map was approved (its card shows, it is not on the map): it joins the map here
  const item = inMap ?? mapItemFromPrompt(sheetId, versions);
  if (!mapV || !item) throw new UserError("ما لقيت هذا العنصر في الخريطة المعتمدة.", 404);
  const sheetMap = inMap ? mapV.data.sheet_map ?? [] : [...(mapV.data.sheet_map ?? []), item];
  if (item.id === MASTER_ID) throw new UserError("الماستر يتصنع دائمًا؛ هو مرجع الستايل لكل الفيلم.", 400);
  const plan = ownPicturePlan(item, mapV.data.choices ?? {}, assets, assetId);
  if (!plan) throw new UserError(`ما عندي صورة منك لـ«${item.name}»؛ ارفعها أول.`, 409);
  if (plan.reject.length) {
    const { error } = await db().from("film_assets").update({ status: "rejected" }).in("id", plan.reject);
    if (error) throw error;
  }
  if (plan.backToUpload.length) {
    const { error } = await db().from("film_assets").update({ status: "uploaded" }).in("id", plan.backToUpload);
    if (error) throw error;
  }
  const { error: upErr } = await db().from("film_assets").update({ status: "approved", meta: plan.meta }).eq("id", plan.id);
  if (upErr) throw upErr;
  const { error: mapErr } = await db().from("film_versions").update({ data: { ...mapV.data, sheet_map: sheetMap, choices: { ...(mapV.data.choices ?? {}), [item.id]: "as_is" } } }).eq("id", mapV.id);
  if (mapErr) throw mapErr;
  // «الرجوع الذكي»: a picture replaced after the director planned the shots → the shots drawn with it are listed
  if (plan.reject.length && project.stage !== "sheets") after(() => sheetImpact(project, item.id, plan.name));
  return { item };
}

/**
 * What «صورتي كما هي» changes (nothing written here): which picture of the person's stands for the item (the one named,
 * else the latest), the name it carries — the one the director already writes when a picture stood there before — the
 * sheet pictures that go back with the attempts, and the person's other pictures that stay uploads. null: they gave no
 * picture for this item.
 */
export function ownPicturePlan(item: MapItem, choices: Record<string, MapChoice>, assets: FilmAsset[], assetId?: string) {
  const ups = assets.filter((a) => a.kind === "upload" && a.ref_key === item.id && a.status !== "rejected" && a.storage_path);
  const up = assetId ? ups.find((a) => a.id === assetId) : ups.at(-1);
  if (!up) return null;
  const before = choices[item.id] ?? "make";
  const others = assets.filter((a) => a.ref_key === item.id && a.id !== up.id && a.status === "approved");
  const name = [...others.map((a) => a.meta?.at_name), up.meta?.at_name].find((n): n is string => typeof n === "string" && n.length > 1) ?? atName(item.name);
  return {
    id: up.id,
    name,
    // «was» / «was_mode»: the item's choice and this picture's use before, so the person can go back to them
    meta: { ...(up.meta ?? {}), mode: "as_is", at_name: name, ...(before !== "as_is" ? { was: before } : {}), ...(typeof up.meta?.mode === "string" && up.meta.mode !== "as_is" ? { was_mode: up.meta.mode } : {}) } as Record<string, unknown>,
    reject: others.filter((a) => a.kind === "image").map((a) => a.id),
    backToUpload: others.filter((a) => a.kind === "upload").map((a) => a.id),
  };
}

async function setApproved(v: SheetVersion, versions: SheetVersion[]) {
  const older = versions.filter((x) => x.kind === v.kind && x.ref_key === v.ref_key && x.id !== v.id && x.status === "approved").map((x) => x.id);
  if (older.length) await db().from("film_versions").update({ status: "superseded" }).in("id", older);
  await db().from("film_versions").update({ status: "approved", approved_at: new Date().toISOString() }).eq("id", v.id);
}

/** Approving the map, with the user's choice per item: generate it, or use their own picture (as is / as a reference). */
async function approveMap(project: FilmProject, user: { id: string; email?: string | null }, v: SheetVersion, choices: Record<string, MapChoice>, assets: FilmAsset[]) {
  const map = v.data.sheet_map ?? [];
  const clean: Record<string, MapChoice> = {};
  const lines: string[] = [];
  for (const item of map) {
    // the master is made — unless a series' scene takes its series' style picture as it is
    const choice: MapChoice = item.id === MASTER_ID ? (choices[item.id] === "as_is" && project.series_id ? "as_is" : "make") : (choices[item.id] ?? "make");
    clean[item.id] = choice;
    const active = assets.filter((a) => a.kind === "upload" && a.ref_key === item.id && a.status !== "rejected");
    // the map approved again with another choice: a picture of the person's that stood «كما هي» stops standing for the
    // item when it is now made, and a sheet drawn before stops standing for it when their own picture now does
    if (choice !== "as_is") {
      const stood = active.filter((a) => a.status === "approved").map((a) => a.id);
      if (stood.length) {
        const { error: stErr } = await db().from("film_assets").update({ status: "uploaded" }).in("id", stood);
        if (stErr) throw stErr;
      }
    } else {
      const drawn = assets.filter((a) => a.kind === "image" && a.ref_key === item.id && a.status === "approved").map((a) => a.id);
      if (drawn.length) {
        const { error: drErr } = await db().from("film_assets").update({ status: "rejected" }).in("id", drawn);
        if (drErr) throw drErr;
      }
    }
    if (choice === "make") continue;
    // One picture (the latest) for "as is" and "reference"; up to 4 photos of the same person for "convert"
    const ups = multiUpload(choice) ? active.slice(-MAX_REFERENCE_UPLOADS) : active.slice(-1);
    if (!ups.length) throw new UserError(`ارفع صورة «${item.name}» أول، أو اختر «اصنعه لي».`, 400);
    const extra = active.filter((a) => !ups.includes(a)).map((a) => a.id);
    if (extra.length) {
      const { error: exErr } = await db().from("film_assets").update({ status: "rejected" }).in("id", extra);
      if (exErr) throw exErr;
    }
    for (const up of ups) {
      const { error: upErr } = await db().from("film_assets").update({
        status: choice === "as_is" ? "approved" : "uploaded",
        meta: { ...up.meta, mode: choice, ...(choice === "as_is" ? { at_name: atName(item.name) } : {}) },
      }).eq("id", up.id);
      if (upErr) throw upErr;
    }
    const marks = ups.map((u) => `[[image:${u.id}]]`).join(" ");
    lines.push(
      choice === "as_is"
        ? `- ${item.id} (${item.name}): عندي صورته الجاهزة، معتمدة كما هي ولا تحتاج برومبت: ${marks}`
        : choice === "reference"
          ? `- ${item.id} (${item.name}): هذي صورة مرجعية من عندي، اصنع الشيت منها بستايل المشروع: ${marks}`
          : `- ${item.id} (${item.name}): ${ups.length > 1 ? `هذي ${ups.length} صور لشخص حقيقي` : "هذي صورة لشخص حقيقي"}. الموقع يحوّله بنفسه بعد اعتماد الستايل (كل صورة إلى صورة فردية بالستايل، ثم الشيت من الصور الفردية المختارة)، فلا تكتب برومبت ${item.id} ولا تحطه في دفعة البرومبتات إلا إذا طلبت تعديله: ${marks}`,
    );
  }
  // Must really flip the version: a silent no-op here left the map "awaiting approval" with no job started
  const { data: done, error: verErr } = await db()
    .from("film_versions")
    .update({ status: "approved", approved_at: new Date().toISOString(), data: { ...v.data, choices: clean } })
    .eq("id", v.id)
    .eq("status", "awaiting_approval")
    .select("id");
  if (verErr) throw verErr;
  if (!done?.length) throw new UserError("الخريطة ما انعتمدت (تغيّرت حالتها). حدّث الصفحة وجرّب.", 409);
  // a lesson's style is fixed («الانحراف الأسلوبي»): approved with the map, so there is no style test — the sheet maker
  // goes straight to the master (and the «approve» action then starts turning any real person to convert into it)
  const lessonStyle = projectKind(project) === "lesson" ? await fixLessonStyle(project.id) : null;
  const text = [lines.length ? `اعتمد\n\nمعلومات عن الصور:\n${lines.join("\n")}` : "اعتمد", lessonStyle ? `الستايل المعتمد (ثابت للدرس، بدون لقطة اختبار — سلّم برومبت الماستر STY-00 الآن):\n${lessonStyle}` : ""].filter(Boolean).join("\n\n");
  const id = await addUserMessage(project.id, text);
  return queueReply(project, user, id);
}

/** A lesson's one style, kept as the approved style (once); its text. */
async function fixLessonStyle(projectId: string): Promise<string> {
  const style = findStyle(LESSON_STYLE_ID)!;
  const had = latest(await sheetVersions(projectId), "style");
  if (had?.status === "approved") return had.body;
  const { error } = await db().from("film_versions").insert({
    project_id: projectId, stage: STAGE, kind: "style", version: 1, body: style.text,
    data: { styleId: style.id }, status: "approved", approved_at: new Date().toISOString(), created_by: "user",
  });
  if (error) throw error;
  await addLessonMaster(projectId);
  return style.text;
}

/** The lesson's master style picture (the one of «محبوبة الباري», the owner, 29 November 2026): one fixed look for every
 *  lesson's characters and places. Kept as the style's test picture, so it goes with the master and every sheet and
 *  governs their look (lib/film/style-test-ref). A failure never blocks the lesson: it simply draws without it. */
export const LESSON_MASTER_PATH = "/film/lesson-master-style.png";
async function addLessonMaster(projectId: string) {
  try {
    const { data: p } = await db().from("film_projects").select("*").eq("id", projectId).maybeSingle();
    if (!p) return;
    const origin = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.aljawadai.app").replace(/\/$/, "");
    const res = await fetch(`${origin}${LESSON_MASTER_PATH}`);
    if (!res.ok) return;
    const png = new Uint8Array(await res.arrayBuffer());
    const path = `${projectDir(p as FilmProject)}/sheets/lesson-master-style.png`;
    const up = await storage.from(FILM_BUCKET).upload(path, png, { contentType: "image/png", upsert: true });
    if (up.error) return;
    await db().from("film_assets").insert({
      project_id: projectId, kind: "image", ref_key: STYLE_TEST_KEY, storage_path: path, file_name: "lesson-master-style.png",
      mime: "image/png", bytes: png.length, status: "approved", meta: { styleId: LESSON_STYLE_ID, lesson_master: true },
    });
  } catch {
    /* drawn without the fixed master picture */
  }
}

/**
 * «📐 صورة التموضع» for one director's generation (after its analysis, the owner's order of 12 December 2026): the place's
 * sheet and its characters' sheets go along, the analysis decides the positions and the cameras (one per shot). Kept as
 * «GEN-01:B», approved by itself; it then goes with that generation's video.
 */
export async function drawGenerationBoard(project: FilmProject, user: { id: string; email?: string | null }, o: { genId: string; place: FilmAsset; placeName: string; characters: { id: string; name: string; asset: FilmAsset }[]; analysis: string; note?: string }) {
  const assets = await sheetAssets(project.id);
  const key = blockingKey(o.genId);
  if (assets.some((a) => a.ref_key === key && a.status === "generating")) throw new UserError("صورة التموضع تتولد الحين.", 409);
  const legend = blockingLegend(o.characters);
  const sheets = o.characters.slice(0, 6);
  const note = (o.note ?? "").slice(0, 1500);
  await startImage(project, user, {
    sheetId: key, prompt: blockingPrompt({ id: o.genId, name: o.placeName }, legend, o.analysis, legend.slice(0, sheets.length).map((l) => l.mark), note, true),
    refs: [o.place, ...sheets.map((c) => c.asset)], kind: "sheet", versionId: null,
    meta: { blocking_for: o.genId, legend, at_name: atName(`${o.genId} تموضع`), ...(note.trim() ? { note: note.trim() } : {}) },
  });
}

/** «📐 صورة التموضع» off for a generation: it stops going with the video. */
export async function dropGenerationBoard(projectId: string, genId: string) {
  const { error } = await db().from("film_assets").update({ status: "rejected" }).eq("project_id", projectId).eq("ref_key", blockingKey(genId)).in("status", ["approved", "generated"]);
  if (error) throw error;
}

/** The approved screenplay (else the screenwriter's handoff): what a blocking board places the characters from. */
async function approvedScreenplay(projectId: string): Promise<string> {
  for (const kind of ["screenplay", "handoff"]) {
    const { data } = await db().from("film_versions").select("body").eq("project_id", projectId).eq("stage", "screenwriter").eq("kind", kind).eq("status", "approved").order("version", { ascending: false }).limit(1).maybeSingle();
    if (data?.body) return String(data.body);
  }
  return "";
}

/** What says a style's ready master stands for STY-00 (sheetHandoff and the sheets page read it). */
export const READY_MASTER = "ready_master";

/**
 * The chosen style's ready master picture (FilmStyle.master, shipped under public/), kept as the project's approved
 * STY-00 — no prompt, no drawing. Its id, or null when it could not be taken (then the master is drawn as before).
 */
async function addReadyMaster(project: FilmProject, style: FilmStyle, versions: SheetVersion[]): Promise<string | null> {
  if (!style.master) return null;
  try {
    const assets = await sheetAssets(project.id);
    const had = assets.find((a) => a.ref_key === MASTER_ID && a.kind === "image" && a.status === "approved");
    if (had) return had.id;
    const origin = (process.env.NEXT_PUBLIC_SITE_URL || "https://www.aljawadai.app").replace(/\/$/, "");
    const res = await fetch(`${origin}${style.master}`);
    if (!res.ok) return null;
    const png = new Uint8Array(await res.arrayBuffer());
    const path = `${projectDir(project)}/sheets/ready-master-${style.id}.png`;
    const up = await storage.from(FILM_BUCKET).upload(path, png, { contentType: "image/png", upsert: true });
    if (up.error) return null;
    const item = approvedMap(versions).map.find((m) => m.id === MASTER_ID);
    const { data, error } = await db().from("film_assets").insert({
      project_id: project.id, kind: "image", ref_key: MASTER_ID, storage_path: path, file_name: `ready-master-${style.id}.png`,
      mime: "image/png", bytes: png.length, status: "approved", meta: { styleId: style.id, [READY_MASTER]: true, at_name: atName(item?.name ?? "الماستر") },
    }).select("id").single();
    if (error || !data) return null;
    return String(data.id);
  } catch {
    return null;
  }
}

/** The message that approves a ready-master style: the style, its master (no prompt), and every remaining sheet at once. */
export function readyMasterMessage(style: Pick<FilmStyle, "text">, masterId: string, pending: MapItem[]) {
  const note = `الستايل المعتمد:\n${style.text}\n\nالماستر ${MASTER_ID} جاهز ومعتمد مع هذا الستايل (صورة ثابتة من الموقع)، فلا تكتب برومبته ولا تطلبه، وخذه مرجع الستايل لكل الشيتات.`;
  return pending.length ? `${batchMessage(pending, masterId)}\n\n${note}` : `${note}\nصورة الماستر ${MASTER_ID} مرفقة هنا:\n[[image:${masterId}]]`;
}

const FINISH_REQUEST = "كل صور الشيتات صارت معتمدة";

/**
 * When every sheet has its approved picture, the handoff is (re)built and the project moves on to the director.
 * It is assembled here from what was approved (the style lock, the map, every approved prompt word for word, the
 * pictures and their names): asking the sheet maker to retype every prompt took longer than a request may live,
 * and ended in «انتهى وقت الطلب». Nothing in it is written by a model, so it is exact, instant and costs nothing.
 */
async function maybeFinish(project: FilmProject, user: { id: string; email?: string | null }): Promise<string | null> {
  void user;
  const versions = await sheetVersions(project.id);
  const assets = await sheetAssets(project.id);
  const { map, choices } = approvedMap(versions);
  const images = approvedImages(assets);
  if (!map.length || !map.every((m) => images[m.id])) return null;
  const body = sheetHandoff(project, versions, map, choices, images);
  const client = db();
  const old = versions.filter((v) => v.kind === "sheet_handoff" && v.status !== "superseded").map((v) => v.id);
  if (old.length) await client.from("film_versions").update({ status: "superseded" }).in("id", old);
  const same = versions.filter((v) => v.kind === "sheet_handoff");
  const { error } = await client.from("film_versions").insert({
    project_id: project.id,
    stage: STAGE,
    kind: "sheet_handoff",
    ref_key: "",
    version: (same.at(-1)?.version ?? 0) + 1,
    body,
    data: { notes: "جُمعت من المعتمد مباشرة" },
    status: "approved",
    approved_at: new Date().toISOString(),
    created_by: "assistant",
  });
  if (error) throw error;
  if (project.stage === "sheets") await client.from("film_projects").update({ stage: "director" }).eq("id", project.id).eq("stage", "sheets");
  return null;
}

/** «📐 صورة التموضع»: the boards that stand beside their places, for the handoff (none: nothing is added). */
function blockingRegister(images: Record<string, FilmAsset>): string[] {
  const boards = Object.values(images).filter((a) => isBlockingKey(a.ref_key));
  if (!boards.length) return [];
  return [
    "## Blocking boards (positions and camera only)",
    ...boards.map((a) => `- ${a.meta?.at_name ?? a.ref_key} · for ${String(a.meta?.blocking_for ?? a.ref_key.slice(0, -2))} — ${legendLine((a.meta?.legend as BlockingMark[] | undefined) ?? [])}; CAM = camera position and view direction. Attach it to that place's generations ONLY as a layout and camera reference (where each character stands and faces, and the camera angle) — never for style, identity or look.`),
  ];
}

const KIND_LABEL: Record<MapItem["kind"], string> = { master: "Master style board", character: "Character sheet", environment: "Environment sheet", prop: "Prop sheet" };

/** The sheet maker's final handoff (its Stage 7), assembled from the approved records. */
export function sheetHandoff(project: Pick<FilmProject, "title">, versions: SheetVersion[], map: MapItem[], choices: Record<string, MapChoice>, images: Record<string, FilmAsset>) {
  const style = latest(versions, "style");
  const promptOf = (id: string) => versions.filter((v) => v.kind === "sheet_prompt" && v.ref_key === id && v.status === "approved").at(-1);
  const out: string[] = [
    `# تسليم صانع الشيت — ${project.title}`,
    "## MASTER VISUAL STYLE LOCK",
    style?.body?.trim() || "(the style approved with the master sheet)",
    "## Approved sheet map",
    ...map.map((m) => `- ${m.id} · ${m.name} (${KIND_LABEL[m.kind] ?? m.kind})${m.coverage ? ` — coverage: ${m.coverage}` : ""}`),
    "## Final approved sheet prompts",
  ];
  for (const m of map) {
    const p = promptOf(m.id);
    out.push(`### ${m.id} — ${m.name}`);
    if (choices[m.id] === "as_is") out.push("Supplied by the user as a finished picture (used as is; no prompt).");
    else if (m.id === MASTER_ID && images[m.id]?.meta?.[READY_MASTER]) out.push("The chosen style's ready master picture (used as is; no prompt).");
    else out.push(p?.data.prompt?.trim() || "(approved picture; its prompt is in the conversation)");
  }
  out.push(
    "## Reference register",
    ...map.map((m) => `- ${m.id} · ${m.name} · ${images[m.id]?.meta?.at_name ?? atName(m.name)} — ${m.id === MASTER_ID ? "STYLE reference only" : m.kind === "environment" ? "environment / spatial reference" : m.kind === "prop" ? "prop reference (the object stays exactly this)" : "identity reference"} — image approved`),
    ...blockingRegister(images),
    "## Status",
    "Every planned sheet has an approved prompt (or a supplied picture) and an approved image. No outstanding work.",
    "## How to use the references",
    `Use ${MASTER_ID} (the master) only as the STYLE reference: never copy its example faces or clothing onto a character. Use each character sheet for that character's identity, proportions and outfit, and each environment sheet for that place's layout, materials and light. Refer to them by their @names.`,
    "نهاية رسالة التسليم",
  );
  return out.join("\n\n");
}

/** Generates the picture of an approved sheet prompt, with its references (the master for style only). */
async function generateSheet(project: FilmProject, user: { id: string; email?: string | null }, prompt: SheetVersion, assets: FilmAsset[], useTest?: boolean) {
  const sheetId = prompt.ref_key;
  // «صورة الاختبار مرجع»: the test picture of the chosen style — the card's own «📎» when it was sent, else the film's
  // setting (on unless the person switched it off)
  const style = latest(await sheetVersions(project.id), "style");
  const test = testRefFor(style, assets, useTest, (a) => Boolean(a.storage_path));
  if (!prompt.data.prompt) throw new UserError("برومبت هذا الشيت فاضي.", 409);
  // a real person converted: the sheet's only references are his chosen single images — no real photo, no master
  if (convertUploads(assets, sheetId).length) {
    const picks = chosenPortraits(assets, sheetId);
    if (!picks.length) throw new UserError("اختر صورته الفردية أول؛ الشيت ينصنع منها، مو من الصورة الواقعية.", 409);
    await startImage(project, user, { sheetId, prompt: prompt.data.prompt, refs: picks, kind: "sheet", quality: "medium", versionId: prompt.id, meta: { convert: true } });
    return;
  }
  const images = approvedImages(assets);
  if (sheetId !== MASTER_ID && !images[MASTER_ID]) throw new UserError("اعتمد صورة الماستر أول؛ هي مرجع الستايل لكل الشيتات.", 409);
  const refIds = new Set((prompt.data.references ?? []).map((r) => r.sheet_id));
  refIds.delete(MASTER_ID);
  refIds.delete(sheetId);
  // The subject's own references come first; the master comes last and is used for style only
  const refs = [...refIds].map((id) => images[id]).filter(Boolean);
  const own = assets.filter((a) => a.kind === "upload" && a.ref_key === sheetId && a.meta?.mode === "reference" && a.status === "uploaded");
  refs.push(...own);
  const master = sheetId === MASTER_ID;
  // the test picture: the master's only reference, or a sheet's just before the master, which stays the LAST image
  if (test) refs.push(test);
  if (!master) refs.push(images[MASTER_ID]);
  // with it, the test frame governs the look: the written style leaves the prompt and the master becomes secondary
  // …and above it the person's own edits of this sheet, in their words («ويتبع تعديلاتي اللي أكتبها»)
  const edits = test ? sheetEdits(await userMessages(project.id, sheetEditHead(sheetId)), sheetId) : [];
  // a character sheet is always the film maker's three panels (config/film-prompts/character-sheet): the layout is added
  // word for word after the look the sheet maker wrote
  const isCharacter = sheetId.startsWith("CHR-") || approvedMap(await sheetVersions(project.id)).map.find((m) => m.id === sheetId)?.kind === "character";
  const text = promptWithTestStyle(isCharacter ? withCharacterLayout(prompt.data.prompt) : prompt.data.prompt, { master, withTest: Boolean(test), styleText: style?.body, edits });
  await startImage(project, user, { sheetId, prompt: text, refs, kind: "sheet", versionId: prompt.id, meta: test ? { style_test_ref: test.id } : {} });
}

/** The person's messages to the sheet maker that start with `head`, oldest first. */
async function userMessages(projectId: string, head: string): Promise<string[]> {
  const { data } = await db().from("film_messages").select("content").eq("project_id", projectId).eq("stage", STAGE).eq("role", "user").like("content", `${head}%`).order("created_at", { ascending: true }).limit(50);
  return (data ?? []).map((m) => String(m.content ?? ""));
}

export type ImageJob = { sheetId: string; prompt: string; refs: FilmAsset[]; /** fixed pictures the site ships (public/…), sent after `refs` */ siteRefs?: string[]; kind: "test" | "sheet" | "portrait"; quality?: "medium" | "high"; versionId: string | null; meta: Record<string, unknown>; /** «نسخة GPT Image»: the person's pick, read when the job is made */ gpt?: GptImagePick; /** part of the person's free film (lib/film/anime-gift) */ gift?: GiftAsk; /** what follows by itself once the picture is in and paid */ then?: () => Promise<void> };

/** Creates the asset + paid job for one picture and generates it in the background. */
export async function startImage(project: FilmProject, user: { id: string; email?: string | null }, o: ImageJob) {
  const p = await prepareImage(project, user, o);
  after(() => runImage(project, p.jobId, p.assetId, o));
}

/** The asset + paid job for one picture (the caller runs it). */
async function prepareImage(project: FilmProject, user: { id: string; email?: string | null }, o: ImageJob) {
  const running = await runningImageJobs(project.id);
  if (running.length >= MAX_IMAGES_AT_ONCE) throw new UserError("فيه صور تتولد الحين، انتظرها تخلص.", 409);
  // «نسخة GPT Image»: the picture is painted by the version the person picked (GPT Image 2, or 2.6 Sunburst / Flare)
  o.gpt = await gptImagePickOf(user.id).catch(() => "2" as const);
  const { data: asset, error } = await db()
    .from("film_assets")
    .insert({ project_id: project.id, kind: "image", ref_key: o.sheetId, version_id: o.versionId, status: "generating", meta: o.meta })
    .select()
    .single();
  if (error) throw error;
  const { job } = await startJob({
    projectId: project.id,
    user,
    service: "openai_image",
    operation: "sheet_image",
    idempotencyKey: `image:${asset.id}`,
    estimateUsd: IMAGE_ESTIMATE_USD[o.kind],
    units: 1,
    unit: "images",
    assetId: asset.id,
    // «لامحدود» on the version picked: GPT Image 2's pass covers the standard-size pictures (a style test, a real photo's single
    // image) — a 2K sheet is outside it —; GPT Image 2.6's pass (Sunburst and Flare) covers what its pass says (lib/…/unlimited)
    unlimited: { generatorId: gptImageGenerator(o.gpt), settings: { quality: o.quality ?? "medium", resolution: o.kind === "sheet" ? "hi" : "std", count: 1 } },
    gift: o.gift,
  }).catch(async (e) => {
    await db().from("film_assets").delete().eq("id", asset.id);
    throw e;
  });
  return { jobId: job.id, assetId: asset.id as string };
}

async function runImage(project: FilmProject, jobId: string, assetId: string, o: ImageJob) {
  const client = db();
  try {
    const refs: Buffer[] = [];
    for (const r of o.refs) {
      const f = await storage.from(FILM_BUCKET).download(r.storage_path!);
      if (f.error) throw f.error;
      refs.push(Buffer.from(await f.data.arrayBuffer()));
    }
    for (const path of o.siteRefs ?? []) {
      const r = await fetch(`${(process.env.NEXT_PUBLIC_SITE_URL || "https://www.aljawadai.app").replace(/\/$/, "")}${path}`);
      if (!r.ok) throw new Error(`site picture ${path}: ${r.status}`);
      refs.push(Buffer.from(await r.arrayBuffer()));
    }
    const { png, costUsd, tokens } = await generateFilmImage({
      prompt: o.prompt,
      references: refs,
      size: IMAGE_SIZES[o.kind],
      // every picture of the film maker in balanced (medium) quality — the owner, 23 Nov 2026: «دايم الصور تجي بجودة متوازنة متوسطة»
      quality: o.quality ?? "medium",
      model: gptImageModel(o.gpt, FILM_IMAGE_MODEL),
    });
    const path = `${projectDir(project)}/sheets/${assetId}.png`;
    const up = await storage.from(FILM_BUCKET).upload(path, png, { contentType: "image/png", upsert: true });
    if (up.error) throw up.error;
    // «📐 صورة التموضع» is optional and stands with its place by itself (the newest one; the older leaves the library)
    const blocking = isBlockingKey(o.sheetId);
    if (blocking) await client.from("film_assets").update({ status: "rejected" }).eq("project_id", project.id).eq("ref_key", o.sheetId).eq("status", "approved");
    await client.from("film_assets").update({ status: blocking ? "approved" : "generated", storage_path: path, mime: "image/png", bytes: png.length, error: null }).eq("id", assetId);
    // the master is a style board (no characters, no places): it is approved by itself, and the sheets' prompts are asked for
    if (o.kind === "sheet" && o.sheetId === MASTER_ID) await autoAfterMaster(project, jobId, assetId).catch((e) => console.error("sheet chain: after master", e));
    await succeedJob(jobId, { costUsd: costUsd ?? IMAGE_ESTIMATE_USD[o.kind], units: tokens });
    // (what follows not starting never spoils this picture: the person starts it from the page)
    await o.then?.().catch((e) => console.warn("film image: what follows did not start", e instanceof Error ? e.message : e));
  } catch (err) {
    console.error("film image failed", err);
    const msg = String(err instanceof Error ? err.message : err).slice(0, 300);
    await client.from("film_assets").update({ status: "failed", error: maskPlatformFault(msg) }).eq("id", assetId);
    await failJob(jobId, err);
  }
}

// ───────────── the chain after the style («بس يحط اعتمد، يصنع الماستر وكل الشيتات بعدها») ─────────────

/** The master's prompt just arrived: approved, and its picture started. */
async function autoMaster(projectId: string, jobId: string) {
  const [project, user, versions, assets] = await Promise.all([loadProject(projectId), jobUser(jobId), sheetVersions(projectId), sheetAssets(projectId)]);
  const v = latest(versions, "sheet_prompt", MASTER_ID);
  if (!project || !user.id || !v || v.status !== "awaiting_approval" || !v.data.prompt) return;
  if (assets.some((a) => a.ref_key === MASTER_ID && a.kind === "image" && (a.status === "generating" || a.status === "generated" || a.status === "approved"))) return;
  await setApproved(v, versions);
  await generateSheet(project, user, { ...v, status: "approved" }, assets);
}

/** The master's picture is in: approved as the style reference, and every other sheet's prompt asked for in one batch. */
async function autoAfterMaster(project: FilmProject, jobId: string, assetId: string) {
  const [user, versions, assets] = await Promise.all([jobUser(jobId), sheetVersions(project.id), sheetAssets(project.id)]);
  const a = assets.find((x) => x.id === assetId);
  if (!user.id || !a || a.status !== "generated") return;
  // an older master already approved (e.g. a redraw after an edit): the person decides between them
  if (assets.some((x) => x.ref_key === MASTER_ID && x.id !== a.id && x.status === "approved")) return;
  const { map } = approvedMap(versions);
  const item = map.find((m) => m.id === MASTER_ID);
  await db().from("film_assets").update({ status: "approved", meta: { ...a.meta, at_name: atName(item?.name ?? "الماستر") } }).eq("id", a.id).eq("status", "generated");
  if (versions.some((x) => x.kind === "sheet_prompt" && x.ref_key !== MASTER_ID)) return;
  const running = await latestJob(project.id, STAGE);
  if (running?.status === "running") return;
  const pending = pendingSheets(versions);
  const id = await addUserMessage(project.id, pending.length ? batchMessage(pending, a.id) : `اعتمد\nصورة الماستر ${MASTER_ID} المولّدة مرفقة هنا:\n[[image:${a.id}]]`);
  await queueReply(project, user, id, ESTIMATE_USD * Math.max(1, pending.length));
}

/** The batch's prompts just arrived: approved, and one picture each started (what can't start stays for the page's buttons). */
async function autoSheets(projectId: string, jobId: string, sheetIds: string[]) {
  const [project, user] = await Promise.all([loadProject(projectId), jobUser(jobId)]);
  if (!project || !user.id) return;
  const versions = await sheetVersions(projectId);
  const assets = await sheetAssets(projectId);
  if (!approvedImages(assets)[MASTER_ID]) return;
  for (const sid of sheetIds) {
    const v = latest(versions, "sheet_prompt", sid);
    if (!v || v.status !== "awaiting_approval" || !v.data.prompt) continue;
    await setApproved(v, versions);
    try {
      await generateSheet(project, user, { ...v, status: "approved" }, assets);
    } catch (e) {
      if (!(e instanceof UserError)) throw e;
      console.warn("sheet chain: picture not started", sid, e.message);
    }
  }
}

const KIND_BY_STAGE: Record<number, SheetKind> = { 2: "sheet_understanding", 3: "sheet_questions", 4: "style_test", 5: "sheet_prompt", 6: "sheet_prompt", 7: "sheet_handoff" };

export async function runSheetReply(projectId: string, jobId: string) {
  try {
    // capped and trimmed (lib/film/conversation): a picture is sent again only while it is still needed — the master's,
    // and a person's photos whose sheet is not drawn yet — and earlier versions of a sheet's prompt read as a stub
    const assets = await sheetAssets(projectId);
    const drawn = approvedImages(assets);
    const needed = new Set([drawn[MASTER_ID]?.id, ...assets.filter((a) => a.kind === "upload" && a.status !== "rejected" && !drawn[a.ref_key]).map((a) => a.id)].filter(Boolean) as string[]);
    const { turns, usd: handoffUsd } = await stageTurns(projectId, STAGE, { robot: "صانع الشيت الذكي", keepImage: (id) => needed.has(id) });
    if (turns.at(-1)?.role !== "user") throw new Error("nothing to answer");
    const { data: lastAsk } = await db().from("film_messages").select("content").eq("project_id", projectId).eq("stage", STAGE).eq("role", "user").order("created_at", { ascending: false }).limit(1).maybeSingle();
    if (String(lastAsk?.content ?? "").startsWith(BATCH_REQUEST)) return await runSheetBatch(projectId, jobId, turns, handoffUsd);
    // an hour's cache: between replies the sheet pictures are drawn and the person looks at them (often more than 5
    // minutes), so on the 5-minute cache most replies wrote the whole conversation (with its pictures) again
    // «اختر رحلتك»: until the sheet map is approved the sheet maker plans and asks; after it he writes the sheets' prompts
    const task = (await sheetVersions(projectId)).some((v) => v.kind === "sheet_understanding" && v.status === "approved") ? "sheets.prompt" : "sheets.plan";
    const result = await forTask(task, () => callClaudeJson<Reply>({ system: SYSTEM, turns, schema: SHEET_MAKER_SCHEMA, maxTokens: MAX_TOKENS, cacheTtl: "1h" }));
    logReplyTokens("sheets", projectId, result.usage);
    const r = result.data;
    const { data: asked } = await db()
      .from("film_messages")
      .select("content")
      .eq("project_id", projectId)
      .eq("stage", STAGE)
      .eq("role", "user")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    // The answer to the handoff request is the handoff, whatever stage the reply labels itself with,
    // so the project always moves on to the director once every picture is approved
    const kind = String(asked?.content ?? "").startsWith(FINISH_REQUEST) ? "sheet_handoff" : KIND_BY_STAGE[r.stage];
    if (!kind) throw new Error(`unexpected stage ${r.stage}`);
    // The sheet's own ID when it gives a valid one (a reply labelled stage 5 must not overwrite the master)
    const ref = kind === "sheet_prompt" ? (/^[A-Z]{3}-\d{2}$/.test(r.sheet_id) ? r.sheet_id : r.stage === 5 ? MASTER_ID : r.sheet_id || "?") : "";

    const client = db();
    const versions = await sheetVersions(projectId);
    // «الكلام يشتغل زي الزر»: the person wrote that an item should be their own picture as it is — done here, the same
    // as its button (an item with no picture of theirs is left as it was; the reply says so)
    const ownDone: MapItem[] = [];
    const ownProject = kind !== "sheet_handoff" && r.own_picture_ids?.length ? await loadProject(projectId) : null;
    if (ownProject) {
      for (const id of [...new Set(r.own_picture_ids)].slice(0, 12)) {
        try {
          ownDone.push((await takeOwnPicture(ownProject, await sheetVersions(projectId), await sheetAssets(projectId), String(id))).item);
        } catch (e) {
          if (!(e instanceof UserError)) throw e;
        }
      }
    }
    // only that was asked (no prompt delivered): nothing to show as a step — the reply joins the conversation and, with
    // every picture approved, the project moves on (an item with no picture of theirs: the reply says so, nothing changes)
    if (r.own_picture_ids?.length && !r.prompt?.trim() && kind === "sheet_prompt") {
      await client.from("film_messages").insert({ project_id: projectId, stage: STAGE, role: "assistant", content: result.raw });
      if (ownProject) await maybeFinish(ownProject, { id: "" });
      await succeedJob(jobId, { costUsd: claudeCost(result.usage) + handoffUsd, units: totalTokens(result.usage) });
      return;
    }
    const same = versions.filter((v) => v.kind === kind && v.ref_key === ref);
    const isHandoff = kind === "sheet_handoff";
    const old = same.filter((v) => v.status === "awaiting_approval" || v.status === "draft" || (isHandoff && v.status === "approved")).map((v) => v.id);
    if (old.length) await client.from("film_versions").update({ status: "superseded" }).in("id", old);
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
        questions: kind === "sheet_questions" ? r.questions : undefined,
        sheet_map: kind === "sheet_understanding" ? r.sheet_map : undefined,
        prompt: r.prompt || undefined,
        references: r.references?.length ? r.references : undefined,
        // what this reply cost (shown on its card, in coins), and its tokens by kind (a cache hit or miss)
        cost_usd: claudeCost(result.usage),
        // the reply's own job: a picture made from this version that fails through our account gives it back (lib/prompt-refund)
        job_id: jobId,
        usage: replyTokens(result.usage),
      },
      // The handoff is passed on in the background and never shown as a step
      status: isHandoff || kind === "style_test" ? "approved" : "awaiting_approval",
      approved_at: isHandoff || kind === "style_test" ? new Date().toISOString() : null,
      created_by: "assistant",
    });
    if (error) throw error;
    // The reply joins the conversation only once its deliverable is stored, so a failure stays retryable
    await client.from("film_messages").insert({ project_id: projectId, stage: STAGE, role: "assistant", content: result.raw });
    // «الستايل معتمد → الماستر يتصنع»: the master's prompt is approved and drawn by itself (the person waits for pictures, not texts)
    if (kind === "sheet_prompt" && ref === MASTER_ID) await autoMaster(projectId, jobId).catch((e) => console.error("sheet chain: master", e));
    // The project moves on before the job reads "done", so the page that sees it finish goes straight to the director
    if (isHandoff) {
      const all = await sheetVersions(projectId);
      const { map } = approvedMap(all);
      const images = approvedImages(await sheetAssets(projectId));
      if (map.length && map.every((m) => images[m.id])) await client.from("film_projects").update({ stage: "director" }).eq("id", projectId);
    }
    await succeedJob(jobId, { costUsd: claudeCost(result.usage) + handoffUsd, units: totalTokens(result.usage) });
  } catch (err) {
    console.error("sheet maker reply failed", err);
    await failJob(jobId, err);
  }
}

/** Closes the latest turn's shared part in every request of a batch (the cache mark sits on it). */
export const BATCH_SHARED_END = "(هذا الطلب نفسه يصل لكل شيتات الدفعة؛ المطلوب منك في هذا الطلب بالذات تحته)";

/**
 * One batch request's turns: the conversation as it is, its latest turn (the batch message, often with the master's
 * picture) closed by BATCH_SHARED_END — the same text in every request, carrying the cache mark — and then this sheet's own
 * line, sent with `cacheTail: false` so nothing is marked after it. Before, the line was added to the latest turn and the
 * mark sat on it: each of the N−1 parallel requests wrote the latest turn (pictures and all) to the cache again with a
 * line no other request reads; now the first request writes the shared prefix once and every other one reads it.
 */
export function batchAsk(turns: ClaudeTurn[], item: { id: string; name: string }): ClaudeTurn[] {
  return turns.map((t, i) =>
    i === turns.length - 1
      ? {
          ...t,
          content: [
            ...(typeof t.content === "string" ? [{ type: "text" as const, text: t.content }] : t.content),
            { type: "text" as const, text: BATCH_SHARED_END, cache: true },
            { type: "text" as const, text: `في هذا الطلب بالذات: سلّم برومبت ${item.id} (${item.name}) فقط، كاملًا بصيغة المرحلة 6 (stage 6, sheet_id "${item.id}"). الموقع يطلب باقي الشيتات بالتوازي في طلبات مستقلة، فلا تكتبها هنا ولا تنتظر اعتماد غيره.` },
          ],
        }
      : t,
  );
}

/**
 * Writes the prompt of every sheet still without one, all at the same time: one request per sheet over the same
 * conversation, each delivered as that sheet's Stage 6 prompt (awaiting approval). The replies join the conversation
 * as one message, so later edits and the handoff see them all.
 */
async function runSheetBatch(projectId: string, jobId: string, turns: ClaudeTurn[], handoffUsd = 0) {
  const client = db();
  const versions = await sheetVersions(projectId);
  const pending = pendingSheets(versions);
  if (!pending.length) throw new Error("no sheets left to write");
  const one = async (item: (typeof pending)[number]) => {
      // the shared prefix is marked, the sheet's own line is not (`cacheTail: false`): see batchAsk
      const result = await forTask("sheets.prompt", () => callClaudeJson<Reply>({ system: SYSTEM, turns: batchAsk(turns, item), schema: SHEET_MAKER_SCHEMA, maxTokens: MAX_TOKENS, cacheTtl: "1h", cacheTail: false }));
      logReplyTokens(`sheets-batch ${item.id}`, projectId, result.usage);
      return { item, result };
  };
  // the first sheet alone, then the rest together: requests sent all at once over the same long conversation each
  // wrote it to the cache at full price; after the first one, the others read it from the cache (a tenth of the price)
  const results = [...(await Promise.allSettled(pending.slice(0, 1).map(one))), ...(await Promise.allSettled(pending.slice(1).map(one)))];
  const done = results.flatMap((r) => (r.status === "fulfilled" ? [r.value] : []));
  const cost = done.reduce((n, d) => n + claudeCost(d.result.usage), handoffUsd);
  const tokens = done.reduce((n, d) => n + totalTokens(d.result.usage), 0);
  if (!done.length) {
    const why = results.find((r) => r.status === "rejected") as PromiseRejectedResult | undefined;
    throw why?.reason ?? new Error("no sheet prompt came back");
  }
  for (const { item, result } of done) {
    const r = result.data;
    const same = versions.filter((v) => v.kind === "sheet_prompt" && v.ref_key === item.id);
    const old = same.filter((v) => v.status === "awaiting_approval" || v.status === "draft").map((v) => v.id);
    if (old.length) await client.from("film_versions").update({ status: "superseded" }).in("id", old);
    const { error } = await client.from("film_versions").insert({
      project_id: projectId, stage: STAGE, kind: "sheet_prompt", ref_key: item.id, version: (same.at(-1)?.version ?? 0) + 1, body: r.content,
      data: { notes: r.notes, suggestion: r.suggestion?.trim() || undefined, prompt: r.prompt || undefined, references: r.references?.length ? r.references : undefined, cost_usd: claudeCost(result.usage), usage: replyTokens(result.usage), job_id: jobId },
      status: "awaiting_approval", created_by: "assistant",
    });
    if (error) throw error;
  }
  // «كل الشيتات مع بعض»: their prompts are approved and drawn by themselves (one picture each)
  await autoSheets(projectId, jobId, done.map((d) => d.item.id)).catch((e) => console.error("sheet chain: sheets", e));
  const missing = pending.filter((m) => !done.some((d) => d.item.id === m.id));
  const text = [
    `سلّمت برومبتات الشيتات التالية دفعة واحدة، وكل واحد ينتظر "اعتمد" أو تعديل:`,
    ...done.map(({ item, result }) => `## ${item.id} · ${item.name}\n${result.data.content}`),
    ...(missing.length ? [`ما اكتملت بعد: ${missing.map((m) => m.id).join("، ")}`] : []),
  ].join("\n\n");
  await client.from("film_messages").insert({ project_id: projectId, stage: STAGE, role: "assistant", content: text });
  await succeedJob(jobId, { costUsd: cost, units: tokens });
}

// ───────────── «حوّل شخصية واقعية إلى كرتون» (config/film-prompts/convert-person.ts) ─────────────

const LIKENESS_OP = "sheet_likeness";
const LIKENESS_USD = 0.05;
const FENCE = "```";
type Style = { text: string; id: string };

/** The style locked for this project (its text goes into every single image word for word). */
function approvedStyle(vs: SheetVersion[]): Style | null {
  const v = latest(vs, "style");
  return v?.status === "approved" && v.body.trim() ? { text: v.body, id: v.data.styleId ?? "" } : null;
}

async function setUploadMeta(uploadId: string, patch: Record<string, unknown>) {
  const { data } = await db().from("film_assets").select("meta").eq("id", uploadId).maybeSingle();
  await db().from("film_assets").update({ meta: { ...((data?.meta as Record<string, unknown>) ?? {}), ...patch } }).eq("id", uploadId);
}

/** One single image of one real photo: that photo is its only reference. */
function portraitJob(up: FilmAsset, l: Likeness, style: Style, stylize: boolean): ImageJob {
  return { sheetId: portraitKey(up.ref_key), prompt: portraitPrompt(l, style.text, stylize), refs: [up], kind: "portrait", versionId: null, meta: { from: up.id, ...(stylize ? { stylized: true } : {}) } };
}

/** Every map item to convert whose photos were never described: started now (once the style is locked). */
async function startAllConversions(project: FilmProject, user: { id: string; email?: string | null }): Promise<string | undefined> {
  const [versions, assets] = await Promise.all([sheetVersions(project.id), sheetAssets(project.id)]);
  const style = approvedStyle(versions);
  if (!style) return;
  const { map, choices } = approvedMap(versions);
  for (const m of map) {
    if (choices[m.id] !== "convert") continue;
    const fresh = convertUploads(assets, m.id).filter((u) => !u.meta?.likeness && !u.meta?.likeness_state);
    if (!fresh.length) continue;
    try {
      await convertStart(project, user, m.id, assets, style, fresh.map((u) => u.id));
    } catch (e) {
      if (e instanceof UserError) return `تحويل «${m.name}» ما بدأ: ${e.message}`;
      throw e;
    }
  }
}

/**
 * Step 1 and 2 of the method for the real photos of one map item: each photo's features are written (Claude looks at
 * that photo), then its single images are drawn from it alone — every photo on its own, as it is.
 */
async function convertStart(project: FilmProject, user: { id: string; email?: string | null }, sheetId: string, assets: FilmAsset[], style: Style, uploadIds?: string[]) {
  const ups = convertUploads(assets, sheetId).filter((u) => (!uploadIds || uploadIds.includes(u.id)) && u.meta?.likeness_state !== "running");
  let started = 0;
  for (const up of ups) {
    const { job } = await startJob({
      projectId: project.id, user, service: "anthropic", operation: LIKENESS_OP, idempotencyKey: `likeness:${up.id}:${Date.now()}`,
      estimateUsd: LIKENESS_USD, units: 0, unit: "tokens", assetId: up.id, side: true,
    });
    await setUploadMeta(up.id, { likeness_state: "running", likeness_error: null });
    after(keepClaude(() => describeAndDraw(project, user, up, job.id, style)));
    started++;
  }
  return started;
}

async function describeAndDraw(project: FilmProject, user: { id: string; email?: string | null }, up: FilmAsset, jobId: string, style: Style) {
  let likeness: Likeness;
  try {
    const link = await storage.from(FILM_BUCKET).createSignedUrl(up.storage_path!, 3600);
    if (link.error || !link.data) throw link.error ?? new Error("no link to the photo");
    const r = await forTask("sheets.likeness", () => callClaudeJson<Likeness>({
      system: LIKENESS_SYSTEM,
      turns: [{ role: "user", content: [{ type: "image", url: link.data.signedUrl }, { type: "text", text: `Target style (for "style_short"):\n${style.text}` }] }],
      schema: LIKENESS_SCHEMA,
      maxTokens: 3000,
    }));
    likeness = r.data;
    await setUploadMeta(up.id, { likeness, likeness_state: "done", likeness_error: null });
    await succeedJob(jobId, { costUsd: claudeCost(r.usage), units: totalTokens(r.usage) });
  } catch (err) {
    console.error("convert: likeness failed", err);
    await setUploadMeta(up.id, { likeness_state: "failed", likeness_error: String(err instanceof Error ? err.message : err).slice(0, 300) });
    await failJob(jobId, err);
    return;
  }
  // the single images: drawn here, inside this background task (one more after() would not run from in here)
  const runs: Promise<void>[] = [];
  for (let i = 0; i < PORTRAITS_PER_PHOTO; i++) {
    const o = portraitJob(up, likeness, style, false);
    try {
      const p = await prepareImage(project, user, o);
      runs.push(runImage(project, p.jobId, p.assetId, o));
    } catch (e) {
      console.warn("convert: single image not started", e instanceof Error ? e.message : e);
      break;
    }
  }
  await Promise.all(runs);
}

/** An edit of a converted sheet goes to the sheet maker with what it is made from (its single images, its prompt). */
function convertEditNote(v: SheetVersion) {
  const marks = (v.data.portraits ?? []).map((id) => `[[image:${id}]]`).join(" ");
  return [
    `تعديل على ${v.ref_key}:`,
    `(هذا الشيت حوّله الموقع من صور شخص حقيقي. مراجعه الوحيدة صوره الفردية المختارة ${marks}، بدون الصورة الواقعية وبدون الماستر. برومبته الحالي:`,
    `${FENCE}\n${v.data.prompt ?? ""}\n${FENCE}`,
    `اكتب برومبته الجديد كامل بصيغة المرحلة 6 مع التعديل التالي، بنفس الشخصية والستايل، وخلّ references فاضية.)`,
    "",
  ].join("\n");
}

/** Upload of the user's own picture for one map item (step 1: one-time signed URL). */
export async function sheetUploadUrl(project: FilmProject, sheetId: string, mime: string) {
  const ext = ({ "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp" } as Record<string, string>)[mime];
  if (!ext) throw new UserError("صورة JPG أو PNG أو WEBP فقط.", 400);
  // a version («CHR-01-V2») or an item added later takes a picture like any other; what is wrong is said as it is
  if (!isSheetId(sheetId)) throw new UserError("الصورة سليمة، بس هذا الشيت ما له رقم صحيح. اكتب لصانع الشيتات يعيد كتابة وصفه برقم، وبعدها ارفعها.", 400);
  const path = `${projectDir(project)}/sheets/upload-${sheetId}-${Date.now()}.${ext}`;
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(path);
  if (error) throw error;
  return { path: data.path, token: data.token };
}

/** Step 2: records the uploaded picture against its map item. */
export async function confirmSheetUpload(project: FilmProject, sheetId: string, path: string, mode: MapChoice = "as_is", keep = false): Promise<string> {
  const dir = `${projectDir(project)}/sheets`;
  if (!path.startsWith(`${dir}/upload-${sheetId}-`) || path.includes("..")) throw new UserError("ملف غير صحيح.", 400);
  const name = path.slice(dir.length + 1);
  const { data: list } = await storage.from(FILM_BUCKET).list(dir, { search: name });
  const file = list?.find((f) => f.name === name);
  const size = Number(file?.metadata?.size ?? 0);
  if (!file || size <= 0 || size > 20 * 1024 * 1024) throw new UserError("ما وصل الملف أو حجمه أكبر من ٢٠ ميجا.", 400);
  if (keep) {
    // «📤 ارفع صورة جاهزة» on a sheet's card: one more picture of the person's — the item's other pictures (a reference,
    // a real person's photos) stay as they are, so the choice can be taken back
  } else if (multiUpload(mode)) {
    const { count } = await db().from("film_assets").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("kind", "upload").eq("ref_key", sheetId).neq("status", "rejected");
    if ((count ?? 0) >= MAX_REFERENCE_UPLOADS) throw new UserError(`الحد الأقصى ${MAX_REFERENCE_UPLOADS} صور لكل عنصر.`, 400);
  } else {
    // "As is": only the latest upload counts for this item
    await db().from("film_assets").update({ status: "rejected" }).eq("project_id", project.id).eq("kind", "upload").eq("ref_key", sheetId);
  }
  const { data: row, error } = await db().from("film_assets").insert({
    project_id: project.id, kind: "upload", ref_key: sheetId, storage_path: path, file_name: name,
    mime: String(file.metadata?.mimetype ?? ""), bytes: size, status: "uploaded", meta: {},
  }).select("id").single();
  if (error) throw error;
  return String(row.id);
}

const UNDERSTAND_SCHEMA = { type: "object", additionalProperties: false, required: ["understanding"], properties: { understanding: { type: "string" } } } as const;

/**
 * «تأكد من فهمي»: the edit restated in two or three short Arabic lines (what changes in the sheet, what stays), from the
 * sheet's current prompt — nothing written to the conversation, nothing drawn. Charged as a small reply.
 */
async function understandEdit(project: FilmProject, user: { id: string; email?: string | null }, o: { id: string; name: string; prompt: string; text: string }) {
  const { job } = await startJob({ projectId: project.id, user, service: "anthropic", operation: STAGE, idempotencyKey: `understand:${crypto.randomUUID()}`, estimateUsd: 0.05, units: 0, unit: "tokens", side: true });
  try {
    const r = await forTask("sheets.understand_edit", () => callClaudeJson<{ understanding: string }>({
      system: "You are the sheet maker of an Arabic film studio. The person wants to change one character or environment sheet. Restate in Gulf Arabic, in 2–3 short lines, exactly what you understood will change in the picture and what stays the same. Do not write a prompt, do not ask anything else, do not judge.",
      turns: [{ role: "user", content: `الشيت: ${o.id} · ${o.name}\n\nوصفه الحالي (برومبت إنجليزي):\n${o.prompt.slice(0, 6000)}\n\nتعديلي:\n${o.text}` }],
      schema: UNDERSTAND_SCHEMA,
      maxTokens: 1200,
      effort: "low",
    }));
    await succeedJob(job.id, { costUsd: claudeCost(r.usage), units: totalTokens(r.usage) });
    return r.data.understanding.trim();
  } catch (e) {
    await failJob(job.id, e);
    throw new UserError("ما قدرت أفهم التعديل الحين؛ جرّب مرة ثانية.", 502);
  }
}

/**
 * A series' scene takes a character, a place or the style from its series as its sheet, as it is: the series' picture
 * is copied in as this sheet's ready picture (chosen «📚 من المسلسل» on the map).
 */
export async function takeSeriesCast(project: FilmProject, sheetId: string, castId: unknown) {
  if (!project.series_id) throw new UserError("هذا مو مشهد من مسلسل.", 400);
  if (!isSheetId(sheetId)) throw new UserError("طلب غير صحيح.", 400);
  const { data: c } = await db().from("film_series_cast").select("id,name,storage_path,status").eq("id", String(castId)).eq("series_id", project.series_id).maybeSingle();
  if (!c?.storage_path || c.status !== "ready") throw new UserError("صورتها في المسلسل مو جاهزة بعد.", 409);
  const name = `upload-${sheetId}-${Date.now()}.png`;
  const path = `${projectDir(project)}/sheets/${name}`;
  const copied = await storage.from(FILM_BUCKET).copy(c.storage_path, path);
  if (copied.error) throw new UserError("ما قدرنا ننسخ الصورة؛ جرّب مرة ثانية.", 502);
  await db().from("film_assets").update({ status: "rejected" }).eq("project_id", project.id).eq("kind", "upload").eq("ref_key", sheetId);
  const { error } = await db().from("film_assets").insert({
    project_id: project.id, kind: "upload", ref_key: sheetId, storage_path: path, file_name: name, mime: "image/png", status: "uploaded", meta: { series_cast: c.id, series_name: c.name },
  });
  if (error) throw error;
}
