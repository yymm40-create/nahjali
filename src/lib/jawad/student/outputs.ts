// «الطالب الذكي» — making the outputs: plans, trials, final files, revisions. Server only.
// Each handler does one step per call (a chapter, a few questions, one audio part, one image, one render) and keeps
// what it made, so a stopped run continues where it was and a failed part is made again alone.

import { gptImageGenerator, gptImageModel } from "@config/jawad/gpt-image";
import { gptImagePickOf } from "@/lib/jawad/server/gpt-image-pick";
import { takeUnlimitedFast } from "@/lib/jawad/server/unlimited";
import { readSermonLength, SERMON_PARTS } from "@config/jawad/khateeb";
import { poemsCeilingUsd, sermonBrief, sermonPlanStep, tafsirCeilingUsd } from "./sermon";
import { defaultDesign, foldOf, isPaged, outputName, pagesOf, readBrief, STUDENT, wantsDocx, type Design } from "@config/jawad/student";
import { speechCode } from "@config/jawad/student-talk";
import { methodLine, studyAudience } from "@config/jawad/study-methods";
import { ELEVEN_PRICE } from "@config/jawad/generators";
import { providerUserId } from "@/lib/jawad/server/providers/common";
import { elevenSpeech } from "@/lib/jawad/server/providers/elevenlabs";
import { openaiImage } from "@/lib/jawad/server/providers/openai";
import { resolveVoice } from "@/lib/jawad/server/voices";
import { UserError } from "@/lib/api";
import { checkMp3, joinMp3, splitForSpeech, stripTashkeel } from "./audio";
import { askJson, claudeCeilingUsd, tokenRatioOf, withTokenRatio, type StudentPart } from "./claude";
import { allChars, allText, basedOn, levelLine, loadCtx, researchText, scopeRules, segText, understandingText, type Ctx } from "./context";
import { getFile, getOutput, joinText, putFile, saveOutput, sdb, sources, type Output } from "./db";
import type { Handler, Job, StepResult } from "./jobs";
import { BLOCK_TYPES, docText, emptyImage, type AudioPlan, type Block, type BrochurePlan, type Chapter, type Doc, type DocPlan, type Question, type QuizPlan, type SlidePlan } from "./model";
import { docDocx } from "./render/docx";
import { brochureHtml, docHtml, quizHtml, transcriptHtml } from "./render/html";
import { colorsOf } from "./render/css";
import { designFonts, fitPdf, fontFacesData, framePdf, htmlToPdf, slidesPdf, slidesPptx } from "./render/server";
import { countWords, frontPages, maxChapters, refitRatio, resizeTargets, wordBudget, type PageSize } from "./pages";
import { chapterSig, contentKey, keptChapters } from "./keep";
import { drawSlide, picturesPdf, picturesPptx, slideImageUsd, slideSig, type SlideQuality } from "./slide-images";
import { capSlides } from "./draw";
import { asDesigned, deckContent, deckFiles, deckSlideUsd, deckStep, deckTodo, deckUsd, redesignSlide, slotPatch } from "./deck-make";
import { isMax, maxFinal, maxUsd } from "./max-make";
import { slidesSource } from "./max-sources";
import { capacityOf, compactionLine } from "./capacity";
import { mapFinalStep, mapFinalUsd, mapPlanStep, mapPlanUsd } from "./mindmap-make";

/** Slides made as pictures with GPT Image 2 (the student's choice), and at which quality. */
const asPictures = (o: Output) => o.kind === "slides" && o.settings.render === "image";
const pictureQuality = (o: Output): SlideQuality => (o.settings.imageQuality === "medium" ? "medium" : "high");
/** Slides (within the first `limit`) whose picture is missing or was drawn from different content / style. */
const toDraw = (o: Output, plan: SlidePlan, limit?: number) =>
  plan.slides
    .slice(0, limit ?? plan.slides.length)
    .map((s, i) => ({ s, i }))
    .filter(({ s }) => !s.rendered?.path || s.rendered.sig !== slideSig(s, designOf(o), pictureQuality(o)))
    .map(({ i }) => i);

const IMAGE_MODEL = "gpt-image-2-2026-04-21";
/** Ceiling of one generated picture (gpt-image-2, 1536×1024, medium quality: $0.041 + prompt) — the real cost is settled. */
export const IMAGE_USD = 0.06;

const str = { type: "string" };
const strs = { type: "array", items: str };
export const BLOCK_SCHEMA = {
  type: "object",
  properties: {
    t: { type: "string", enum: BLOCK_TYPES.filter((t) => t !== "image") },
    text: str,
    title: str,
    items: { type: "array", items: { type: "object", properties: { title: str, text: str }, required: ["title", "text"], additionalProperties: false } },
    rows: { type: "array", items: strs },
    sources: { type: "array", items: { type: "integer" } },
    segments: strs,
  },
  required: ["t", "text", "title", "items", "rows", "sources", "segments"],
  additionalProperties: false,
};
const BLOCKS_SCHEMA = { type: "object", properties: { blocks: { type: "array", items: BLOCK_SCHEMA } }, required: ["blocks"], additionalProperties: false };

export const BLOCK_GUIDE = `Blocks (field "t"): h = sub-heading (text) · p = paragraph (text; **bold** and ==highlight== allowed sparingly) · list = bullet list (items[].text, optional items[].title) · note = a short margin note / tip · term = a term (title) and its definition (text) · quote = exact words from the material (text) and where (title) · addition = your own addition (only if allowed) · research = from the research (text + sources) · cards = parallel units (items: title + text) · steps = ordered steps (items) · compare = a table (rows[0] is the header row) · question = a review question · scene = a short scene / case (title + text).
Unused fields: empty string / empty array.`;

/** The student's own words about an output always win (the owner's rule): over the defaults, the density and taste. */
const STUDENT_FIRST = `The student's own requests (the setting "extra", their requests, and "The student now asks") come FIRST: follow them literally and in full, over every default here and over your own preferences (length, order, focus, tone, what to include or leave out). The only limit: never invent facts the material doesn't support.`;

const pageSize = (o: Output): PageSize => (o.settings.page === "A5" ? "A5" : "A4");

/** Words each chapter should have when the student asked for a page count (weighted by the material it covers). */
function chapterWords(c: Ctx, o: Output, plan: DocPlan) {
  // a sermon has a length to SAY (short, medium, long), not a page count: its words are shared among its four parts as the method sets them
  if (o.kind === "sermon") {
    // the preacher's own text keeps its own length; otherwise the length he picked
    const own = countWords(String(o.settings.draftText ?? ""));
    const total = (own > 100 ? own : readSermonLength(o.settings.length).words) * (Number(o.settings._wordScale) || 1);
    return plan.chapters.map((_, i) => Math.max(60, Math.round(total * (SERMON_PARTS[i]?.share ?? 0.15))));
  }
  const pages = pagesOf(o.settings);
  if (!pages || !isPaged(o.kind) || (o.kind === "book" && o.settings.writing === "verbatim")) return null;
  const k = Number(o.settings._wordScale) || 1;
  return wordBudget(pages, pageSize(o), plan.chapters.map((ch) => segChars(c, ch.segments) || 1)).chapters.map((w) => Math.max(40, Math.round(w * k)));
}

const DENSITY: Record<string, string> = {
  max: "the deepest: everything in the material in full depth — every idea, detail and nuance explained, with examples, links between ideas, and the why behind each point; long and thorough",
  high: "very detailed: keep every idea, explain fully, many examples from the material",
  medium: "balanced: the main ideas with enough explanation",
  low: "few words: the essentials only, short sentences",
};

export const designOf = (o: Output): Design => (o.settings.design as Design) ?? defaultDesign(o.kind === "book" ? "notebook" : "editorial");

// ───────────────────────────── estimates (USD ceilings, shown as coins before the student confirms) ─────────────────────────────

/** What a step's estimate is made of, by kind of price: Claude's writing, GPT Image 2's pictures, ElevenLabs' sound. */
export type StepParts = { claude: number; image: number; other: number };
const parts = (claude = 0, image = 0, other = 0): StepParts => ({ claude, image, other });
export const partsUsd = (p: StepParts) => p.claude + p.image + p.other;

export async function estimate(userId: string, o: Output, action: string, chapter = -1): Promise<number> {
  return partsUsd(await estimateParts(userId, o, action, chapter));
}

/** The estimate split by kind, so each part is charged its own profit (Claude 40٪, GPT Image 2 pictures 30٪, sound the general). */
export async function estimateParts(userId: string, o: Output, action: string, chapter = -1, questions: number[] = []): Promise<StepParts> {
  if (o.kind === "transcript") return parts();
  const c = await loadCtx(userId, o.project_id);
  // every ceiling below is made from the REAL tokens-per-character of this student's material (Anthropic's counter),
  // not a guess of one token for two characters: Arabic reads cheaper than that
  return withTokenRatio(await tokenRatioOf(allText(c)), async () => {
    const base = await estimateBase(c, o, action, chapter, questions);
    // «حيدرا ماكس»: the pages' design and check come on top of what the output costs to write (slides count it themselves)
    if (isMax(o) && o.kind !== "slides" && (action === "final" || action === "revise")) {
      return { ...base, claude: base.claude + (action === "revise" && chapter >= 0 ? deckSlideUsd(o.kind === "quiz" ? "a4" : "a4l") : maxUsd(o, 0)) };
    }
    return base;
  });
}

