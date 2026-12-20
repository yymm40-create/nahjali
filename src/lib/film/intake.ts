import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { callClaudeJson, claudeCost, type ClaudePart } from "./anthropic";
import { storyLink, storyPdf, storyUpload, isYoutubeLink } from "./story-link";
import { LESSON_INTAKE_RULES, lessonFormat, type LessonFormat } from "@config/film-lesson";
import { AD_FORMATS, AD_HOOKS, AD_INTAKE_RULES, AD_MOTIONS, AD_OBJECTIVES, adBrandLines, adBrandRole, adFormat, adHook, adMotion, adObjective, adStudioLines, type AdBrandRole, type AdFormat, type AdHook, type AdMotion, type AdObjective } from "@config/film-ad";
import { listenToFiles, listenToLinks } from "@/lib/link-listen";
import { isUuid, uploadViews, type UploadRow } from "@/lib/jawad/server/uploads";
import { getOwnedProject } from "./access";
import { requireSeries } from "./series";
import { productPageLines, readProductPage } from "./product-link";
import { brandKitFor } from "@/lib/jawad/server/taste";

import { ANIME_INTAKE_RULES, normalizeAnimePlan, type AnimePlan } from "@config/film-anime";

const db = () => createAdminClient();
const text = (value: unknown, max: number) => (typeof value === "string" ? value.trim().slice(0, max) : "");
const KINDS = ["scene", "film", "series", "lesson", "ad"] as const;
export type JourneyKind = (typeof KINDS)[number];

export interface JourneyIntake {
  title: string;
  concept: string;
  understanding: string;
  fixedFacts: string[];
  targetDurationSec: number | null;
  characters: { name: string; description: string }[];
  places: { name: string; description: string }[];
  scenePlan: { number: number; title: string; summary: string; goal: string; transition: string }[];
  episodePlan: { number: number; title: string; summary: string; scenes: string[] }[];
  questions: { id: string; question: string; why: string; options: string[]; required: boolean }[];
  /** «🎓 درس لطلابك» (config/film-lesson.ts): the lesson's plan — only a lesson has it, and it marks the project as one */
  lesson?: LessonPlan | null;
  /** «📣 إعلان» (config/film-ad.ts): the ad's plan — only an ad has it, and it marks the project as one */
  ad?: AdPlan | null;
  /** «ستوديو الأنمي» (config/film-anime.ts): only an anime work has it, and it marks the project as one */
  anime?: AnimePlan | null;
}

/** An ad's plan as سجاد understood it, only from the person's words and pictures (empty where they said nothing). */
export interface AdPlan {
  brand: string;
  product: string;
  message: string;
  audience: string;
  ending: string;
  /** the reference ad's shots, camera, cuts, rhythm and mood, for the director to follow (empty without one) */
  imitate: string;
  /** where the reference ad came from (a YouTube link or the name of the person's video); empty without one */
  reference: string;
  /** «استوديو الإعلانات»: the ad's kind (config/film-ad.ts AD_FORMATS; "auto" = سجاد's pick was left open) */
  format: AdFormat;
  /** how it opens: the hook's style ("" = none said) and its line or shot */
  hookStyle: AdHook | "";
  hook: string;
  /** the call at its end, its goal, the language it speaks, the offer as the person said it */
  cta: string;
  objective: AdObjective | "";
  language: string;
  offer: string;
  /** the product's selling points (facts the person gave), and the product's camera moves (AD_MOTIONS) */
  points: string[];
  motions: AdMotion[];
  /** «🔗 رابط المنتج»: the product page the facts came from ("" without one) */
  productUrl: string;
  /** «🎨 هويتي»: the brand's colours (hex) and its voice line, when the person brought his saved brand kit */
  colors: string[];
  voice: string;
}

/** A lesson's plan as سجاد understood it: its one question, its points in order, the students, and its visual shape. */
export interface LessonPlan {
  format: LessonFormat;
  question: string;
  points: string[];
  audience: string;
}

export interface JourneyIntakeBody {
  draftId?: unknown;
  targetType?: unknown;
  targetId?: unknown;
  kind?: unknown;
  title?: unknown;
  story?: unknown;
  fixedFacts?: unknown;
  targetDurationSec?: unknown;
  answers?: unknown;
  previous?: unknown;
  intake?: unknown;
  action?: unknown;
  /** the Claude model the person chose (config/claude-models.ts) */
  model?: unknown;
  /** «📣 إعلان»: the brand's pictures (the person's own image uploads) and what each one is */
  brand?: unknown;
  /** «📣 إعلان»: the ad's kind and the product's camera moves the person picked (kept as they are) */
  adFormat?: unknown;
  adMotions?: unknown;
  /** «🔗 رابط المنتج»: the product page as the page read it (lib/film/product-link) */
  productPage?: unknown;
  /** «🎨 هويتي»: bring the person's saved brand kit (its colours and voice; the logo comes as a brand picture) */
  useKit?: unknown;
  /** «ستوديو الأنمي»: true when the work is started from the anime branch */
  anime?: unknown;
  /** the story given as a YouTube link (lib/film/story-link): the person's upload of the video's frames, when the page
   * could download it */
  youtube?: { sheetId?: unknown } | null;
}