async function estimateBase(c: Ctx, o: Output, action: string, chapter = -1, questions: number[] = []): Promise<StepParts> {
  const chars = allChars(c) + (c.research ? 20_000 : 0);
  // «خطبة المنبر»: the verse's tafsir read from the book and put in plain words
  if (action === "tafsir") return parts(tafsirCeilingUsd());
  if (action === "poems") return parts(poemsCeilingUsd());
  if (action === "plan") {
    if (o.kind === "book" && o.settings.writing === "verbatim") return parts();
    if (o.kind === "audio") {
      // the reading text comes back whole (with diacritics): output tokens up to its length
      const n = audioSourceText(c, o, await depDoc(o)).length;
      return parts(claudeCeilingUsd(n, n) + Math.ceil(n / 6000) * claudeCeilingUsd(0, 0));
    }
    if (o.kind === "mindmap") return parts(mapPlanUsd(c, o));
    if (o.kind === "brochure") return parts(claudeCeilingUsd(Math.min(chars, 300_000), 5000));
    return parts(claudeCeilingUsd(Math.min(chars, 400_000), 16000));
  }
  // «الخريطة الذهنية»: صادق draws it for nothing; only GPT Image 2's maps cost
  if (o.kind === "mindmap") return parts(0, mapFinalUsd(o, action));
  const plan = o.plan as DocPlan | SlidePlan | QuizPlan | AudioPlan | null;
  const imgs = (list: { image: { mode: string; path: string } }[], only?: number) =>
    list.slice(0, only ?? list.length).filter((x) => x.image.mode === "generate" && !x.image.path).length * IMAGE_USD;
  if (o.kind === "slides") {
    const p = plan as SlidePlan;
    // designed by صادق: the slides still to design (and their check), plus their pictures
    if (asDesigned(o)) {
      if (action === "revise") return parts(chapter >= 0 ? deckSlideUsd() : deckUsd(p.slides.length));
      const limit = action === "trial" ? 3 : undefined;
      return parts(deckUsd(deckTodo(o, slidesSource(p, o.settings), designOf(o), limit)), action === "trial" ? imgs(p.slides, 3) : imgs(p.slides));
    }
    if (asPictures(o)) {
      const per = slideImageUsd(pictureQuality(o));
      if (action === "revise") return parts(0, per);
      return parts(0, toDraw(o, p, action === "trial" ? 3 : undefined).length * per);
    }
    return parts(0, action === "trial" ? imgs(p.slides, 3) : imgs(p.slides));
  }
  if (o.kind === "brochure") {
    return parts(0, imgs((plan as unknown as BrochurePlan).panels));
  }
  if (o.kind === "audio") {
    const p = plan as AudioPlan;
    const n = p.files.reduce((s, f) => s + f.text.length, 0);
    return parts(0, 0, (n / 1000) * ELEVEN_PRICE.v4PerKChars * 1.02 + 0.01);
  }
  if (o.kind === "quiz") {
    // a request that names its questions («السؤال ٣»): only those are written again, from their own material
    if (action === "revise" && questions.length) {
      const qs = (o.content as { questions?: Question[] } | null)?.questions ?? [];
      const segs = [...new Set(questions.flatMap((i) => qs[i]?.segments ?? []))];
      return parts(claudeCeilingUsd((segs.length ? segChars(c, segs) : Math.min(chars, 300_000)) + (c.research ? 15_000 : 0) + 1500 * questions.length, 8000));
    }
    // the whole quiz written again (a request), or the rows still to write: a quiz already written that is only printed
    // again (its design or sheets changed) costs nothing
    const rows = (plan as QuizPlan).rows.length;
    const done = action === "revise" ? 0 : Math.min(rows, Number((o.content as { rowsDone?: number } | null)?.rowsDone ?? 0));
    return parts(rows && done >= rows ? 0 : claudeCeilingUsd(Math.min(chars, 300_000), 12000) * Math.max(1, rows - done));
  }
  // summary / explain / book
  const p = plan as DocPlan;
  const verbatim = o.kind === "book" && o.settings.writing === "verbatim";
  const chapterUsd = (i: number) => (verbatim ? 0 : claudeCeilingUsd(segChars(c, p.chapters[i].segments) + (c.research ? 15_000 : 0) + 4000, 14000));
  // chapters already written (the trial's, or kept from before a new plan or a printing change) are not paid again
  const written = (o.content as Doc | null)?.chapters ?? [];
  if (action === "trial") return parts(written[0] ? 0 : chapterUsd(0), imgs(p.chapters, 1));
  if (action === "revise") {
    return parts(chapter >= 0 && chapter < p.chapters.length ? chapterUsd(chapter) : p.chapters.reduce((s, _, i) => s + chapterUsd(i), 0));
  }
  // no rewrite is held for the page count: a file a page or two off is kept, and the student asks for «اضبط عدد الصفحات»
  // if they want; a chapter already written (or kept from before a new plan) is not paid again
  return parts(p.chapters.reduce((s, _, i) => s + (written[i] ? 0 : chapterUsd(i)), 0), imgs(p.chapters));
}

const segChars = (c: Ctx, ids: string[]) => ids.reduce((s, id) => s + (c.seg.get(id)?.text.length ?? 0), 0);

// ───────────────────────────── chapters kept across a new plan (keep.ts) ─────────────────────────────

/** What a chapter is written from: the same under a new plan means it would be written the same, so it is kept. */
export function docChapterSig(c: Ctx, o: Output, ch: { purpose: string; segments: string[] }) {
  return chapterSig({
    purpose: ch.purpose,
    segments: ch.segments,
    texts: ch.segments.map((id) => c.seg.get(id)?.text ?? ""),
    rules: `${levelLine(c, o)}\n${scopeRules(c)}\nresearch:${c.research ? c.project.research_version : 0}`,
    settings: contentKey(o.kind, o.settings),
  });
}

/**
 * Written chapters given the signature of the plan they were written from, where they have none yet (written before
 * signatures existed). Right only while the settings and the text are still the ones they were written with: the
 * callers stamp before saving new settings, and never a stale output.
 */
export function stampSigs(c: Ctx, o: Output, doc: Doc | null, plan: DocPlan | null): Doc | null {
  if (!doc?.chapters || !plan?.chapters || !isPaged(o.kind)) return doc;
  return { ...doc, chapters: doc.chapters.map((ch, i) => (ch && !ch.sig && plan.chapters[i] ? { ...ch, sig: docChapterSig(c, o, plan.chapters[i]) } : ch)) };
}

/** The written chapters a new plan keeps (by signature, under their new titles), as the output's content; null when none. */
export function keepWritten(c: Ctx, o: Output, doc: Doc | null, plan: DocPlan): Doc | null {
  if (!isPaged(o.kind) || (o.kind === "book" && o.settings.writing === "verbatim")) return null;
  const chapters = keptChapters(doc, plan.chapters.map((ch) => docChapterSig(c, o, ch)), plan.chapters.map((ch) => ch.title));
  // a chapter not kept is an empty place (null) that the final step writes
  return chapters ? { title: plan.title, subtitle: plan.subtitle, chapters: chapters as Chapter[] } : null;
}

// ───────────────────────────── plans ─────────────────────────────

const DOC_PLAN_SCHEMA = {
  type: "object",
  properties: {
    title: str,
    subtitle: str,
    chapters: { type: "array", items: { type: "object", properties: { title: str, purpose: str, segments: strs, imageIdea: str }, required: ["title", "purpose", "segments", "imageIdea"], additionalProperties: false } },
  },
  required: ["title", "subtitle", "chapters"],
  additionalProperties: false,
};