const string = { type: "string" } as const;
const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["title", "concept", "understanding", "fixedFacts", "targetDurationSec", "characters", "places", "scenePlan", "episodePlan", "questions"],
  properties: {
    title: string,
    concept: string,
    understanding: string,
    fixedFacts: { type: "array", items: string },
    targetDurationSec: { anyOf: [{ type: "integer" }, { type: "null" }] },
    characters: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "description"], properties: { name: string, description: string } } },
    places: { type: "array", items: { type: "object", additionalProperties: false, required: ["name", "description"], properties: { name: string, description: string } } },
    scenePlan: { type: "array", items: { type: "object", additionalProperties: false, required: ["number", "title", "summary", "goal", "transition"], properties: { number: { type: "integer" }, title: string, summary: string, goal: string, transition: string } } },
    episodePlan: { type: "array", items: { type: "object", additionalProperties: false, required: ["number", "title", "summary", "scenes"], properties: { number: { type: "integer" }, title: string, summary: string, scenes: { type: "array", items: string } } } },
    questions: { type: "array", items: { type: "object", additionalProperties: false, required: ["id", "question", "why", "options", "required"], properties: { id: string, question: string, why: string, options: { type: "array", items: string }, required: { type: "boolean" } } } },
  },
} as const;

/** A lesson's gate: the same reply, plus the lesson's plan. */
const LESSON_SCHEMA = {
  ...SCHEMA,
  required: [...SCHEMA.required, "lesson"],
  properties: {
    ...SCHEMA.properties,
    lesson: {
      type: "object",
      additionalProperties: false,
      required: ["format", "question", "points", "audience"],
      properties: { format: { type: "string", enum: ["story", "model", "hypermotion"] }, question: string, points: { type: "array", items: string }, audience: string },
    },
  },
} as const;

/** An ad's gate: the same reply, plus the ad's plan. */
const AD_SCHEMA = {
  ...SCHEMA,
  required: [...SCHEMA.required, "ad"],
  properties: {
    ...SCHEMA.properties,
    ad: {
      type: "object",
      additionalProperties: false,
      required: ["brand", "product", "message", "audience", "ending", "imitate", "format", "hookStyle", "hook", "cta", "objective", "language", "offer", "points", "motions"],
      properties: {
        brand: string, product: string, message: string, audience: string, ending: string, imitate: string,
        format: { type: "string", enum: AD_FORMATS.map((f) => f.id) },
        hookStyle: { type: "string", enum: ["", ...AD_HOOKS.map((h) => h.id)] },
        hook: string,
        cta: string,
        objective: { type: "string", enum: ["", ...AD_OBJECTIVES.map((o) => o.id)] },
        language: string,
        offer: string,
        points: { type: "array", items: string },
        motions: { type: "array", items: { type: "string", enum: AD_MOTIONS.map((m) => m.id) } },
      },
    },
  },
} as const;

/** The product's camera moves as given (known ones only, each once, at most 6). */
export const readAdMotions = (value: unknown): AdMotion[] =>
  [...new Set((Array.isArray(value) ? value : []).map((m) => adMotion(m)?.id).filter((m): m is AdMotion => !!m))].slice(0, 6);

/** An ad plan as stored (null when there is none). */
export function normalizeAdPlan(value: unknown): AdPlan | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  return {
    brand: text(raw.brand, 200),
    product: text(raw.product, 1000),
    message: text(raw.message, 1000),
    audience: text(raw.audience, 300),
    ending: text(raw.ending, 500),
    imitate: text(raw.imitate, 6000),
    reference: text(raw.reference, 400),
    format: adFormat(raw.format)?.id ?? "auto",
    hookStyle: adHook(raw.hookStyle)?.id ?? "",
    hook: text(raw.hook, 300),
    cta: text(raw.cta, 200),
    objective: adObjective(raw.objective)?.id ?? "",
    language: text(raw.language, 80),
    offer: text(raw.offer, 300),
    points: (Array.isArray(raw.points) ? raw.points : []).map((p) => text(p, 200)).filter(Boolean).slice(0, 8),
    motions: readAdMotions(raw.motions),
    productUrl: /^https?:\/\//i.test(text(raw.productUrl, 600)) ? text(raw.productUrl, 600) : "",
    colors: (Array.isArray(raw.colors) ? raw.colors : []).map((c) => text(c, 9)).filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6),
    voice: text(raw.voice, 200),
  };
}

/** The brand's pictures sent to the gate: the person's own ready image uploads, each with its role. */
export function readBrand(value: unknown): { fileId: string; role: AdBrandRole; name: string }[] {
  return (Array.isArray(value) ? value : [])
    .map((b) => (b && typeof b === "object" ? (b as Record<string, unknown>) : {}))
    .flatMap((b) => (isUuid(b.fileId) && adBrandRole(b.role) ? [{ fileId: String(b.fileId).toLowerCase(), role: adBrandRole(b.role)!.id, name: text(b.name, 120) }] : []))
    .slice(0, 12);
}

/** A lesson plan as stored (null when there is none, or it is not one). */
export function normalizeLessonPlan(value: unknown): LessonPlan | null {
  if (!value || typeof value !== "object") return null;
  const raw = value as Record<string, unknown>;
  const format = lessonFormat(raw.format)?.id ?? "story";
  return {
    format,
    question: text(raw.question, 300),
    points: (Array.isArray(raw.points) ? raw.points : []).map((p) => text(p, 400)).filter(Boolean).slice(0, 8),
    audience: text(raw.audience, 200),
  };
}

const cleanKind = (value: unknown): JourneyKind => (KINDS.includes(value as JourneyKind) ? (value as JourneyKind) : "scene");

export function normalizeJourneyIntake(value: unknown): JourneyIntake {
  if (!value || typeof value !== "object") throw new UserError("فهم سجاد غير مكتمل؛ أعد المحاولة.", 502);
  const raw = value as Partial<JourneyIntake>;
  const rows = <T>(input: unknown, map: (item: Record<string, unknown>, index: number) => T) => (Array.isArray(input) ? input : []).filter((item): item is Record<string, unknown> => !!item && typeof item === "object").slice(0, 60).map(map);
  return {
    title: text(raw.title, 80),
    concept: text(raw.concept, 20000),
    understanding: text(raw.understanding, 5000),
    fixedFacts: (Array.isArray(raw.fixedFacts) ? raw.fixedFacts : []).map((item) => text(item, 500)).filter(Boolean).slice(0, 20),
    targetDurationSec: Number.isInteger(raw.targetDurationSec) && Number(raw.targetDurationSec) > 0 && Number(raw.targetDurationSec) <= 3600 ? Number(raw.targetDurationSec) : null,
    characters: rows(raw.characters, (item) => ({ name: text(item.name, 100), description: text(item.description, 1000) })).filter((item) => item.name),
    places: rows(raw.places, (item) => ({ name: text(item.name, 100), description: text(item.description, 1000) })).filter((item) => item.name),
    scenePlan: rows(raw.scenePlan, (item, index) => ({ number: index + 1, title: text(item.title, 100) || `مشهد ${index + 1}`, summary: text(item.summary, 2000), goal: text(item.goal, 500), transition: text(item.transition, 500) })),
    episodePlan: rows(raw.episodePlan, (item, index) => ({ number: index + 1, title: text(item.title, 100) || `حلقة ${index + 1}`, summary: text(item.summary, 2000), scenes: (Array.isArray(item.scenes) ? item.scenes : []).map((scene) => text(scene, 500)).filter(Boolean).slice(0, 60) })),
    questions: rows(raw.questions, (item, index) => ({ id: text(item.id, 80) || `q${index + 1}`, question: text(item.question, 500), why: text(item.why, 500), options: (Array.isArray(item.options) ? item.options : []).map((option) => text(option, 200)).filter(Boolean).slice(0, 3), required: item.required !== false })).filter((item) => item.question).slice(0, 4),
    ...(normalizeLessonPlan(raw.lesson) ? { lesson: normalizeLessonPlan(raw.lesson) } : {}),
    ...(normalizeAdPlan(raw.ad) ? { ad: normalizeAdPlan(raw.ad) } : {}),
    ...(normalizeAnimePlan(raw.anime) ? { anime: normalizeAnimePlan(raw.anime) } : {}),
  };
}