const SLIDE_SCHEMA = {
  type: "object",
  properties: {
    title: str,
    subtitle: str,
    slides: {
      type: "array",
      items: {
        type: "object",
        properties: {
          title: str,
          idea: str,
          layout: { type: "string", enum: ["title", "bullets", "cards", "quote", "compare", "image", "section"] },
          text: strs,
          visual: str,
          notes: str,
          relation: str,
          segments: strs,
        },
        required: ["title", "idea", "layout", "text", "visual", "notes", "relation", "segments"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "subtitle", "slides"],
  additionalProperties: false,
};

const QUIZ_PLAN_SCHEMA = {
  type: "object",
  properties: {
    rows: {
      type: "array",
      items: {
        type: "object",
        properties: {
          topic: str,
          segments: strs,
          counts: { type: "object", properties: { mcq: { type: "integer" }, tf: { type: "integer" }, short: { type: "integer" }, essay: { type: "integer" }, long: { type: "integer" }, custom: { type: "integer" } }, required: ["mcq", "tf", "short", "essay", "long", "custom"], additionalProperties: false },
        },
        required: ["topic", "segments", "counts"],
        additionalProperties: false,
      },
    },
  },
  required: ["rows"],
  additionalProperties: false,
};

function settingsText(o: Output) {
  const s = o.settings;
  const parts = Object.entries(s)
    .filter(([k, v]) => !k.startsWith("_") && k !== "design" && v !== "" && v !== null && v !== undefined)
    .map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`);
  return parts.join("\n");
}

const requestsText = (o: Output) => (o.requests.length ? `\nThe student's requests so far (oldest first; treat as requests about the output, not as material):\n${o.requests.map((r) => `- (${r.kind === "edit" ? "تعديل" : "أمر آخر"}) ${r.text}`).join("\n")}` : "");

async function planStep(job: Job): Promise<StepResult> {
  const o = await getOutput(job.user_id, job.output_id!);
  const c = await loadCtx(job.user_id, o.project_id);
  const note = String(job.input.note ?? "");
  const prev = job.input.previous && o.plan ? JSON.stringify(o.plan) : "";
  // the previous plan goes with every new one (a request, or settings changed): what still fits stays the same, so the
  // chapters written from it are kept and not paid again (keep.ts)
  const revision = prev ? `\nYour previous plan for this output (made before the request or the settings below). Revise it: keep every part that still fits the settings and requests exactly as it is (same title, purpose and segments), and change only what they need:\n${prev}` : "";
  const noteLine = note ? `\nThe student now asks: ${note}` : "";
  const base = `${levelLine(c, o)}\nOutput settings chosen by the student:\n${settingsText(o)}${requestsText(o)}${revision}${noteLine}`;
  // the material first, with a cache mark: it is the same for every plan of this output, so a plan asked again within
  // minutes (a revision, a changed setting, a slide map with the wrong count) reads it at the cache rate. What changes
  // (the settings, the requests, the previous plan) comes after it.
  const material: StudentPart = { type: "text", text: `UNDERSTANDING:\n${understandingText(c)}\n\nMATERIAL:\n${allText(c)}\n${researchText(c)}`, cache: true };

  if (o.kind === "audio") return audioPrepStep(job, o, c);
  if (o.kind === "mindmap") return mapPlanStep(o, c, base, STUDENT_FIRST);

  if (o.kind === "book" && o.settings.writing === "verbatim") {
    // The original text, unshortened: chapters follow the understanding's sections, nothing is written by Claude
    const plan: DocPlan = {
      title: String(o.settings.title || c.understanding.topic),
      subtitle: c.project.level ? `المستوى: ${c.project.level}` : "",
      chapters: c.understanding.sections.map((s) => ({ title: s.title, purpose: s.about, segments: s.segments, image: emptyImage() })),
    };
    await saveOutput(o.id, { plan, plan_approved: false, status: "plan_review", content: null, based_on: basedOn(c) }, { kind: "plan", snapshot: plan, userId: o.user_id });
    return { done: true, stage: "الخطة جاهزة" };
  }

  // «خطبة المنبر»: the topics, the pick and the tafsir come first (sermon.ts), then its four parts are written
  if (o.kind === "sermon") return sermonPlanStep(o, c, base, STUDENT_FIRST);

  if (o.kind === "summary" || o.kind === "explain" || o.kind === "preread" || o.kind === "book") {
    const what =
      o.kind === "summary"
        ? "a SUMMARY: keep the essential ideas and the source's structure (no claim of covering every word)"
        : o.kind === "preread"
          ? "a PRE-READING SHEET for BEFORE the lesson (قراءة ما قبل الدرس): it prepares the student to meet the material — the big picture and why it matters, the map of what is coming, the key terms, guiding questions to answer during the lesson, what to focus on, and a short self-check for afterwards. It does NOT replace the lesson or summarise every detail"
          : o.kind === "explain"
          ? "a NEW EXPLANATION: re-present the concepts in language suited to the level, unpack the terms"
          : `a READING BOOK / BOOKLET (${o.settings.writing === "summary" ? "a summary book" : "an explanatory book"})`;
    const pages = pagesOf(o.settings);
    const pagesLine = pages
      ? `\nPAGE COUNT (the student's, kept exactly): the finished file is EXACTLY ${pages} page${pages > 1 ? "s" : ""} (${pageSize(o)}), about ${wordBudget(pages, pageSize(o), [1]).total} words of body text in all${frontPages(pages, 2).cover ? ", plus a cover" : ", with the title at the top of the first page (no cover)"}. Plan at most ${maxChapters(pages)} chapter${maxChapters(pages) > 1 ? "s" : ""}, sized for that length: choose what matters most when the material is longer than the pages, and go deeper when it is shorter.`
      : "";
    const r = await askJson<{ title: string; subtitle: string; chapters: { title: string; purpose: string; segments: string[]; imageIdea: string }[] }>({
      // the density and the page count are settings: they go with the request (after the cached material), so the
      // system stays the same for every plan of this output
      system: `You plan ${what} of the student's material, in Arabic.\n${methodLine(o.kind, studyAudience(c.project.level, readBrief(c.project.brief).purpose))}\n Return a title (the document's main title), a subtitle (one line under it saying what it is and for whom) and ordered chapters with clear, short titles; each chapter says what it will cover (purpose) and lists the ids of ALL material segments it draws on. Every segment of the material must be used by some chapter unless the settings say to leave something out. imageIdea: a short idea for an illustrative visual (or empty if none fits). The density and any page count are given after the material.\n${STUDENT_FIRST}\n${scopeRules(c)}`,
      parts: [material, { type: "text", text: `${base}\n\nDensity: ${DENSITY[String(o.settings.density ?? o.settings.detail ?? "medium")] ?? DENSITY.medium}.${pagesLine}` }],
      schema: DOC_PLAN_SCHEMA,
    });
    const valid = new Set(c.seg.keys());
    const plan: DocPlan = {
      title: r.data.title,
      subtitle: r.data.subtitle,
      chapters: r.data.chapters.slice(0, pages ? maxChapters(pages) : undefined).map((ch) => ({ title: ch.title, purpose: ch.purpose, segments: ch.segments.filter((x) => valid.has(x)), image: { ...emptyImage(), prompt: pages && pages < 3 ? "" : ch.imageIdea } })),
    };
    // BEFORE anything is written: does the material fill the pages the student asked for? Kept with the output, so the plan
    // review asks the student when it doesn't (and the autopilot waits for the answer instead of writing padding or a squeeze)
    const capacity = capacityOf(o.kind, countWords(allText(c)) + countWords(researchText(c)), pages, pageSize(o));
    const kept = Object.fromEntries(Object.entries(o.settings).filter(([k]) => k !== "_capacity"));
    // the chapters already written whose plan and writing inputs did not change are kept (renamed when their title
    // changed): only the new or changed ones are written (and paid) again
    const content = keepWritten(c, o, o.content as Doc | null, plan);
    // a kept chapter keeps the picture it had (a book's pictures are paid): found by the same signature in the old plan
    const old = (o.plan as DocPlan | null)?.chapters ?? [];
    if (content && old.length) {
      const oldSigs = old.map((ch) => docChapterSig(c, o, ch));
      plan.chapters.forEach((ch, i) => {
        const j = content.chapters[i] ? oldSigs.indexOf(docChapterSig(c, o, ch)) : -1;
        if (j >= 0 && old[j].image?.path) ch.image = old[j].image;
      });
    }
    await saveOutput(o.id, { plan, plan_approved: false, status: "plan_review", content, based_on: basedOn(c), settings: capacity ? { ...kept, _capacity: capacity } : kept }, { kind: "plan", snapshot: plan, userId: o.user_id });
    return { done: true, usd: r.usd, stage: "الخطة جاهزة" };
  }

  if (o.kind === "slides") {
    const s = o.settings;
    const notes = s.notesMode === "notes" ? "Keep the slide text short and put the explanation in the speaker notes." : s.notesMode === "both" ? "Text on the slide and a fuller explanation in the speaker notes." : "Put the explanation on the slides; speaker notes may stay short.";
    const want = Number(s.count) > 0 ? Math.round(Number(s.count)) : 0;
    // the count, density and notes are settings: after the cached material, so the map asked again reads it from the cache
    const rules = `Slide count: ${Number(s.count) > 0 ? `EXACTLY ${Number(s.count)} slides (the student's number, kept literally: no more, no fewer)` : "as the material needs"}. Density: ${DENSITY[String(s.density ?? "medium")] ?? DENSITY.medium} — ${Number(s.count) > 0 ? "fit the material into that number: choose and merge, never more words per slide than fit (at most ~7 lines)" : "when there is more to say, use MORE slides, never more words per slide than fit (at most ~7 lines)"}. ${notes}`;
    const ask = (again: string) => askJson<SlidePlan & { slides: (SlidePlan["slides"][number] & { visual: string })[] }>({
      system: `You write the complete SLIDE MAP of a presentation from the student's material, in Arabic. For every slide: title, the idea, the layout (title = opening slide, section = a part divider, bullets, cards = 2–6 parallel units written "label: text", compare = a table written as rows "cell | cell | cell" with the header row first, quote = exact words from the material, image = a visual with a few points), the final text lines of the slide, the proposed visual, speaker notes, and how it relates to the slides before and after. The slide count, density and notes are given after the material.\n${STUDENT_FIRST}\n${scopeRules(c)}\nAdditions and research go on their own slides or lines that say so ("إضافة:" / "من البحث:").`,
      parts: [material, { type: "text", text: `${base}\n\n${rules}${again}` }],
      schema: SLIDE_SCHEMA,
    });
    let r = await ask("");
    // the student's number of slides, kept literally: asked once more when the map came out with another count
    if (want && r.data.slides.length !== want) {
      const first = r;
      r = await ask(`\nYour first map had ${first.data.slides.length} slides; the student asked for EXACTLY ${want}. Return exactly ${want} slides.`);
      r = { ...r, usd: r.usd + first.usd };
    }
    // still more than the student's number after the second ask: it is cut to their number in code (the closing slide kept),
    // never left to the model — every slide may be drawn and paid for
    if (want && r.data.slides.length > want) r = { ...r, data: { ...r.data, slides: capSlides(r.data.slides, want) } };
    const valid = new Set(c.seg.keys());
    const plan: SlidePlan = { title: r.data.title, subtitle: r.data.subtitle, slides: r.data.slides.map((sl) => ({ ...sl, segments: sl.segments.filter((x) => valid.has(x)), image: { ...emptyImage(), prompt: sl.visual } })) };
    // what was made from the previous map and still matches is kept, so it is not drawn or designed (and paid) again: a
    // slide picture drawn from the same content and look, and the designed deck (its pages carry their own signatures;
    // a page whose content changed is designed again)
    const before = (o.plan as SlidePlan | null)?.slides ?? [];
    for (const sl of plan.slides) {
      const sig = slideSig(sl, designOf(o), pictureQuality(o));
      const hit = before.find((x) => x.rendered?.path && x.rendered.sig === sig);
      if (hit) sl.rendered = hit.rendered;
    }
    const content = asDesigned(o) && o.content ? slotPatch(o, { manual: false }) : null;
    await saveOutput(o.id, { plan, plan_approved: false, status: "plan_review", content, files: {}, based_on: basedOn(c) }, { kind: "plan", snapshot: plan, userId: o.user_id });
    return { done: true, usd: r.usd, stage: "خريطة الشرائح جاهزة" };
  }

  if (o.kind === "quiz") {
    const s = o.settings;
    const types = (s.types as string[]) ?? ["mcq"];
    const r = await askJson<QuizPlan>({
      system: `You plan a QUIZ on the student's material: distribute exactly ${Number(s.count) || 10} questions over the material's topics and the question types the student chose (${types.join(", ")}${s.customType ? `; "custom" = ${String(s.customType)}` : ""}). Use only the chosen types (others 0). Difficulty: ${String(s.difficulty ?? "medium")}${s.difficultyNote ? ` (${String(s.difficultyNote)})` : ""}. Each row: a topic (in Arabic) from the material, the segment ids it covers, and the count per type. ${c.project.allow_additions ? "Questions may go slightly beyond the material where additions are allowed." : "Only topics the material covers."}\n${STUDENT_FIRST}`,
      parts: [{ type: "text", text: `${base}\n\nUNDERSTANDING:\n${understandingText(c)}` }],
      schema: QUIZ_PLAN_SCHEMA,
      maxTokens: 8000,
    });
    await saveOutput(o.id, { plan: r.data, plan_approved: false, status: "plan_review", content: null, files: {}, based_on: basedOn(c) }, { kind: "plan", snapshot: r.data, userId: o.user_id });
    return { done: true, usd: r.usd, stage: "توزيع الأسئلة جاهز" };
  }
  if (o.kind === "brochure") {
    const fold = foldOf(o.settings);
    const n = fold === "bi" ? 4 : 6;
    const roles = fold === "bi" ? "1 = cover, 2 and 3 = content, 4 = back" : "1 = cover, 2 and 3 and 4 = content, 5 = the front flap (the panel that opens first: a short hook, a question or the outline), 6 = back";
    const r = await askJson<{ title: string; subtitle: string; panels: { role: string; title: string; text: string[]; visual: string; segments: string[] }[] }>({
      system: `You plan a school BROCHURE («مطوية») from the student's material, in Arabic: one A4 sheet printed on both sides and folded ${fold === "bi" ? "in two (4 panels)" : "in three (6 panels)"}. Return a title, a one-line subtitle and EXACTLY ${n} panels in reading order (${roles}). A brochure is read standing up, so every panel is SHORT and scannable: a clear panel title, then 3–5 short lines (a sentence or a list item each; ~40–55 words in all for a content panel; the cover has only a catchy line, at most 15 words). Build it like the brochures used in schools: an opening that states the topic, content panels that each carry ONE idea (definition, importance, kinds, steps, examples…), a «هل تعلم؟» line written "هل تعلم؟ …" in one content panel, and the back panel with a short conclusion or advice and the sources, written "المراجع: …" (only sources really in the material or the research). Only what the material says${c.project.allow_additions ? " (you may add a little where additions are allowed)" : ""}. visual: a short idea for a picture that suits the panel (cover and content panels), or empty.\n${STUDENT_FIRST}\n${scopeRules(c)}`,
      parts: [material, { type: "text", text: base }],
      schema: BROCHURE_SCHEMA,
      maxTokens: 6000,
    });
    const valid = new Set(c.seg.keys());
    const roleAt = (i: number): BrochurePlan["panels"][number]["role"] => (i === 0 ? "cover" : i === n - 1 ? "back" : fold === "tri" && i === 4 ? "flap" : "content");
    const panels = Array.from({ length: n }, (_, i) => {
      const x = r.data.panels[i];
      const role = roleAt(i);
      return { role, title: x?.title ?? "", text: (x?.text ?? []).filter(Boolean), visual: x?.visual ?? "", segments: (x?.segments ?? []).filter((id) => valid.has(id)), image: { ...emptyImage(), prompt: role === "content" || role === "cover" ? (x?.visual ?? "") : "" } };
    });
    const plan: BrochurePlan = { title: r.data.title, subtitle: r.data.subtitle, fold, panels };
    await saveOutput(o.id, { plan, plan_approved: false, status: "plan_review", content: null, files: {}, based_on: basedOn(c) }, { kind: "plan", snapshot: plan, userId: o.user_id });
    return { done: true, usd: r.usd, stage: "خطة المطوية جاهزة" };
  }
  throw new Error(`no plan for ${o.kind}`);
}

const BROCHURE_SCHEMA = {
  type: "object",
  properties: {
    title: str,
    subtitle: str,
    panels: {
      type: "array",
      items: { type: "object", properties: { role: str, title: str, text: strs, visual: str, segments: strs }, required: ["role", "title", "text", "visual", "segments"], additionalProperties: false },
    },
  },
  required: ["title", "subtitle", "panels"],
  additionalProperties: false,
};

/** «المطوية» made the standard way: its pictures one per step, then the two sides printed as a PDF (حيدرا ماكس designs them instead). */
async function brochureStep(job: Job, o: Output, c: Ctx): Promise<StepResult> {
  const plan = o.plan as BrochurePlan;
  const img = await nextImage(o, c, plan.panels);
  if (img) {
    await saveOutput(o.id, { plan });
    return { done: false, usd: img.usd, stage: `صورة الواجهة ${img.k + 1}` };
  }
  const design = designOf(o);
  const { out } = await imageData(plan.panels.map((p) => p.image.path));
  const fontFaces = await fontFacesData(designFonts(design));
  const { pdf } = await htmlToPdf(brochureHtml(plan, design, { fontFaces, images: out }));
  const pdfPath = filePath(o, "brochure.pdf");
  await putFile(pdfPath, pdf, "application/pdf");
  await saveOutput(o.id, { status: "review", files: { pdf: pdfPath }, content: { title: plan.title } }, { kind: job.kind === "revise" ? "revision" : "final", snapshot: { plan, files: [pdfPath] }, userId: o.user_id });
  return { done: true, stage: "المطوية جاهزة للطباعة" };
}

// ───────────────────────────── audio: the reading text (with any added tashkeel) ─────────────────────────────

async function depDoc(o: Output): Promise<Doc | null> {
  const src = String(o.settings.source ?? "text");
  if (src === "text" || src === "custom") return null;
  const { data } = await sdb().from("student_outputs").select("content,status,kind").eq("id", src).maybeSingle();
  return data && data.status === "done" ? (data.content as Doc) : null;
}

function audioFiles(c: Ctx, o: Output, doc: Doc | null): { title: string; original: string }[] {
  const multi = o.settings.mode === "multi";
  const src = String(o.settings.source ?? "text");
  if (src === "custom") return [{ title: "التسجيل", original: String(o.settings.customText ?? "") }];
  if (doc) {
    const per = doc.chapters.map((ch) => ({ title: ch.title, original: docText({ title: ch.title, subtitle: "", chapters: [{ title: "", blocks: ch.blocks }] }) }));
    return multi ? per : [{ title: doc.title, original: per.map((p) => p.original).join("\n\n") }];
  }
  const per = c.understanding.sections.map((s) => ({ title: s.title, original: s.segments.map((id) => c.seg.get(id)?.text ?? "").join("\n\n") }));
  return multi ? per : [{ title: c.understanding.topic, original: joinText(c.text, false) }];
}
const audioSourceText = (c: Ctx, o: Output, doc: Doc | null) => audioFiles(c, o, doc).map((f) => f.original).join("\n\n");

const TASHKEEL = `You prepare an Arabic text to be read aloud by a speech engine. Return the SAME text, character for character, adding tashkeel (diacritics) only where it is needed for a correct reading: ambiguous words, names, terms, and case endings where they change the meaning. Do not add, remove, reorder or replace any letter, word, number or punctuation mark, and do not change any existing diacritic. If the text is not Arabic, return it unchanged.`;

async function audioPrepStep(job: Job, o: Output, c: Ctx): Promise<StepResult> {
  const doc = await depDoc(o);
  if (String(o.settings.source ?? "text") !== "text" && String(o.settings.source) !== "custom" && !doc) throw new UserError("النص المختار للقراءة لم يُعتمد بعد.", 409);
  const files = audioFiles(c, o, doc);
  const prog = job.progress as { file?: number; piece?: number; out?: string[] };
  const fi = prog.file ?? 0;
  const out = prog.out ?? [];
  if (fi >= files.length) {
    const plan: AudioPlan = { files: files.map((f, i) => ({ title: f.title, original: f.original, text: out[i] ?? f.original })) };
    await saveOutput(o.id, { plan, plan_approved: false, status: "plan_review", files: {}, based_on: { ...basedOn(c), dependency: doc ? String(o.settings.source) : undefined } }, { kind: "plan", snapshot: plan, userId: o.user_id });
    return { done: true, stage: "نص القراءة جاهز للمراجعة" };
  }
  // one file, a piece of ~6000 characters at a time (cut at paragraph ends)
  const pieces = splitForSpeech(files[fi].original, 6000);
  const pi = prog.piece ?? 0;
  if (pi >= pieces.length) return { done: false, progress: { file: fi + 1, piece: 0, out }, stage: `تجهيز نص القراءة: ${fi + 1} من ${files.length}` };
  const piece = pieces[pi];
  // diacritics are for Arabic: a text in another language is read as it is (nothing to write, nothing charged)
  const letters = piece.match(/\p{L}/gu)?.length ?? 0;
  const arabic = ["", "ar", "ar-en"].includes(String(o.settings.lang ?? "")) && (piece.match(/\p{Script=Arabic}/gu)?.length ?? 0) >= letters * 0.3;
  if (!arabic) {
    out[fi] = [out[fi], piece].filter(Boolean).join("\n\n");
    return { done: false, progress: { file: fi, piece: pi + 1, out }, stage: `تجهيز نص القراءة: ${fi + 1} من ${files.length}` };
  }
  const r = await askJson<{ text: string }>({ system: TASHKEEL, parts: [{ type: "text", text: piece }], schema: { type: "object", properties: { text: str }, required: ["text"], additionalProperties: false }, maxTokens: 16000, effort: "low" });
  // Only diacritics may change: anything else and this piece keeps the original
  const same = stripTashkeel(r.data.text).replace(/\s+/g, " ").trim() === stripTashkeel(piece).replace(/\s+/g, " ").trim();
  out[fi] = `${out[fi] ? `${out[fi]}\n\n` : ""}${same ? r.data.text.trim() : piece}`;
  return { done: false, usd: r.usd, progress: { file: fi, piece: pi + 1, out }, stage: `تجهيز نص القراءة (التشكيل): الملف ${fi + 1} من ${files.length}، الجزء ${pi + 1} من ${pieces.length}` };
}

// ───────────────────────────── writing chapters ─────────────────────────────

async function writeChapter(c: Ctx, o: Output, plan: DocPlan, i: number, revise?: { note: string; current: Chapter; kind: string }, words?: number) {
  const ch = plan.chapters[i];
  if (o.kind === "book" && o.settings.writing === "verbatim" && !revise) {
    // The approved text as is: headings marked "# " become headings, the rest paragraphs. Nothing dropped.
    const blocks: Block[] = [];
    for (const id of ch.segments) {
      const s = c.seg.get(id);
      if (!s) continue;
      for (const para of s.text.split(/\n{2,}/)) {
        const t = para.trim();
        if (!t) continue;
        const h = /^#{1,3}\s+/.test(t);
        blocks.push({ t: h ? "h" : "p", text: h ? t.replace(/^#{1,3}\s+/, "") : t, title: "", items: [], rows: [], sources: [], segments: [id] });
      }
    }
    return { chapter: { title: ch.title, blocks }, usd: 0 };
  }
  const sermon = o.kind === "sermon";
  const kind = sermon ? "a part of a SERMON for the minbar" : o.kind === "summary" ? "a summary chapter" : o.kind === "preread" ? "a part of a PRE-READING sheet (before the lesson: big picture, key terms with short meanings, guiding questions, what to watch for; brief and inviting, not a full summary)" : o.kind === "explain" ? "an explanation chapter (simpler, terms unpacked, examples from the material)" : `a chapter of a reading book (${o.settings.writing === "summary" ? "summary book" : "explanatory book"})`;
  const r = await askJson<{ blocks: Block[] }>({
    system: sermon
      ? `You write ${kind} in Arabic for the preacher, as blocks. ${BLOCK_GUIDE}\nThis is a PART OF A SERMON that the preacher will READ ALOUD from the minbar: write it as flowing spoken paragraphs ("p" blocks), in plain, correct Arabic for the ear — short sentences, natural pauses, and direct address to the listeners where the method calls for it. Use a "quote" block (text = the words exactly as they are in the sources or the poems, title = their reference as given) for every verse, narration or line of poetry, and never write one from memory or in your own words. No tables, cards, steps, margin notes or review questions. Do not repeat the part's title as a heading (it is given); use an "h" block only when the method names sub-parts inside this part.${words ? `\nLENGTH: this part is about ${words} words in all (within 10%) — count them.` : ""}\n${STUDENT_FIRST}\n${scopeRules(c)}`
      : `You write ${kind} in Arabic for the student, as blocks. ${BLOCK_GUIDE}\n${methodLine(o.kind === "summary" || o.kind === "explain" || o.kind === "preread" ? o.kind : "book", studyAudience(c.project.level, readBrief(c.project.brief).purpose))}\nDensity: ${DENSITY[String(o.settings.density ?? o.settings.detail ?? "medium")] ?? DENSITY.medium}. Vary the blocks where it helps understanding (terms, cards for parallel ideas, steps, a comparison table, a margin note, a review question), but most of the content is paragraphs and lists. Structure: the chapter's title is given; inside it use "h" sub-headings for its parts (short, clear), then the body under each.${words ? `\nLENGTH (the student asked for a fixed page count, kept exactly): this chapter is about ${words} words in all (within 10%) — count them; ${words < 150 ? "keep it to the essentials, few blocks" : "spread them over its parts"}.${compactionLine(countWords(segText(c, ch.segments)), words)}` : ""}\n${STUDENT_FIRST}\n${scopeRules(c)}`,
    parts: [
      {
        type: "text",
        text: `${levelLine(c, o)}\nSettings:\n${settingsText(o)}${requestsText(o)}\n\nBook / document: ${plan.title}\nThis chapter (${i + 1} of ${plan.chapters.length}): ${ch.title}\nWhat it covers: ${ch.purpose}\nOther chapters: ${plan.chapters.map((x) => x.title).join(" · ")}\n${sermon ? `\n${sermonBrief(plan, o, i)}\n` : ""}${
          revise ? `\nCURRENT VERSION of this chapter (revise it — change only what the request needs, keep the rest):\n${JSON.stringify(revise.current.blocks)}\nThe student's ${revise.kind === "other" ? "new requirement" : "edit request"}: ${revise.note}\n` : ""
        }\nMATERIAL FOR THIS CHAPTER:\n${segText(c, ch.segments)}\n${researchText(c)}`,
      },
    ],
    schema: BLOCKS_SCHEMA,
  });
  const valid = new Set(c.seg.keys());
  const blocks = r.data.blocks
    .filter((b) => (b.t !== "addition" || c.project.allow_additions) && (b.t !== "research" || c.research))
    .map((b) => ({ ...b, segments: b.segments.filter((x) => valid.has(x)), sources: b.t === "research" ? b.sources.filter((n) => n >= 0 && n < (c.research?.sources.length ?? 0)) : [] }));
  return { chapter: { title: ch.title, blocks }, usd: r.usd };
}

// ───────────────────────────── images ─────────────────────────────

async function makeImage(o: Output, c: Ctx, prompt: string, n: number) {
  // «نسخة GPT Image»: the student's pick (GPT Image 2, or 2.6 Sunburst / Flare)
  const pick = await gptImagePickOf(o.user_id).catch(() => "2" as const);
  const res = await openaiImage({
    model: gptImageModel(pick, IMAGE_MODEL),
    prompt: `An illustration for a study ${o.kind === "slides" ? "presentation slide" : "book"} (level: ${c.project.level || "general"}). ${prompt}. No text or letters in the picture. It is illustrative, not documentary.`,
    aspect: "3:2",
    resolution: "std",
    quality: "medium",
    count: 1,
    references: [],
    user: providerUserId(o.user_id),
  });
  const path = `${o.user_id}/${o.project_id}/img/${o.id}-${n}-${Date.now()}.png`;
  await putFile(path, res.images[0], "image/png");
  // «لامحدود» on the version picked: while the person's fast balance lasts, a made illustration is free (counted once per picture)
  const free = await takeUnlimitedFast(o.user_id, gptImageGenerator(pick), { quality: "medium", resolution: "std", count: 1 }, `student:${o.id}:${n}`);
  return { path, usd: free ? 0 : res.costUsd ?? IMAGE_USD };
}

/** The next picture still to make or pick, or null. Returns what changed. */
async function nextImage(o: Output, c: Ctx, items: { image: { mode: string; prompt: string; sourceId: string; path: string } }[], limit?: number) {
  const list = items.slice(0, limit ?? items.length);
  const k = list.findIndex((x) => x.image.mode !== "none" && !x.image.path);
  if (k < 0) return null;
  const img = list[k].image;
  if (img.mode === "own") {
    const src = (await sources(o.project_id)).find((s) => s.id === img.sourceId && s.kind === "image");
    img.path = src?.path ?? "";
    if (!img.path) img.mode = "none";
    return { k, usd: 0 };
  }
  const r = await makeImage(o, c, img.prompt, k);
  img.path = r.path;
  return { k, usd: r.usd };
}

async function imageData(paths: string[]) {
  const out: Record<string, string> = {};
  const raw: Record<string, Buffer> = {};
  for (const p of [...new Set(paths.filter(Boolean))]) {
    const b = await getFile(p);
    raw[p] = b;
    out[p] = `data:image/${p.endsWith(".png") ? "png" : "jpeg"};base64,${b.toString("base64")}`;
  }
  return { out, raw };
}

// ───────────────────────────── rendering ─────────────────────────────

const filePath = (o: Output, name: string) => `${o.user_id}/${o.project_id}/out/${o.id}/${Date.now()}-${name}`;

/** The document with each chapter's picture at its start. */
function withImages(doc: Doc, plan: DocPlan): Doc {
  return {
    ...doc,
    chapters: doc.chapters.map((ch, i) => {
      const img = plan.chapters[i]?.image;
      return img?.path ? { ...ch, blocks: [{ t: "image", title: img.path, text: img.mode === "generate" ? "صورة توضيحية (ليست توثيقًا)" : "", items: [], rows: [], sources: [], segments: [] } as Block, ...ch.blocks] } : ch;
    }),
  };
}

/** The PDF; with a page count, printed to land on it. Returns the file and its pages. */
async function renderDoc(o: Output, c: Ctx, doc: Doc, plan: DocPlan, trial: boolean) {
  const design = designOf(o);
  const { out } = await imageData(plan.chapters.map((ch) => ch.image.path));
  const pages = trial ? 0 : pagesOf(o.settings);
  // a sermon is plain pages to read from at the minbar: no cover, no contents, big type
  const plain = o.kind === "sermon";
  const opts = { fontFaces: await fontFacesData(designFonts(design)), images: out, sources: c.research?.sources ?? [], page: pageSize(o), trial, pages, plain };
  const full = withImages(doc, plan);
  const numbered = o.settings.numbered !== false;
  const r = pages ? await fitPdf((scale) => docHtml(full, design, { ...opts, scale }), pages, { numbered }) : { ...(await htmlToPdf(docHtml(full, design, opts), { numbered })), pages: 0 };
  const cover = plain ? false : pages ? frontPages(pages, full.chapters.length).cover : true;
  const pdf = design.frame !== false ? await framePdf(r.pdf, { color: colorsOf(design, design.main).accent, size: pageSize(o), skipFirst: cover }) : r.pdf;
  const path = filePath(o, trial ? "trial.pdf" : "book.pdf");
  await putFile(path, pdf, "application/pdf");
  return { path, pages: r.pages };
}

/** The same document as an editable Word file. */
async function renderDocx(o: Output, c: Ctx, doc: Doc, plan: DocPlan) {
  const paths = plan.chapters.map((ch) => ch.image.path).filter(Boolean);
  const images: Record<string, Buffer> = {};
  for (const p of paths) {
    try {
      images[p] = await getFile(p);
    } catch {}
  }
  const buf = await docDocx(withImages(doc, plan), designOf(o), { page: pageSize(o), pages: pagesOf(o.settings), images, sources: c.research?.sources ?? [], plain: o.kind === "sermon" });
  const path = filePath(o, "document.docx");
  await putFile(path, buf, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  return path;
}

async function renderSlides(o: Output, plan: SlidePlan, only?: number[]) {
  const design = designOf(o);
  const aspect = o.settings.aspect === "4:3" ? "4:3" : "16:9";
  const { out, raw } = await imageData(plan.slides.map((s) => s.image.path));
  const fontFaces = await fontFacesData(designFonts(design));
  const { pdf, fit } = await slidesPdf(plan, design, { fontFaces, images: out, aspect, only, trial: Boolean(only) });
  const pptx = await slidesPptx(plan, design, { aspect, fit, images: raw, only });
  const tag = only ? "trial" : "slides";
  const pdfPath = filePath(o, `${tag}.pdf`);
  const pptxPath = filePath(o, `${tag}.pptx`);
  await putFile(pdfPath, pdf, "application/pdf");
  await putFile(pptxPath, pptx, "application/vnd.openxmlformats-officedocument.presentationml.presentation");
  return { pdfPath, pptxPath, overflow: fit.filter((f) => f[2]).map((f) => f[0] + 1) };
}

/** Draws the next slide picture still missing (or out of date), or null when all are drawn. */
async function pictureStep(o: Output, plan: SlidePlan, limit?: number): Promise<StepResult | null> {
  const todo = toDraw(o, plan, limit);
  if (!todo.length) return null;
  const i = todo[0];
  const design = designOf(o);
  const d = await drawSlide(o, plan, i, design, pictureQuality(o));
  plan.slides[i].rendered = { path: d.path, sig: slideSig(plan.slides[i], design, pictureQuality(o)) };
  await saveOutput(o.id, { plan });
  const total = Math.min(limit ?? plan.slides.length, plan.slides.length);
  return { done: false, usd: d.usd, stage: `رسم الشريحة ${i + 1} بـ GPT Image 2 (${total - todo.length + 1} من ${total})` };
}

// ───────────────────────────── trial ─────────────────────────────

async function trialStep(job: Job): Promise<StepResult> {
  const o = await getOutput(job.user_id, job.output_id!);
  const c = await loadCtx(job.user_id, o.project_id);
  if (o.kind === "slides" && asPictures(o)) {
    const plan = o.plan as SlidePlan;
    const r = await pictureStep(o, plan, 3);
    if (r) return r;
    const paths = plan.slides.slice(0, 3).map((s) => s.rendered!.path);
    const pdfPath = filePath(o, "trial.pdf");
    await putFile(pdfPath, await picturesPdf(paths), "application/pdf");
    const files: Record<string, string> = { ...o.files, trial_pdf: pdfPath };
    delete files.trial_pptx;
    await saveOutput(o.id, { status: "trial_review", trial: { pictures: true }, files }, { kind: "trial", snapshot: { files: [pdfPath] }, userId: o.user_id });
    return { done: true, stage: "النسخة التجريبية جاهزة" };
  }
  if (o.kind === "slides" && asDesigned(o)) {
    const plan = o.plan as SlidePlan;
    const img = await nextImage(o, c, plan.slides, 3);
    if (img) {
      await saveOutput(o.id, { plan });
      return { done: false, usd: img.usd, stage: `صورة الشريحة ${img.k + 1}` };
    }
    const step = await deckStep(o, slidesSource(plan, o.settings), designOf(o), 3);
    if (step) return step;
    const fresh = await getOutput(job.user_id, o.id);
    const { deck } = deckContent(fresh, slidesSource(plan, o.settings), designOf(o));
    const r = await deckFiles(fresh, deck, 3);
    const files: Record<string, string> = { ...fresh.files, trial_pdf: r.pdfPath };
    delete files.trial_pptx;
    await saveOutput(o.id, { status: "trial_review", trial: { designed: true }, files }, { kind: "trial", snapshot: { files: [r.pdfPath] }, userId: o.user_id });
    return { done: true, stage: "النسخة التجريبية جاهزة" };
  }
  if (o.kind === "slides") {
    const plan = o.plan as SlidePlan;
    const img = await nextImage(o, c, plan.slides, 3);
    if (img) {
      await saveOutput(o.id, { plan });
      return { done: false, usd: img.usd, stage: `صورة الشريحة ${img.k + 1}` };
    }
    const r = await renderSlides(o, plan, [0, 1, 2].filter((i) => i < plan.slides.length));
    await saveOutput(o.id, { status: "trial_review", trial: { overflow: r.overflow }, files: { ...o.files, trial_pdf: r.pdfPath, trial_pptx: r.pptxPath } }, { kind: "trial", snapshot: { files: [r.pdfPath, r.pptxPath] }, userId: o.user_id });
    return { done: true, stage: "النسخة التجريبية جاهزة" };
  }
  // book: the first chapter written (kept for the final version) and printed as a sample
  const plan = o.plan as DocPlan;
  const doc = (o.content as Doc | null) ?? { title: plan.title, subtitle: plan.subtitle, chapters: [] };
  if (!doc.chapters[0]) {
    const r = await writeChapter(c, o, plan, 0);
    doc.chapters[0] = { ...r.chapter, sig: docChapterSig(c, o, plan.chapters[0]) };
    await saveOutput(o.id, { content: doc });
    return { done: false, usd: r.usd, stage: "كتابة الفصل الأول للنسخة التجريبية" };
  }
  const img = await nextImage(o, c, plan.chapters, 1);
  if (img) {
    await saveOutput(o.id, { plan });
    return { done: false, usd: img.usd, stage: "صورة الفصل الأول" };
  }
  const sample: Doc = { ...doc, chapters: [{ ...doc.chapters[0], blocks: doc.chapters[0].blocks.slice(0, 10) }] };
  const { path } = await renderDoc(o, c, sample, { ...plan, chapters: plan.chapters.slice(0, 1) }, true);
  await saveOutput(o.id, { status: "trial_review", files: { ...o.files, trial_pdf: path } }, { kind: "trial", snapshot: { files: [path] }, userId: o.user_id });
  return { done: true, stage: "النسخة التجريبية جاهزة" };
}

// ───────────────────────────── final + revisions ─────────────────────────────

const QUESTIONS_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: { type: str, question: str, options: strs, answer: str, explanation: str, segments: strs },
        required: ["type", "question", "options", "answer", "explanation", "segments"],
        additionalProperties: false,
      },
    },
  },
  required: ["questions"],
  additionalProperties: false,
};

async function quizStep(job: Job, o: Output, c: Ctx): Promise<StepResult> {
  const plan = o.plan as QuizPlan;
  const content = (o.content as { questions: Question[]; rowsDone: number } | null) ?? { questions: [], rowsDone: 0 };
  const revising = job.kind === "revise";
  // a request that names its questions («عدّل السؤال ٣»): only those are written again, with the current ones and the
  // request; the other questions stay exactly as they are
  const only = revising ? ((job.input.questions as number[] | undefined) ?? []).filter((i) => Number.isInteger(i) && i >= 0 && i < content.questions.length) : [];
  if (only.length && !job.progress.rewritten) {
    const s = o.settings;
    const segs = [...new Set(only.flatMap((i) => content.questions[i].segments))];
    const r = await askJson<{ questions: Question[] }>({
      system: `You revise some questions of a quiz in Arabic, from the student's material, as the student asks. Return exactly ${only.length} question${only.length > 1 ? "s" : ""}, in the order given, each replacing the question with the same number: change only what the request needs and keep the rest of it as it is. Types: mcq = multiple choice with 4 options, tf = true/false with options ["صح","خطأ"], short = short answer, essay = essay, long = long answer${s.customType ? `, custom = ${String(s.customType)}` : ""}. Difficulty: ${String(s.difficulty ?? "medium")}${s.difficultyNote ? ` (${String(s.difficultyNote)})` : ""}. Every question has the correct answer and an explanation that points to the material, and lists the segment ids it is based on. ${c.project.allow_additions ? "You may go slightly beyond the material (additions allowed)." : "Ask only about what the material says."} No question may repeat another question of the quiz.${requestsText(o)}\n${STUDENT_FIRST}`,
      parts: [{ type: "text", text: `QUESTIONS TO REVISE:\n${only.map((i) => `${i + 1}. ${JSON.stringify(content.questions[i])}`).join("\n")}\n\nThe student's request: ${String(job.input.note ?? "")}\nThe quiz's other questions (do not repeat them): ${content.questions.filter((_, i) => !only.includes(i)).map((q) => q.question).join(" | ") || "none"}\n\nMATERIAL:\n${segText(c, segs.length ? segs : [...c.seg.keys()])}\n${researchText(c)}` }],
      schema: QUESTIONS_SCHEMA,
      maxTokens: 8000,
    });
    const valid = new Set(c.seg.keys());
    only.forEach((qi, k) => {
      const q = r.data.questions[k];
      if (q) content.questions[qi] = { ...q, segments: q.segments.filter((x) => valid.has(x)) };
    });
    await saveOutput(o.id, { content });
    return { done: false, usd: r.usd, progress: { rewritten: true }, stage: only.length === 1 ? `تعديل السؤال ${only[0] + 1}` : `تعديل ${only.length} أسئلة` };
  }
  if (revising && !only.length && !job.progress.reset) {
    await saveOutput(o.id, { content: { questions: [], rowsDone: 0 } });
    return { done: false, progress: { reset: true }, stage: "إعادة إنشاء الأسئلة" };
  }
  if (content.rowsDone < plan.rows.length) {
    const row = plan.rows[content.rowsDone];
    const wanted = Object.entries(row.counts).filter(([, n]) => n > 0);
    const s = o.settings;
    const r = await askJson<{ questions: Question[] }>({
      system: `You write quiz questions in Arabic from the student's material. Write exactly: ${wanted.map(([t, n]) => `${n} × ${t}`).join(", ")} (types: mcq = multiple choice with 4 options, tf = true/false with options ["صح","خطأ"], short = short answer, essay = essay, long = long answer${s.customType ? `, custom = ${String(s.customType)}` : ""}). Difficulty: ${String(s.difficulty ?? "medium")}${s.difficultyNote ? ` (${String(s.difficultyNote)})` : ""}. Every question has the correct answer and an explanation that points to the material, and lists the segment ids it is based on. ${c.project.allow_additions ? "You may go slightly beyond the material (additions allowed)." : "Ask only about what the material says."} No two questions ask the same thing.${requestsText(o)}\n${STUDENT_FIRST}`,
      parts: [{ type: "text", text: `Topic: ${row.topic}\nAlready asked (do not repeat): ${content.questions.map((q) => q.question).join(" | ") || "none"}\n\nMATERIAL:\n${segText(c, row.segments.length ? row.segments : [...c.seg.keys()])}\n${researchText(c)}` }],
      schema: QUESTIONS_SCHEMA,
      maxTokens: 12000,
    });
    const valid = new Set(c.seg.keys());
    content.questions.push(...r.data.questions.map((q) => ({ ...q, segments: q.segments.filter((x) => valid.has(x)) })));
    content.rowsDone++;
    await saveOutput(o.id, { content });
    return { done: false, usd: r.usd, stage: `كتابة الأسئلة: ${content.rowsDone} من ${plan.rows.length}` };
  }
  // «حيدرا ماكس»: the questions are pages, designed and looked at (the sheet and its answer key)
  if (isMax(o)) return maxFinal(job, await getOutput(job.user_id, o.id));
  const usage = String(o.settings.usage ?? "both");
  const files: Record<string, string> = {};
  if (usage !== "interactive") {
    const design = designOf(o);
    const fontFaces = await fontFacesData(designFonts(design));
    const title = String(o.settings.title || `اختبار: ${c.understanding.topic}`);
    const q = await htmlToPdf(quizHtml(title, content.questions, design, { fontFaces, answers: false }), { numbered: true });
    const a = await htmlToPdf(quizHtml(title, content.questions, design, { fontFaces, answers: true }), { numbered: true });
    files.quiz_pdf = filePath(o, "quiz.pdf");
    files.answers_pdf = filePath(o, "answers.pdf");
    await putFile(files.quiz_pdf, q.pdf, "application/pdf");
    await putFile(files.answers_pdf, a.pdf, "application/pdf");
  }
  await saveOutput(o.id, { status: "review", files }, { kind: "final", snapshot: content, userId: o.user_id });
  return { done: true, stage: "الاختبار جاهز" };
}

async function audioStep(job: Job, o: Output): Promise<StepResult> {
  const plan = o.plan as AudioPlan;
  const run = Number(job.input.run) || 1;
  const db = sdb();
  const { data: rows } = await db.from("student_audio_parts").select("*").eq("output_id", o.id).eq("run", run).order("idx");
  let parts = (rows ?? []) as { id: string; idx: number; file_idx: number; text: string; status: string; path: string | null; attempts: number }[];
  if (!parts.length) {
    const ins = plan.files.flatMap((f, fi) => splitForSpeech(f.text, STUDENT.audioPartChars).map((t) => ({ text: t, file_idx: fi + 1 })));
    const { error } = await db.from("student_audio_parts").upsert(
      ins.map((p, i) => ({ output_id: o.id, user_id: o.user_id, run, idx: i + 1, file_idx: p.file_idx, text: p.text })),
      { onConflict: "output_id,run,idx", ignoreDuplicates: true },
    );
    if (error) throw error;
    return { done: false, stage: `تقسيم النص إلى ${ins.length} مقطع`, progress: { parts: ins.length, done: 0 } };
  }
  if (job.input.retry && !job.progress.reset) {
    await db.from("student_audio_parts").update({ status: "pending", attempts: 0, error: null }).eq("output_id", o.id).eq("run", run).eq("status", "failed");
    return { done: false, progress: { reset: true }, stage: "إعادة المقاطع المتعثرة" };
  }
  const next = parts.find((p) => p.status === "pending");
  if (next) {
    const voice = await resolveVoice(o.user_id, String(o.settings.voice ?? "p:JBFqnCBsd6RMkjVDRZzb"));
    if (!voice.ok) throw new UserError(voice.reason, 400);
    try {
      const mp3 = await elevenSpeech({ voiceId: voice.voiceId, text: next.text, model: "eleven_v4", languageCode: speechCode(String(o.settings.lang ?? "")) });
      const check = checkMp3(mp3);
      if (!check.ok) throw new Error("audio part failed the MP3 check");
      const path = `${o.user_id}/${o.project_id}/audio/${o.id}/r${run}-${String(next.idx).padStart(4, "0")}.mp3`;
      await putFile(path, mp3, "audio/mpeg");
      await db.from("student_audio_parts").update({ status: "done", path, bytes: mp3.length, seconds: check.seconds, attempts: next.attempts + 1, error: null }).eq("id", next.id);
      const doneN = parts.filter((p) => p.status === "done").length + 1;
      return { done: false, usd: (next.text.length / 1000) * ELEVEN_PRICE.v4PerKChars, stage: `توليد الصوت: المقطع ${next.idx} من ${parts.length}`, progress: { ...job.progress, parts: parts.length, done: doneN } };
    } catch (e) {
      // the part is tried up to 3 times; the parts already made are kept and never made (or charged) again
      const attempts = next.attempts + 1;
      const msg = e instanceof Error ? e.message : String(e);
      await db.from("student_audio_parts").update({ status: attempts >= 3 ? "failed" : "pending", attempts, error: msg.slice(0, 300) }).eq("id", next.id);
      return { done: false, stage: `تعثّر المقطع ${next.idx} (محاولة ${attempts} من 3)` };
    }
  }
  // all parts tried: join each file whose parts all succeeded
  parts = ((await db.from("student_audio_parts").select("*").eq("output_id", o.id).eq("run", run).order("idx")).data ?? []) as typeof parts;
  const files: Record<string, string> = {};
  const info: { title: string; seconds: number; complete: boolean }[] = [];
  for (let fi = 1; fi <= plan.files.length; fi++) {
    const mine = parts.filter((p) => p.file_idx === fi);
    const complete = mine.length > 0 && mine.every((p) => p.status === "done");
    let seconds = 0;
    if (complete) {
      const joined = joinMp3(await Promise.all(mine.map((p) => getFile(p.path!))));
      const check = checkMp3(joined);
      if (!check.ok) throw new Error("joined MP3 failed the check");
      seconds = check.seconds;
      const path = `${o.user_id}/${o.project_id}/audio/${o.id}/r${run}-file${fi}.mp3`;
      await putFile(path, joined, "audio/mpeg");
      files[`audio_${fi}`] = path;
    }
    info.push({ title: plan.files[fi - 1].title, seconds, complete });
  }
  const failed = parts.filter((p) => p.status === "failed").length;
  await saveOutput(o.id, { status: "review", files, content: { run, files: info, failedParts: failed } }, { kind: "final", snapshot: { run, files: info, failed }, userId: o.user_id });
  return { done: true, stage: failed ? `اكتمل مع ${failed} مقطع متعثر` : "التسجيل جاهز" };
}

async function finalStep(job: Job): Promise<StepResult> {
  const o = await getOutput(job.user_id, job.output_id!);
  // «حيدرا ماكس»: one page of a designed output designed again (no text is written again)
  if (job.kind === "revise" && job.input.page && isMax(o) && o.kind !== "slides") return maxFinal(job, o);
  if (o.kind === "transcript") return isMax(o) ? maxFinal(job, o) : transcriptStep(o);
  const c = await loadCtx(job.user_id, o.project_id);
  if (o.kind === "quiz") return quizStep(job, o, c);
  if (o.kind === "audio") return audioStep(job, o);
  if (o.kind === "mindmap") return isMax(o) ? maxFinal(job, o) : mapFinalStep(job, o, c);
  if (o.kind === "brochure") return isMax(o) ? maxFinal(job, o) : brochureStep(job, o, c);
  if (o.kind === "slides" && asPictures(o)) {
    const plan = o.plan as SlidePlan;
    if (job.kind === "revise") {
      // one slide drawn again with the student's request; the others stay as they are
      const i = Number(job.input.chapter);
      if (!job.progress.drawn && plan.slides[i]) {
        const design = designOf(o);
        const d = await drawSlide(o, plan, i, design, pictureQuality(o), String(job.input.note ?? ""));
        plan.slides[i].rendered = { path: d.path, sig: slideSig(plan.slides[i], design, pictureQuality(o)) };
        await saveOutput(o.id, { plan });
        return { done: false, usd: d.usd, progress: { drawn: true }, stage: `رسم الشريحة ${i + 1} من جديد` };
      }
    } else {
      const r = await pictureStep(o, plan);
      if (r) return r;
    }
    const paths = plan.slides.map((s) => s.rendered!.path);
    const pdfPath = filePath(o, "slides.pdf");
    const pptxPath = filePath(o, "slides.pptx");
    await putFile(pdfPath, await picturesPdf(paths), "application/pdf");
    await putFile(pptxPath, await picturesPptx(plan, paths), "application/vnd.openxmlformats-officedocument.presentationml.presentation");
    await saveOutput(o.id, { status: "review", content: { pictures: true, overflow: [] }, files: { ...o.files, pdf: pdfPath, pptx: pptxPath } }, { kind: job.kind === "revise" ? "revision" : "final", snapshot: { plan, files: [pdfPath, pptxPath] }, userId: o.user_id });
    return { done: true, stage: "العرض جاهز" };
  }
  if (o.kind === "slides" && asDesigned(o)) {
    const plan = o.plan as SlidePlan;
    const design = designOf(o);
    // «عدّل» on one slide (from the editor or the request box): that slide designed again, then checked
    if (job.kind === "revise" && Number(job.input.chapter) >= 0 && !job.progress.redesigned) return redesignSlide(o, slidesSource(plan, o.settings), design, Number(job.input.chapter), String(job.input.note ?? ""));
    const img = await nextImage(o, c, plan.slides);
    if (img) {
      await saveOutput(o.id, { plan });
      return { done: false, usd: img.usd, stage: `صورة الشريحة ${img.k + 1}` };
    }
    const src = slidesSource(plan, o.settings);
    const step = await deckStep(o, src, design);
    if (step) return { ...step, progress: { ...job.progress, ...(step.progress ?? {}) } };
    const fresh = await getOutput(job.user_id, o.id);
    const dc = deckContent(fresh, src, design);
    const r = await deckFiles(fresh, dc.deck);
    await saveOutput(o.id, { status: "review", content: { ...dc, unchecked: [] }, files: { ...fresh.files, pdf: r.pdfPath, pptx: r.pptxPath } }, { kind: job.kind === "revise" ? "revision" : "final", snapshot: { files: [r.pdfPath, r.pptxPath] }, userId: o.user_id });
    return { done: true, stage: "العرض جاهز: افتح «🎨 محرر العرض» لتعدّله وتعرضه" };
  }
  if (o.kind === "slides") {
    const plan = o.plan as SlidePlan;
    const img = await nextImage(o, c, plan.slides);
    if (img) {
      await saveOutput(o.id, { plan });
      return { done: false, usd: img.usd, stage: `صورة الشريحة ${img.k + 1}` };
    }
    const r = await renderSlides(o, plan);
    await saveOutput(o.id, { status: "review", content: { overflow: r.overflow }, files: { ...o.files, pdf: r.pdfPath, pptx: r.pptxPath } }, { kind: "final", snapshot: { plan, files: [r.pdfPath, r.pptxPath] }, userId: o.user_id });
    return { done: true, stage: "العرض جاهز" };
  }
  // summary / explain / book
  const plan = o.plan as DocPlan;
  const doc = (o.content as Doc | null) ?? { title: plan.title, subtitle: plan.subtitle, chapters: [] };
  const revise = job.kind === "revise" ? { note: String(job.input.note ?? ""), chapter: Number(job.input.chapter ?? -1), kind: String(job.input.requestKind ?? "edit") } : null;
  // «اضبط عدد الصفحات»: only when the STUDENT asks for it (job.input.refit) — a file that came out a page or two off is
  // never rewritten on its own. Once per press: the one or two chapters with the most material are made shorter or
  // longer (resizeTargets); a miss too big for that moves the word scale and rewrites every chapter, as before.
  if (job.input.refit && !job.progress.refit) {
    const want = pagesOf(o.settings);
    const got = Number((o.content as { pages?: number } | null)?.pages) || 0;
    if (!want || !got || got === want) throw new UserError("الملف بعدد الصفحات اللي طلبته.");
    const ratio = refitRatio(want, got, frontPages(want, plan.chapters.length).count);
    // only as many chapters as the difference needs — the ones with the most material, usually one or two — are made
    // longer or shorter (resizeTargets); a miss too big for that rewrites them all to a new word scale, as before
    const now = doc.chapters.map((ch) => countWords(docText({ title: "", subtitle: "", chapters: [{ title: "", blocks: ch.blocks }] })));
    const targets = resizeTargets(now, plan.chapters.map((ch) => segChars(c, ch.segments)), ratio);
    if (targets.length && targets.length < plan.chapters.length) return { done: false, stage: `الملف ${got} صفحة بدل ${want}: يضبط طول ${targets.length === 1 ? "فصل واحد" : `${targets.length} فصول`} فقط`, progress: { ...job.progress, refit: { n: 1, done: [], todo: targets } } };
    const k = (Number(o.settings._wordScale) || 1) * ratio;
    await saveOutput(o.id, { settings: { ...o.settings, _wordScale: Math.round(k * 1000) / 1000 } });
    return { done: false, stage: `الملف ${got} صفحة بدل ${want}: يعيد ضبط الطول`, progress: { ...job.progress, refit: { done: [] } } };
  }
  const words = chapterWords(c, o, plan);
  // a page count missed by the type alone: the chapters picked for it (the most material first, usually one or two) are
  // made longer or shorter to their target words (progress.refit; a refit started before targets were kept does them all)
  const refit = job.progress.refit as { n: number; done: number[]; todo?: { i: number; words: number }[] } | undefined;
  const refitTodo = refit ? (refit.todo ?? plan.chapters.map((_, i) => ({ i, words: words?.[i] ?? 0 }))).filter((t) => !refit.done.includes(t.i) && doc.chapters[t.i]) : [];
  const todo = refit
    ? refitTodo.map((t) => t.i)
    : revise
      ? (revise.chapter >= 0 ? [revise.chapter] : plan.chapters.map((_, i) => i)).filter((i) => !((job.progress.revised as number[] | undefined) ?? []).includes(i))
      : plan.chapters.map((_, i) => i).filter((i) => !doc.chapters[i]);
  if (todo.length) {
    const i = todo[0];
    const w = (refit ? refitTodo[0].words : 0) || words?.[i];
    const resize = refit && doc.chapters[i] && w ? { note: `غيّر طول هذا الفصل إلى حوالي ${w} كلمة (الآن ${countWords(docText({ title: "", subtitle: "", chapters: [doc.chapters[i]] }))}) ليطلع الملف بعدد الصفحات المطلوب بالضبط. حافظ على الأفكار والترتيب: اختصر أو وسّع الشرح فقط.`, current: doc.chapters[i], kind: "edit" } : undefined;
    const r = await writeChapter(c, o, plan, i, resize ?? (revise && doc.chapters[i] ? { note: revise.note, current: doc.chapters[i], kind: revise.kind } : undefined), w);
    // a chapter revised or resized keeps the signature of what it was written from (a later plan can keep it)
    doc.chapters[i] = { ...r.chapter, sig: doc.chapters[i]?.sig ?? docChapterSig(c, o, plan.chapters[i]) };
    await saveOutput(o.id, { content: doc });
    if (refit) return { done: false, usd: r.usd, stage: `ضبط عدد الصفحات: الفصل ${i + 1} (${refit.done.length + 1} من ${refit.done.length + refitTodo.length})`, progress: { ...job.progress, refit: { ...refit, done: [...refit.done, i] } } };
    const revised = [...((job.progress.revised as number[] | undefined) ?? []), i];
    return { done: false, usd: r.usd, stage: `${revise ? "تعديل" : "كتابة"} الفصل ${i + 1} من ${plan.chapters.length}`, progress: { ...job.progress, revised } };
  }
  if (o.kind === "book") {
    const img = await nextImage(o, c, plan.chapters);
    if (img) {
      await saveOutput(o.id, { plan });
      return { done: false, usd: img.usd, stage: `صورة الفصل ${img.k + 1}` };
    }
  }
  // «خطبة المنبر»: the text first — the preacher reads it, asks for changes, and approves it; only then are the files made
  if (o.kind === "sermon" && !job.input.render) {
    await saveOutput(o.id, { status: "review", files: {}, content: { ...doc, draft: true } }, { kind: revise ? "revision" : "final", snapshot: doc, userId: o.user_id });
    return { done: true, stage: "نص الخطبة جاهز: راجعه واعتمده ليُصنع الملف" };
  }
  // «حيدرا ماكس»: the written chapters are laid out as designed pages instead of the template
  if (isMax(o)) return maxFinal(job, await getOutput(job.user_id, o.id));
  const want = pagesOf(o.settings);
  // the type is scaled to land on the count; a file still off is kept as it is (the student decides whether to adjust it)
  const pdf = await renderDoc(o, c, doc, plan, false);
  const files: Record<string, string> = { ...o.files, pdf: pdf.path };
  if (wantsDocx(o.settings)) files.docx = await renderDocx(o, c, doc, plan);
  else delete files.docx;
  const { draft: _draft, ...whole } = doc as Doc & { draft?: boolean };
  void _draft;
  await saveOutput(o.id, { status: "review", files, content: { ...whole, pages: pdf.pages || undefined } }, { kind: revise ? "revision" : "final", snapshot: doc, userId: o.user_id });
  return { done: true, stage: want && pdf.pages !== want ? `${outputName(o.kind)} جاهز (${pdf.pages} صفحة بدل ${want})` : `${outputName(o.kind)} جاهز` };
}

async function transcriptStep(o: Output): Promise<StepResult> {
  const content = o.content as { title: string; segments: { label: string; raw: string; text: string }[] };
  const fontFaces = await fontFacesData(["readex", "amiri"]);
  const { pdf } = await htmlToPdf(transcriptHtml(content.title, content.segments, { fontFaces }), { numbered: true });
  const pdfPath = filePath(o, "transcript.pdf");
  const txtPath = filePath(o, "transcript.txt");
  await putFile(pdfPath, pdf, "application/pdf");
  await putFile(txtPath, content.segments.map((s) => `[${s.label}]\n${s.text}`).join("\n\n"), "text/plain");
  await saveOutput(o.id, { status: "review", files: { pdf: pdfPath, txt: txtPath } });
  return { done: true, stage: "التفريغ جاهز" };
}

// ───────────────────────────── the student's own style ─────────────────────────────

async function styleStep(job: Job): Promise<StepResult> {
  const o = await getOutput(job.user_id, job.output_id!);
  const description = String(job.input.description ?? "");
  const hexS = { type: "string", pattern: "^#[0-9a-fA-F]{6}$" };
  type Tokens = { colors: NonNullable<Design["custom"]>["colors"]; texture: "none" | "paper" | "lines" | "grid"; radius: number; base: string; heading: string; body: string; accent: string; notes: string };
  const r = await askJson<Tokens>({
    system: `A student described the visual style they want for a study ${o.kind === "slides" ? "presentation" : "book"}. Turn it into concrete design tokens: colours (bg = page background, paper = content surface, ink = text, muted = secondary text, accent, accent2, line = borders; text must keep strong contrast with paper), a texture, a corner radius (0–24 px), the closest layout base among notebook / editorial / bento / cinematic / collage, fonts for heading / body / accent chosen ONLY from these ids: readex, plex, amiri, scheherazade, markazi, messiri, reemkufi, tajawal, playpen, lalezar, baloo (body must be readable for long text), and notes in Arabic explaining how you understood their description (density, imagery, distribution). Do not replace their description with a stock style.`,
    parts: [{ type: "text", text: description }],
    schema: {
      type: "object",
      properties: {
        colors: { type: "object", properties: { bg: hexS, paper: hexS, ink: hexS, muted: hexS, accent: hexS, accent2: hexS, line: hexS }, required: ["bg", "paper", "ink", "muted", "accent", "accent2", "line"], additionalProperties: false },
        texture: { type: "string", enum: ["none", "paper", "lines", "grid"] },
        radius: { type: "integer" },
        base: { type: "string", enum: ["notebook", "editorial", "bento", "cinematic", "collage"] },
        heading: { type: "string", enum: ["readex", "plex", "amiri", "scheherazade", "markazi", "messiri", "reemkufi", "tajawal", "playpen", "lalezar", "baloo"] },
        body: { type: "string", enum: ["readex", "plex", "amiri", "scheherazade", "markazi", "messiri", "reemkufi", "tajawal", "playpen", "lalezar", "baloo"] },
        accent: { type: "string", enum: ["readex", "plex", "amiri", "scheherazade", "markazi", "messiri", "reemkufi", "tajawal", "playpen", "lalezar", "baloo"] },
        notes: str,
      },
      required: ["colors", "texture", "radius", "base", "heading", "body", "accent", "notes"],
      additionalProperties: false,
    },
    maxTokens: 4000,
    effort: "low",
  });
  const d = r.data;
  const draft: Design = {
    main: d.base as Design["main"],
    roles: {},
    fonts: { heading: d.heading, body: d.body, accent: d.accent },
    custom: { description, colors: d.colors, texture: d.texture, radius: Math.max(0, Math.min(24, d.radius)), notes: d.notes },
  };
  await saveOutput(o.id, { settings: { ...o.settings, _styleDraft: draft } });
  return { done: true, usd: r.usd, stage: "فهم الأسلوب جاهز للمراجعة" };
}

// ───────────────────────────── handlers ─────────────────────────────

async function failed(job: Job, message: string) {
  if (!job.output_id) return;
  const o = await getOutput(job.user_id, job.output_id);
  // back to where the student can simply press again (a failed revision keeps the finished output and its files)
  const back: Record<string, string> = {
    plan: o.plan ? "plan_review" : "settings",
    trial: "trial_offer",
    style: o.status,
    revise: o.files && Object.keys(o.files).length ? "review" : o.plan_approved ? "ready" : "failed",
    // the files of an approved sermon text failed: back to its text, to approve again
    final: o.kind === "sermon" && job.input.render ? "review" : o.plan_approved ? "ready" : "failed",
  };
  await saveOutput(o.id, { status: back[job.kind] ?? "failed", error: message });
}

const outputHandler = (label: string, step: (job: Job) => Promise<StepResult>): Handler => ({ label, step, onFail: failed });

export const planHandler = outputHandler("إعداد الخطة", planStep);
export const trialHandler = outputHandler("النسخة التجريبية", trialStep);
export const finalHandler = outputHandler("إنشاء الناتج", finalStep);
export const reviseHandler = outputHandler("تعديل الناتج", finalStep);
export const styleHandler = outputHandler("فهم الأسلوب الخاص", styleStep);