async function existingContext(userId: string, targetType: string, targetId: string) {
  if (!targetId) return "";
  if (targetType === "series") {
    const { series } = await requireSeries(targetId, userId, true);
    const [{ data: episodes }, { data: scenes }] = await Promise.all([
      db().from("film_episodes").select("number,title").eq("series_id", series.id).order("number"),
      db().from("film_projects").select("title,story,scene_number,stage").eq("series_id", series.id).order("scene_number"),
    ]);
    return `مشروع قديم مطلوب تحويله دون حذف شيء:\nالنوع: مسلسل\nالاسم: ${series.title}\nالوصف: ${series.about}\nدليل المسلسل: ${series.bible ?? ""}\nالستايل: ${series.style ?? ""}\nالحلقات: ${JSON.stringify(episodes ?? []).slice(0, 5000)}\nالمشاهد الموجودة: ${JSON.stringify(scenes ?? []).slice(0, 9000)}`;
  }
  const project = await getOwnedProject(targetId, userId, "all");
  if (project.user_id !== userId || project.series_id) throw new UserError("التحويل متاح لصاحب المشروع المستقل فقط.", 403);
  const [{ data: versions }, { count: messages }] = await Promise.all([
    db().from("film_versions").select("stage,kind,status,body").eq("project_id", project.id).order("created_at").limit(30),
    db().from("film_messages").select("id", { count: "exact", head: true }).eq("project_id", project.id),
  ]);
  return `مشروع قديم مطلوب تحويله دون حذف شيء:\nالنوع المسجل: ${(project as { kind?: string }).kind ?? "scene"}\nالعنوان: ${project.title}\nالقصة: ${project.story}\nالثوابت: ${project.fixed_facts}\nالمدة: ${project.target_duration_sec ?? "غير محددة"}\nالمرحلة: ${project.stage}\nبدأ العمل: ${(messages ?? 0) > 0 ? "نعم" : "لا"}\nالمخرجات الموجودة: ${JSON.stringify(versions ?? []).slice(0, 12000)}`;
}

export async function understandJourney(user: { id: string; email?: string | null }, body: JourneyIntakeBody) {
  const kind = cleanKind(body.kind);
  const targetType = body.targetType === "series" ? "series" : body.targetType === "project" ? "project" : "draft";
  const targetId = text(body.targetId, 80);
  const context = await existingContext(user.id, targetType, targetId);
  const answers = body.answers && typeof body.answers === "object" ? JSON.stringify(body.answers).slice(0, 8000) : "{}";
  const previous = body.previous && typeof body.previous === "object" ? JSON.stringify(body.previous).slice(0, 16000) : "{}";
  const lesson = kind === "lesson";
  const ad = kind === "ad";
  // «ستوديو الأنمي»: a scene or a film made as anime
  const anime = body.anime === true && (kind === "scene" || kind === "film");
  // «استوديو الإعلانات»: the ad's kind and the product's moves the person picked go as they are
  const pickedFormat = ad ? adFormat(body.adFormat) : null;
  const pickedMotions = ad ? readAdMotions(body.adMotions) : [];
  const adPicks = [
    pickedFormat && pickedFormat.id !== "auto" ? `نوع الإعلان اللي اختاره: ${pickedFormat.id} (${pickedFormat.ar}) — ثابت` : "",
    pickedMotions.length ? `حركات المنتج اللي اختارها: ${pickedMotions.join("، ")} — ثابتة` : "",
  ].filter(Boolean).join("\n");
  // «🔗 رابط المنتج» and «🎨 هويتي»: the product page's facts and the saved brand kit, said as what they are
  const page = ad ? readProductPage(body.productPage) : null;
  const kit = ad && body.useKit === true ? await brandKitFor(user.id) : null;
  const sources = [
    page ? productPageLines(page) : "",
    kit && (kit.colors.length || kit.voice) ? ["## هويتي (هوية البراند المحفوظة عند صاحب الإعلان)", kit.colors.length ? `- ألوان البراند: ${kit.colors.join("، ")}` : "", kit.voice ? `- نبرة البراند: ${kit.voice}` : ""].filter(Boolean).join("\n") : "",
  ].filter(Boolean).join("\n\n");
  const prompt = `نوع العمل: ${kind === "scene" ? "مشهد قصير مستقل" : kind === "film" ? "فيلم سينمائي كامل" : lesson ? "درس تعليمي لطلاب" : ad ? "إعلان لبراند" : "مسلسل كامل"}
العنوان المبدئي: ${text(body.title, 80)}
فكرة المستخدم/قصته: ${text(body.story, 20000)}
الثوابت التي كتبها: ${text(body.fixedFacts, 5000)}
المدة المقترحة: ${text(body.targetDurationSec, 20) || "غير محددة"}
إجابات المستخدم على أسئلتك السابقة: ${answers}
فهمك السابق الذي يجب تحديثه بدل البدء من الصفر: ${previous}
${context ? `\n${context}` : ""}${lesson ? `\n\n${LESSON_INTAKE_RULES}` : ""}${ad ? `\n\n${AD_INTAKE_RULES}` : ""}${anime ? `\n\n${ANIME_INTAKE_RULES}` : ""}${adPicks ? `\n\n${adPicks}` : ""}${sources ? `\n\n${sources}` : ""}`;

  // one plain call: the rules are the (cached) system, the reply's shape is enforced by the schema. The Managed Agent path
  // added the whole prompt + schema to a session that kept every earlier pass, was priced as Opus whatever the person
  // chose, and on a failure paid twice
  // «🔗 رابط يوتيوب»: the video is looked at (its frames, downloaded by the page) and heard (its words), and the film is
  // built on it with the person's note — what he understood is shown for confirmation before anything is written
  const video = await watchLink(user.id, text(body.story, 20000), body.youtube);
  // «📄 ملف PDF»: the lesson's file itself, read by Claude (its pages, text and pictures)
  const pdf = await readPdf(user.id, text(body.story, 20000));
  const content: ClaudePart[] = [{ type: "text", text: prompt }];
  if (video) {
    content.push({ type: "text", text: video.text });
    if (video.sheetUrl) content.push({ type: "image", url: video.sheetUrl });
  }
  if (pdf) content.push({ type: "text", text: pdf.text }, { type: "doc", url: pdf.url, name: pdf.name });
  // «📣 إعلان»: the brand's pictures, looked at as they are (the logo, the product, the colours)
  const brand = ad ? await brandPictures(user.id, body.brand) : [];
  if (brand.length) {
    content.push({ type: "text", text: `${adBrandLines(brand.map((b) => ({ role: b.role, name: b.name, assetId: null })))}\n\nالصور مرفقة بنفس الترتيب:` });
    for (const b of brand) content.push({ type: "image", url: b.url });
  }
  const r = await callClaudeJson<JourneyIntake>({ system: INTAKE_RULES, turns: [{ role: "user", content: video || pdf || brand.length ? content : prompt }], schema: lesson ? LESSON_SCHEMA : ad ? AD_SCHEMA : SCHEMA, maxTokens: 12000, effort: "medium" });
  const intake = normalizeJourneyIntake(r.data);
  // a lesson / an ad always carries its plan (it marks the project as one); anything else never does
  if (lesson) intake.lesson = intake.lesson ?? normalizeLessonPlan({});
  else delete intake.lesson;
  if (ad) {
    // the reference ad (a link or the person's video): where it came from; without one there is nothing to imitate
    const story = text(body.story, 20000);
    const link = storyLink(story);
    const upload = link ? null : storyUpload(story);
    const reference = link ? `رابط يوتيوب: ${link.url}` : upload?.video ? `فيديو من جهازه: «${upload.video.name}»` : "";
    const plan = intake.ad ?? normalizeAdPlan({})!;
    intake.ad = {
      ...plan,
      reference,
      imitate: reference ? plan.imitate : "",
      // the person's picks win: his kind, and every move he chose (with any سجاد added)
      format: pickedFormat && pickedFormat.id !== "auto" ? pickedFormat.id : plan.format,
      motions: readAdMotions([...pickedMotions, ...plan.motions]),
      productUrl: page?.url ?? "",
      colors: kit?.colors.filter((c) => /^#[0-9a-f]{6}$/i.test(c)).slice(0, 6) ?? [],
      voice: kit?.voice.slice(0, 200) ?? "",
    };
  } else delete intake.ad;
  if (anime) intake.anime = { on: true };
  else delete intake.anime;
  return { intake, usd: claudeCost(r.usage) + (video?.usd ?? 0) };
}

/**
 * «📄 ملف PDF» (the lesson path): the person's uploaded PDF and his note, for Claude to read as a document. null when the
 * story is not a PDF; a PDF way with no file yet is the person's to finish.
 */
async function readPdf(userId: string, story: string): Promise<{ text: string; url: string; name: string } | null> {
  const given = storyPdf(story);
  if (!given) return null;
  if (!given.pdf) throw new UserError("ارفع ملف الدرس (PDF) أول، وبعدها خل سجاد يفهمه.", 400);
  const file = await ownUpload(userId, given.pdf.fileId, "doc");
  if (!file) throw new UserError("ملف الدرس ما انلقى (ربما انحذف). ارفعه من جديد.", 400);
  const text = [
    "## الدرس ملف PDF",
    `المعلم ما كتب الدرس: أرفق ملفه («${given.pdf.name || file.name}») وتحته توضيحه: ${given.note ? `«${given.note}»` : "(ما كتب توضيح — افهم الدرس من الملف واختر أنت)"}.`,
    "الملف مرفق بعد هذا النص: اقرأه كله (نصه وصوره وجداوله) وابنِ فهمك عليه بأمانة. لا تنسخ اسم الملف ولا رقمه في concept.",
  ].join("\n\n");
  return { text, url: file.url, name: given.pdf.name || file.name };
}

const IMITATE_SCHEMA = { type: "object", additionalProperties: false, required: ["imitate"], properties: { imitate: string } } as const;

/**
 * «📣 إعلان» for a project already started: سجاد looks at a reference ad (a YouTube link or the person's video, with the
 * frames the page laid out) and hears it, and writes its style for the director to follow — its shots in order, the
 * camera, the cuts, the rhythm and the mood. The ad's own story is not re-read.
 */
export async function imitateReference(userId: string, story: string, youtube: JourneyIntakeBody["youtube"]) {
  const video = await watchLink(userId, story, youtube);
  if (!video) throw new UserError("حط رابط يوتيوب أو ارفع فيديو الإعلان المرجعي.", 400);
  const rules = AD_INTAKE_RULES.split("\n").find((l) => l.startsWith("- ad.imitate:")) ?? "";
  const content: ClaudePart[] = [
    { type: "text", text: `هذا إعلان مرجعي يبي صاحب البراند إعلانه يشابهه.\n\n${video.text}\n\nالمطلوب الحين imitate فقط، بالعربي:\n${rules}` },
  ];
  if (video.sheetUrl) content.push({ type: "image", url: video.sheetUrl });
  const r = await callClaudeJson<{ imitate: string }>({ system: INTAKE_RULES, turns: [{ role: "user", content }], schema: IMITATE_SCHEMA, maxTokens: 4000, effort: "medium" });
  return { imitate: text(r.data.imitate, 6000), usd: claudeCost(r.usage) + video.usd };
}

/** The brand's pictures given at the gate: each one the person's own ready image, with a short-lived link. */
async function brandPictures(userId: string, value: unknown) {
  const out: { role: AdBrandRole; name: string; url: string }[] = [];
  for (const b of readBrand(value)) {
    const file = await ownUpload(userId, b.fileId, "image");
    if (file) out.push({ role: b.role, name: b.name || file.name, url: file.url });
  }
  return out;
}

/** One of the person's own uploads (owned, ready, of this kind), with a short-lived link. */
export async function ownUpload(userId: string, id: unknown, kind: "image" | "video" | "doc") {
  if (!isUuid(id)) return null;
  const { data } = await db().from("jawad_uploads").select("*").eq("id", id).eq("user_id", userId).maybeSingle();
  if (!data || (data as UploadRow).kind !== kind) return null;
  const view = (await uploadViews([data as UploadRow]))[0];
  return view?.url ? { url: view.url, name: view.fileName || (kind === "doc" ? "ملف" : "فيديو") } : null;
}

/**
 * The story given as a video — a YouTube link or the person's own upload (lib/film/story-link): its words (heard through
 * the link or the stored file, kept by the video's id so a re-check reads them back free) and its frames (the person's
 * upload of the frame sheet the page made), with what سجاد must do with them. null when the story was written.
 */
async function watchLink(userId: string, story: string, youtube: JourneyIntakeBody["youtube"]): Promise<{ text: string; sheetUrl: string | null; usd: number } | null> {
  const link = storyLink(story);
  const upload = link ? null : storyUpload(story);
  if (!link && !upload) return null;
  if (link && !isYoutubeLink(link.url)) throw new UserError("حط رابط فيديو يوتيوب صحيح. المتاح الحين روابط يوتيوب بس.", 400);
  if (upload && !upload.video) throw new UserError("ارفع الفيديو أول، وبعدها خل سجاد يفهمه.", 400);
  const note = (link ?? upload)!.note;
  const sheetId = link ? (youtube && typeof youtube === "object" ? youtube.sheetId : null) : upload!.video!.sheetId;
  const [heard, sheet] = await Promise.all([
    (async () => {
      if (link) return listenToLinks(link.url, [], { budgetMs: 90_000 });
      const video = await ownUpload(userId, upload!.video!.videoId, "video");
      if (!video) throw new UserError("الفيديو المرفوع ما انلقى (ربما انحذف). ارفعه من جديد.", 400);
      return listenToFiles([{ id: upload!.video!.videoId, kind: "video", name: video.name, url: video.url }], [], { budgetMs: 90_000 });
    })().catch((e) => {
      if (e instanceof UserError) throw e;
      return null;
    }),
    ownUpload(userId, sheetId, "image").catch(() => null),
  ]);
  const sheetUrl = sheet?.url ?? null;
  const what = link ? `رابط فيديو يوتيوب (${link.url})` : `فيديو رفعه من جهازه («${upload!.video!.name}»)`;
  const text = [
    "## القصة فيديو",
    `المستخدم ما كتب قصة: أعطاك ${what} لتبني فيلمه عليه، وتحته توضيحه: ${note ? `«${note}»` : "(ما كتب توضيح — اسأله وش يبي منه: نفس القصة، أو فكرتها بس، أو ستايلها وحركة كاميرتها)"}.`,
    sheetUrl
      ? "الصورة المرفقة لقطات من الفيديو نفسه مرتبة بالوقت (الوقت مكتوب على كل لقطة). شفها وحلل منها: الشخصيات وشكلها ولبسها، المكان، الستايل البصري (واقعي/كرتون/أنمي…)، الإضاءة والألوان، حركة الكاميرا وتقطيع اللقطات، وتسلسل الأحداث."
      : "صور الفيديو ما انشافت: اشتغل من كلامه (وعنوانه إن وجد)، وقل في understanding إنك ما شفت الصورة، ولا تخترع وصف مشاهد.",
    heard?.block || "كلام الفيديو ما انسمع.",
    "المطلوب: understanding تشرح للمستخدم ببساطة وش فهمت من الفيديو (القصة وتسلسلها، الشخصيات، المكان، الستايل، الكاميرا) وكيف بتبني فيلمه عليه حسب توضيحه — هذا اللي بيأكده قبل ما يبدأ السيناريست. concept قصة كاملة مبنية على الفيديو وتوضيحه (لا تنسخ الرابط ولا أرقام الملفات فيها). title عنوان مناسب لو العنوان المبدئي فاضي. لا تخترع تفاصيل ما في الفيديو ولا التوضيح، واسأل عن الناقص في questions.",
  ].join("\n\n");
  return { text, sheetUrl, usd: heard?.usd ?? 0 };
}

/** سجاد's rules at the journey's gate (the same every pass, so they are read from the cache). */
const INTAKE_RULES = `أنت سجاد في بوابة الرحلة السينمائية الجديدة. مهمتك الآن الفهم والتحقق فقط، لا تبدأ كتابة السيناريو ولا تولّد صورًا أو فيديو. لا تخمّن، وافصل الأسئلة المانعة عن الفهم المؤكد.

القواعد:
- حافظ على فكرة المستخدم ونهايته وما أنجزه سابقًا. لا تستبدله ولا تخترع قرارًا.
- اختصر الطريق من دون تخمين: اسأل فقط عن معلومة تؤثر فعلًا على القصة أو الاستمرارية أو الدقة أو تكلفة التنفيذ.
- بحد أقصى 4 أسئلة في المرور، وكل سؤال له 2–3 خيارات قصيرة والموصى به أولًا. إذا كتب المستخدم أنه لا يعرف، اقترح قرارًا واضحًا لكنه يبقى سؤالًا حتى يختاره.
- إذا أجاب عن نقطة، ادمجها ولا تسألها مرة أخرى. إذا لا توجد نقاط مانعة، questions تكون فارغة.
- المشهد القصير: لحظة واحدة ومكان/هدف واضح ونهاية داخل المشهد؛ scenePlan عنصر واحد.
- الفيلم: بداية وتحول وذروة ونهاية، وخريطة مشاهد مترابطة في scenePlan. لا تختصر عدد المشاهد على حساب المنطق أو الجودة.
- المسلسل: عالم وقوس كبير وشخصيات ثابتة، وخطة أولية للحلقات في episodePlan، وكل مشهد لاحق يمر بنفس رحلة المشهد الواحد.
- لا تستخدم أسماء فنانين أحياء كاختصار للستايل.
- understanding ملخص عربي بسيط لما فهمته وما سيُثبّت بعد التأكيد.
- concept صياغة كاملة أمينة تصلح لتسليمها للسيناريست، وليست فكرة جديدة منك.
- fixedFacts للقرارات التي يجب ألا تتغير فقط.`;

export function journeyIntakeText(intake: JourneyIntake) {
  const parts = [`فهم سجاد المعتمد للرحلة الجديدة:\n${intake.understanding}`, `الصياغة المعتمدة:\n${intake.concept}`];
  if (intake.lesson) {
    const l = intake.lesson;
    const f = lessonFormat(l.format);
    parts.push(
      [
        "خطة الدرس المعتمدة:",
        `- الشكل: ${f ? `${f.ar} (${f.id})` : l.format}`,
        "- الستايل: الانحراف الأسلوبي (ثابت)",
        l.question ? `- سؤال الدرس: ${l.question}` : "",
        l.audience ? `- الطلاب: ${l.audience}` : "",
        l.points.length ? `- النقاط بالترتيب:\n${l.points.map((p, i) => `  ${i + 1}. ${p}`).join("\n")}` : "",
      ].filter(Boolean).join("\n"),
    );
  }
  if (intake.ad) {
    const a = intake.ad;
    parts.push(
      [
        "خطة الإعلان المعتمدة (من كلام صاحب البراند وصوره فقط):",
        a.brand ? `- البراند: ${a.brand}` : "",
        a.product ? `- المنتج: ${a.product}` : "",
        a.message ? `- الرسالة: ${a.message}` : "",
        a.audience ? `- الجمهور: ${a.audience}` : "",
        a.ending ? `- النهاية: ${a.ending}` : "",
        ...adStudioLines(a),
        a.reference ? `- الإعلان المرجعي: ${a.reference}` : "",
        a.imitate ? `- أسلوب الإعلان المرجعي اللي ننقله (اللقطات، الكاميرا، الإيقاع):\n${a.imitate}` : "",
      ].filter(Boolean).join("\n"),
    );
  }
  if (intake.fixedFacts.length) parts.push(`ثوابت لا تتغير:\n${intake.fixedFacts.map((fact) => `- ${fact}`).join("\n")}`);
  if (intake.characters.length) parts.push(`الشخصيات:\n${intake.characters.map((item) => `- ${item.name}: ${item.description}`).join("\n")}`);
  if (intake.places.length) parts.push(`البيئات:\n${intake.places.map((item) => `- ${item.name}: ${item.description}`).join("\n")}`);
  if (intake.scenePlan.length) parts.push(`خريطة المشاهد:\n${intake.scenePlan.map((scene) => `${scene.number}. ${scene.title}: ${scene.summary} | الهدف: ${scene.goal} | الانتقال: ${scene.transition}`).join("\n")}`);
  if (intake.episodePlan.length) parts.push(`خريطة الحلقات:\n${intake.episodePlan.map((episode) => `${episode.number}. ${episode.title}: ${episode.summary} | المشاهد: ${episode.scenes.join("، ")}`).join("\n")}`);
  return parts.join("\n\n").slice(0, 20000);
}

export async function confirmJourneyUpgrade(userId: string, body: JourneyIntakeBody) {
  const intake = normalizeJourneyIntake(body.intake);
  if (intake.questions.some((question) => question.required)) throw new UserError("كمّل أسئلة سجاد المانعة قبل التحويل.", 409);
  const targetId = text(body.targetId, 80);
  const targetType = body.targetType === "series" ? "series" : "project";
  if (targetType === "series") {
    const { series } = await requireSeries(targetId, userId, true);
    const pendingPlan = intake.episodePlan.length ? {
      note: "خطة التحويل إلى الرحلة الجديدة التي أكدها المستخدم مع سجاد.",
      episodes: intake.episodePlan.map((episode) => ({ number: episode.number, title: episode.title, summary: episode.summary, scenes: episode.scenes.map((scene) => ({ title: scene.slice(0, 80), brief: scene, assignee: "" })) })),
    } : null;
    const patch: Record<string, unknown> = { workflow_version: 2, intake, ...(pendingPlan ? { pending_plan: pendingPlan } : {}) };
    if (!series.about.trim()) patch.about = intake.concept.slice(0, 4000);
    if (!series.bible?.trim()) patch.bible = journeyIntakeText(intake).slice(0, 30000);
    const { error } = await db().from("film_series").update(patch).eq("id", series.id);
    if (error) throw error;
    if (pendingPlan) {
      const fresh = { ...series, pending_plan: pendingPlan };
      await (await import("./sajjad")).applyPlan(fresh, userId);
    }
    return { ok: true, reviewRequired: false };
  }
  const project = await getOwnedProject(targetId, userId, "all");
  if (project.user_id !== userId || project.series_id) throw new UserError("التحويل متاح لصاحب المشروع المستقل فقط.", 403);
  const { count } = await db().from("film_messages").select("id", { count: "exact", head: true }).eq("project_id", project.id);
  const started = (count ?? 0) > 0;
  const patch: Record<string, unknown> = { workflow_version: 2, intake, kind: cleanKind(body.kind) === "film" ? "film" : "scene" };
  if (!started) {
    patch.title = intake.title || project.title;
    patch.story = intake.concept || project.story;
    patch.fixed_facts = intake.fixedFacts.join("\n").slice(0, 5000) || project.fixed_facts;
    patch.target_duration_sec = intake.targetDurationSec ?? project.target_duration_sec;
  }
  const { error } = await db().from("film_projects").update(patch).eq("id", project.id);
  if (error) throw error;
  if (started) await db().from("film_versions").update({ stale: true }).eq("project_id", project.id).eq("status", "approved");
  return { ok: true, reviewRequired: started };
}
