// «الطالب الذكي» · the conversation (config/jawad/student-talk.ts). Server only.
//
// The free questions are answered by the site (`advance`, no model). The paid steps run as the branch's ordinary
// resumable jobs (jobs.ts: quote → hold → settle → refund on failure):
//   • talk_read  — reads ONLY the pages / files the student chose and writes the result into the chat. The result is
//                  a written output of the project (its content the document), so everything the branch makes from a
//                  document works on it.
//   • talk_file  — the result as a PDF or an editable Word file (no model: printed with the result's design; free).
//   • talk_video — «شرح بالكود»: صادق writes the scenes of an explainer and ElevenLabs reads each one; the page draws
//                  the scenes in code (Remotion) on the voice and exports the MP4 in the browser.
// Slides, a recording, a mind map, a quiz and a leaflet are the branch's own outputs, made from the result: the result
// becomes the material (one segment per chapter) and the output goes its usual way, each paid step priced first.

import { PDFDocument } from "pdf-lib";
import { UserError } from "@/lib/api";
import { robotTurn } from "@/lib/claude-run";
import { ELEVEN_PRICE } from "@config/jawad/generators";
import { defaultDesign, OUTPUT_KINDS, PURPOSES, STUDENT } from "@config/jawad/student";
import {
  advance,
  goLine,
  isGo,
  matchOption,
  MAKE_OPTIONS,
  moveOn,
  pagesCount,
  pagesLabel,
  parsePages,
  readTalk,
  sadiq,
  TALK_MAKES,
  TALK_WANTS,
  userMsg,
  type MakeId,
  type TalkPending,
  type TalkSource,
  type TalkState,
} from "@config/jawad/student-talk";
import { methodLine, studyAudience } from "@config/jawad/study-methods";
import { elevenSpeech } from "@/lib/jawad/server/providers/elevenlabs";
import { resolveVoice } from "@/lib/jawad/server/voices";
import { checkMp3 } from "./audio";
import { askJson, claudeCeilingUsd, webResearch, type StudentPart } from "./claude";
import { addVersion, getFile, getOutput, putFile, saveOutput, sdb, signFile, sources, touch, type Output, type Project } from "./db";
import { autoSettings } from "./defaults";
import type { Handler, Job, StepResult } from "./jobs";
import { emptyImage, type Block, type Chapter, type Doc, type DocPlan } from "./model";
import { BLOCK_GUIDE, BLOCK_SCHEMA, designOf } from "./outputs";
import { colorsOf } from "./render/css";
import { docDocx } from "./render/docx";
import { docHtml } from "./render/html";
import { designFonts, fontFacesData, framePdf, htmlToPdf } from "./render/server";
import { researchCeiling } from "./research";

type User = { id: string; email?: string | null };
type Body = Record<string, unknown>;
/** actions.ts `paid`: a quote first (nothing runs), the job once confirmed; a free step starts at once. */
export type PaidFn = (user: User, b: Body, o: { projectId: string; outputId?: string; kind: string; usd: number | { claude: number; image: number; other: number }; input?: Record<string, unknown>; stage?: string }) => Promise<{ quote?: number; balance?: number | null; job?: { id: string } }>;

// ───────────────────────────── the state ─────────────────────────────

export const talkOf = (p: Project) => readTalk((p as { chat?: unknown }).chat);

async function saveTalk(projectId: string, s: TalkState) {
  const { error } = await sdb().from("student_projects").update({ chat: s, last_activity_at: new Date().toISOString() }).eq("id", projectId);
  if (error) throw error.code === "42703" || error.code === "PGRST204" ? new UserError("محادثة «الطالب الذكي» قيد التجهيز: شغّل ملف SQL رقم 0145.", 503) : error;
}

/** Changes the talk of a project from a job (its result, its failure), read fresh so nothing the student said is lost. */
async function changeTalk(projectId: string, fn: (s: TalkState) => void) {
  const { data } = await sdb().from("student_projects").select("chat").eq("id", projectId).maybeSingle();
  const s = readTalk(data?.chat);
  if (!s) return;
  fn(s);
  await saveTalk(projectId, s);
}

async function talkSources(projectId: string): Promise<(TalkSource & { path: string | null; body: string | null; ord: number })[]> {
  return (await sources(projectId)).map((x) => ({ id: x.id, kind: x.kind, name: x.name, pages: x.pages, status: x.status, path: x.path, body: x.body, ord: x.ord }));
}

/** A result's look when printed: white paper, indigo, IBM Plex Sans Arabic (the owner's taste: no black, beige or green; Plex). */
const TALK_DESIGN = { ...defaultDesign("bento"), fonts: { heading: "plex", body: "plex", accent: "plex" } };

// ───────────────────────────── what one reading takes ─────────────────────────────

/** Most PDF pages, pictures and characters of typed text sent in one call (Claude reads up to 100 pages a request). */
const PAGES_PER_CALL = 40;
const IMAGES_PER_CALL = 10;
const CHARS_PER_CALL = 120_000;
/** A PDF page sent as a document: its text and its picture (Anthropic: ~1.5–3k tokens a page) — the ceiling. */
const TOKENS_PER_PAGE = 2600;
const TOKENS_PER_IMAGE = 1600;
const OUT_TOKENS = 16000;

type Piece = { kind: "pdf"; sourceId: string; name: string; pages: number[] } | { kind: "text"; name: string; text: string } | { kind: "image"; sourceId: string; name: string };

/** The material cut into calls, in the student's order, with only the chosen pages. */
function chunksOf(s: TalkState, srcs: Awaited<ReturnType<typeof talkSources>>): Piece[][] {
  const pieces: Piece[] = [];
  for (const x of srcs.filter((y) => y.status === "ready").sort((a, b) => a.ord - b.ord)) {
    if (x.kind === "pdf") {
      const chosen = s.pages[x.id];
      const pages = !chosen || chosen === "all" ? Array.from({ length: x.pages }, (_, i) => i + 1) : chosen.filter((n) => n >= 1 && n <= x.pages);
      for (let i = 0; i < pages.length; i += PAGES_PER_CALL) pieces.push({ kind: "pdf", sourceId: x.id, name: x.name, pages: pages.slice(i, i + PAGES_PER_CALL) });
    } else if (x.kind === "image") pieces.push({ kind: "image", sourceId: x.id, name: x.name });
    else {
      const body = x.body ?? "";
      for (let i = 0; i < body.length; i += CHARS_PER_CALL) pieces.push({ kind: "text", name: x.name, text: body.slice(i, i + CHARS_PER_CALL) });
    }
  }
  const chunks: Piece[][] = [];
  let cur: Piece[] = [];
  let pages = 0;
  let images = 0;
  let chars = 0;
  for (const p of pieces) {
    const add = { pages: p.kind === "pdf" ? p.pages.length : 0, images: p.kind === "image" ? 1 : 0, chars: p.kind === "text" ? p.text.length : 0 };
    if (cur.length && (pages + add.pages > PAGES_PER_CALL || images + add.images > IMAGES_PER_CALL || chars + add.chars > CHARS_PER_CALL)) {
      chunks.push(cur);
      cur = [];
      pages = images = chars = 0;
    }
    cur.push(p);
    pages += add.pages;
    images += add.images;
    chars += add.chars;
  }
  if (cur.length) chunks.push(cur);
  return chunks;
}

const needsMerge = (s: TalkState, chunks: number) => chunks > 1 && (s.want === "answer" || s.want === "custom");

/** The reading's ceiling (USD): every chosen page and file once, the answer, the joining when cut, the research. */
function readUsd(s: TalkState, chunks: Piece[][]) {
  let usd = 0;
  for (const c of chunks) {
    const pages = c.reduce((n, p) => n + (p.kind === "pdf" ? p.pages.length : 0), 0);
    const images = c.filter((p) => p.kind === "image").length;
    const chars = c.reduce((n, p) => n + (p.kind === "text" ? p.text.length : 0), 0);
    usd += claudeCeilingUsd(chars + 4000, OUT_TOKENS, pages * TOKENS_PER_PAGE + images * TOKENS_PER_IMAGE);
  }
  if (needsMerge(s, chunks.length)) usd += claudeCeilingUsd(chunks.length * 30_000, OUT_TOKENS);
  if (s.source === "research") usd += researchCeiling() + claudeCeilingUsd(40_000, OUT_TOKENS);
  return usd;
}

function readInput(s: TalkState, chunks: Piece[][]) {
  return { chunks, want: s.want, ask: s.ask, focus: s.focus, purpose: s.purpose, purposeNote: s.purposeNote, level: s.level, research: s.source === "research", merge: needsMerge(s, chunks.length) };
}

// ───────────────────────────── the student says something ─────────────────────────────

const MATERIAL_WORDS = /صفح|من\s*\d|من\s*[٠-٩]|الفصل|الدرس|الوحدة/;
const MAKE_MAX_WORDS = 70;

/**
 * `{ action: "talk", text?, pick?, event?, key }`: one message of the student (or a button pressed, or «material»: a
 * file / text / transcript just arrived). Returns the talk; paid steps answer with their price first.
 */
export async function talkAction(user: User, p: Project, b: Body, paid: PaidFn, act: (body: Body) => Promise<unknown>) {
  // only a material made as a conversation talks (an older one keeps its step pages)
  const s0 = talkOf(p);
  if (!s0) throw new UserError("هذه المادة على الصفحات القديمة، ابدأ محادثة جديدة من صفحة «الطالب الذكي».", 400);
  const srcs = await talkSources(p.id);
  const text = String(b.text ?? "").replace(/\r\n?/g, "\n").slice(0, 60_000).trim();
  const pick = typeof b.pick === "string" ? b.pick.slice(0, 40) : undefined;
  const event = b.event === "material" ? ("material" as const) : undefined;
  if (!text && !pick && !event) throw new UserError("اكتب رسالتك.");
  const key = typeof b.key === "string" ? b.key : undefined;

  // something is being made: wait for it (a material event still moves a link's transcript on)
  if (s0.step === "working" && !event) throw new UserError("صادق يشتغل على طلبك، انتظر يخلص.", 409);

  let s: TalkState = { ...s0, messages: [...s0.messages] };

  // «ابدأ» (pressed or typed) agrees to the price shown last
  if (s.pending && (pick === "go" || (text && isGo(text)))) {
    if (text) s.messages.push(userMsg(text));
    else s.messages.push(userMsg("ابدأ"));
    return start(user, p, s, s.pending, srcs, paid, act, { ...b, confirm: true, key });
  }
  // anything else said moves on: the price shown is dropped
  s.pending = null;

  if (s.step === "go") {
    // a new wording of the request before agreeing to its price
    if (text || pick) {
      s.messages.push(userMsg(text || (pick === "go" ? "كمل" : pick) || ""));
      if (text) {
        const w = matchOption(text, TALK_WANTS.map((x) => ({ id: x.id, label: x.label })));
        s.want = w && text.length < 30 ? (w as TalkState["want"]) : s.purpose === "ask" ? "answer" : "custom";
        s.ask = w && text.length < 30 ? "" : text.slice(0, 3000);
      }
    }
    return offerRead(user, p, s, srcs, paid);
  }

  if (s.step === "done") {
    const made = pick ? TALK_MAKES.find((m) => m.id === pick) : null;
    const typedMake = !pick && text.split(/\s+/).length <= 12 && text.length <= MAKE_MAX_WORDS ? matchOption(text, TALK_MAKES.map((m) => ({ id: m.id, label: m.label, words: m.words }))) : null;
    const make = (made?.id ?? typedMake) as MakeId | null;
    if (make) {
      s.messages.push(userMsg(text || made!.label));
      return offerMake(user, p, s, make, text, paid, b);
    }
    // more pages named («زيد من صفحة ٣١ إلى ٤٥»): a new reading of those pages
    const pdf = srcs.find((x) => x.kind === "pdf" && x.status === "ready");
    const more = pdf && MATERIAL_WORDS.test(text) ? parsePages(text, pdf.pages) : null;
    if (pdf && more) {
      s.messages.push(userMsg(text));
      s.pages = { ...s.pages, [pdf.id]: more };
      for (const x of srcs) if (x.id !== pdf.id && x.kind === "pdf") s.pages[x.id] = s.pages[x.id] ?? "all";
      s.want = "custom";
      s.ask = text.slice(0, 3000);
      s.step = "go";
      return offerRead(user, p, s, srcs, paid);
    }
    if (!text) return { talk: s };
    return reply(user, p, s, text);
  }

  // the free path (no model)
  const r = advance(s, { text, pick, event }, srcs);
  s = r.state;
  if (r.pasted) {
    await sdb().from("student_sources").insert({ project_id: p.id, user_id: user.id, ord: srcs.length, kind: "text", name: "نص ملصوق", body: r.pasted, mime: "text/plain", bytes: Buffer.byteLength(r.pasted), pages: 1, status: "ready" });
    const after = await talkSources(p.id);
    s = advance(s, { event: "material" }, after).state;
    if (s.step === "go") return offerRead(user, p, s, after, paid);
  }
  if (r.link) {
    s.pending = { action: "link", url: r.link };
    return offerLink(user, p, s, r.link, act);
  }
  if (r.find) return offerFind(user, p, s, r.find, srcs, paid);
  if (s.step === "go") return offerRead(user, p, s, srcs, paid);
  await saveTalk(p.id, s);
  return { talk: s };
}

/** The reading's price (or the reading itself, when nothing is charged). */
async function offerRead(user: User, p: Project, s: TalkState, srcs: Awaited<ReturnType<typeof talkSources>>, paid: PaidFn) {
  const chunks = chunksOf(s, srcs);
  // a quick question with no file is answered from what صادق knows (the cheapest answer)
  if (!chunks.length && s.source !== "research" && s.purpose !== "ask") {
    s.step = "source";
    s.messages.push(sadiq("ما عندي مادة أقرا منها. ارفع ملفك أو الصق النص، أو اختر «ابحث لي».", { options: [{ id: "files", label: "📎 أرفع ملف أو صور" }, { id: "research", label: "🔎 ابحث لي" }] }));
    await saveTalk(p.id, s);
    return { talk: s };
  }
  s.step = "go";
  const r = await paid(user, {}, { projectId: p.id, kind: "talk_read", usd: readUsd(s, chunks), input: readInput(s, chunks), stage: "صادق يقرا ويكتب" });
  if (r.job) return started(p, s, r.job.id, "أقرا الحين وأكتب لك… ⏳");
  s.pending = { action: "read" };
  s.messages.push(sadiq(goLine(s, srcs), { quote: { coins: r.quote ?? 0, what: "القراءة والكتابة" }, options: [{ id: "go", label: "ابدأ" }] }));
  await saveTalk(p.id, s);
  return { talk: s, quote: r.quote, balance: r.balance };
}

// ───────────────────────────── «دوّره أنت»: the topic looked for in the file (job «talk_find») ─────────────────────────────

/** A look through the whole file is a short answer per 40 pages: the pages read once, a few numbers written. */
const FIND_OUT_TOKENS = 1200;

function findJob(s: TalkState, sourceId: string, srcs: Awaited<ReturnType<typeof talkSources>>) {
  const src = srcs.find((x) => x.id === sourceId && x.kind === "pdf" && x.status === "ready");
  if (!src) return null;
  const chunks: Piece[][] = [];
  for (let i = 1; i <= src.pages; i += PAGES_PER_CALL) chunks.push([{ kind: "pdf", sourceId: src.id, name: src.name, pages: range1(i, Math.min(src.pages, i + PAGES_PER_CALL - 1)) }]);
  const usd = chunks.reduce((n, c) => n + claudeCeilingUsd(3000, FIND_OUT_TOKENS, (c[0] as { pages: number[] }).pages.length * TOKENS_PER_PAGE), 0);
  return { usd, input: { sourceId: src.id, name: src.name, total: src.pages, topic: s.focus, chunks } };
}
const range1 = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

async function offerFind(user: User, p: Project, s: TalkState, sourceId: string, srcs: Awaited<ReturnType<typeof talkSources>>, paid: PaidFn) {
  const f = findJob(s, sourceId, srcs);
  if (!f) {
    await saveTalk(p.id, s);
    return { talk: s };
  }
  const r = await paid(user, {}, { projectId: p.id, kind: "talk_find", usd: f.usd, input: f.input, stage: "صادق يدور الموضوع في الملف" });
  if (r.job) return started(p, s, r.job.id, "أدوّر الموضوع في الملف… 🔎");
  s.pending = { action: "find", sourceId };
  s.messages.push(
    sadiq(`أتصفح «${f.input.name}» كله (${f.input.total} صفحة) وألقى صفحات الموضوع، وبعدها أعطيك سعر قراءتها. وتذكير: لو تكتب أرقام الصفحات بنفسك يكون أرخص وأسرع.`, {
      quote: { coins: r.quote ?? 0, what: "الدوران في الملف" },
      options: [{ id: "go", label: "ابدأ" }],
    }),
  );
  await saveTalk(p.id, s);
  return { talk: s, quote: r.quote, balance: r.balance };
}

interface FindInput {
  sourceId: string;
  name: string;
  total: number;
  topic: string;
  chunks: Piece[][];
}
const FIND_SCHEMA = {
  type: "object",
  properties: { pages: { type: "array", items: { type: "integer" } } },
  required: ["pages"],
  additionalProperties: false,
} as const;
/** At most this many pages kept from a look (the student can always name more). */
const FIND_MAX_PAGES = 60;

async function findStep(job: Job): Promise<StepResult> {
  const inp = job.input as unknown as FindInput;
  const pr = (job.progress ?? {}) as { i?: number; found?: number[] };
  const i = pr.i ?? 0;
  const chunk = inp.chunks[i] ?? [];
  const pages = (chunk[0] as { pages?: number[] } | undefined)?.pages ?? [];
  const first = pages[0] ?? 1;
  const r = await askJson<{ pages: number[] }>({
    system: `You look through pages of a student's file to find where a topic is. Return ONLY the page numbers (of the WHOLE file) whose content is about the topic — its lesson, chapter or section, including the pages that continue it. The pages given are pages ${first}–${pages[pages.length - 1] ?? first} of the file: page 1 of this document is page ${first} of the file. Ignore the table of contents and the index. Return an empty list when the topic is not in these pages.`,
    parts: [...(await piecesParts(job, chunk)), { type: "text", text: `The topic: «${inp.topic}»` }],
    schema: FIND_SCHEMA,
    maxTokens: FIND_OUT_TOKENS,
    effort: "low",
  });
  const got = r.data.pages.map(Number).filter((n) => Number.isInteger(n) && n >= first && n <= (pages[pages.length - 1] ?? first));
  const found = [...new Set([...(pr.found ?? []), ...got])].sort((a, b) => a - b);
  const left = inp.chunks.length - (i + 1);
  if (left > 0) return { done: false, usd: r.usd, stage: `تصفحت ${pages[pages.length - 1]} من ${inp.total} صفحة`, progress: { i: i + 1, found } };
  return { done: true, usd: r.usd, stage: "لقيت الصفحات", progress: { i: i + 1, found }, result: { pages: found.slice(0, FIND_MAX_PAGES) } };
}

export const talkFindHandler: Handler = {
  label: "صادق يدور الموضوع في الملف",
  step: findStep,
  onSuccess: async (job) => {
    const inp = job.input as unknown as FindInput;
    const pages = ((job.result as { pages?: number[] } | null)?.pages ?? []).filter((n) => n >= 1 && n <= inp.total);
    const srcs = await talkSources(job.project_id);
    await changeTalk(job.project_id, (s) => {
      if (!pages.length) {
        s.step = "pages";
        s.messages.push(
          sadiq(`ما لقيت «${inp.topic.split("\n").pop()?.slice(0, 60)}» في «${inp.name}». اكتب أرقام صفحاته، أو اختر «كله».`, { options: [{ id: "all", label: `كله (${inp.total} صفحة)` }] }),
        );
        return;
      }
      s.pages = { ...s.pages, [inp.sourceId]: pages };
      s.messages.push(sadiq(`لقيته 👌 في ${pagesLabel(pages, inp.total)}، بقرا هذي بس.`));
      moveOn(s, srcs);
      // the request is known already (a quick question): its price is one press away
      if (s.step === "go") s.messages.push(sadiq("أكمل؟", { options: [{ id: "go", label: "كمل" }] }));
    });
  },
  onFail: async (job, message) => {
    const inp = job.input as unknown as FindInput;
    await changeTalk(job.project_id, (s) => {
      s.step = "pages";
      s.messages.push(sadiq(`${message}\nاكتب أرقام الصفحات، أو أعيد الدوران؟`, { options: [{ id: "find", label: "أعد الدوران" }, { id: "all", label: `كله (${inp.total} صفحة)` }] }));
    });
  },
};

async function offerLink(user: User, p: Project, s: TalkState, url: string, act: (body: Body) => Promise<unknown>) {
  const r = (await act({ action: "media_transcribe", url })) as { quote?: number; balance?: number; job?: { id: string } };
  if (r.job) {
    s.pending = null;
    return started(p, s, r.job.id, "أكتب كلام الفيديو الحين… ⏳", "material");
  }
  s.messages.push(sadiq("أكتب كلام الفيديو أول (التفريغ)، وبعدها أشتغل عليه. السعر حسب طول المقطع (يرجع لك الفرق إذا كان أقصر).", { quote: { coins: r.quote ?? 0, what: "تفريغ الفيديو" }, options: [{ id: "go", label: "ابدأ" }] }));
  await saveTalk(p.id, s);
  return { talk: s, quote: r.quote, balance: r.balance };
}

/** A paid step the student agreed to. */
async function start(user: User, p: Project, s: TalkState, pending: TalkPending, srcs: Awaited<ReturnType<typeof talkSources>>, paid: PaidFn, act: (body: Body) => Promise<unknown>, b: Body) {
  s.pending = null;
  if (pending.action === "link") {
    const r = (await act({ action: "media_transcribe", url: pending.url, confirm: true, key: b.key })) as { job?: { id: string } };
    return started(p, s, r.job?.id ?? "", "أكتب كلام الفيديو الحين… ⏳", "material");
  }
  if (pending.action === "make") return makeNow(user, p, s, pending.make, "", paid, b);
  if (pending.action === "find") {
    const f = findJob(s, pending.sourceId, srcs);
    if (!f) throw new UserError("ما لقيت الملف. ارفعه مرة ثانية.");
    const r = await paid(user, b, { projectId: p.id, kind: "talk_find", usd: f.usd, input: f.input, stage: "صادق يدور الموضوع في الملف" });
    if (!r.job) throw new UserError("ما بدأ الدوران. جرّب مرة ثانية.");
    return started(p, s, r.job.id, `أدوّر «${s.focus.split("\n").pop()?.slice(0, 60) ?? ""}» في الملف… 🔎`);
  }
  const chunks = chunksOf(s, srcs);
  const r = await paid(user, b, { projectId: p.id, kind: "talk_read", usd: readUsd(s, chunks), input: readInput(s, chunks), stage: "صادق يقرا ويكتب" });
  if (!r.job) throw new UserError("ما بدأت القراءة. جرّب مرة ثانية.");
  return started(p, s, r.job.id, "أقرا الحين وأكتب لك… ⏳");
}

async function started(p: Project, s: TalkState, jobId: string, line: string, after: "done" | "material" = "done") {
  // a transcript: the talk waits for the material (the page sends «material» when the job is done)
  s.step = after === "material" ? "material" : "working";
  s.messages.push(sadiq(line, { jobId }));
  await saveTalk(p.id, s);
  return { talk: s };
}

// ───────────────────────────── made from the result ─────────────────────────────

const MAKE_OUTPUT: Partial<Record<MakeId, Output["kind"]>> = { slides: "slides", audio: "audio", mindmap: "mindmap", quiz: "quiz", brochure: "brochure" };

async function offerMake(user: User, p: Project, s: TalkState, make: MakeId, text: string, paid: PaidFn, b: Body) {
  if (!s.outputId) {
    s.messages.push(sadiq("ما عندي نتيجة أحولها للحين. خلنا نكتبها أول."));
    await saveTalk(p.id, s);
    return { talk: s };
  }
  if (make === "video") {
    const o = await getOutput(user.id, s.outputId);
    const r = await paid(user, {}, { projectId: p.id, kind: "talk_video", usd: videoUsd(o), input: videoInput(o, text), stage: "صادق يكتب مشاهد الشرح ويسجل الصوت" });
    if (r.job) return started(p, s, r.job.id, "أكتب مشاهد الشرح وأسجل الصوت… 🎬");
    s.pending = { action: "make", make };
    s.messages.push(sadiq("أكتب مشاهد شرح قصير من النتيجة، وأسجل صوته بـ ElevenLabs، وترسمه الصفحة بالكود فيديو تنزله MP4.", { quote: { coins: r.quote ?? 0, what: "فيديو الشرح بالكود" }, options: [{ id: "go", label: "ابدأ" }] }));
    await saveTalk(p.id, s);
    return { talk: s, quote: r.quote, balance: r.balance };
  }
  return makeNow(user, p, s, make, text, paid, b);
}

async function makeNow(user: User, p: Project, s: TalkState, make: MakeId, text: string, paid: PaidFn, b: Body) {
  const o = await getOutput(user.id, s.outputId);
  if (make === "pdf" || make === "docx") {
    const r = await paid(user, {}, { projectId: p.id, outputId: o.id, kind: "talk_file", usd: 0, input: { outputId: o.id, format: make }, stage: make === "pdf" ? "تجهيز ملف PDF" : "تجهيز ملف Word" });
    if (!r.job) throw new UserError("ما بدأ التجهيز. جرّب مرة ثانية.");
    return started(p, s, r.job.id, make === "pdf" ? "أجهز ملف PDF… 📄" : "أجهز ملف Word… 📝");
  }
  if (make === "video") {
    const r = await paid(user, b, { projectId: p.id, kind: "talk_video", usd: videoUsd(o), input: videoInput(o, text), stage: "صادق يكتب مشاهد الشرح ويسجل الصوت" });
    if (!r.job) throw new UserError("ما بدأ الفيديو. جرّب مرة ثانية.");
    return started(p, s, r.job.id, "أكتب مشاهد الشرح وأسجل الصوت… 🎬");
  }
  // one of the branch's outputs, made from the result (its steps priced as they come)
  const kind = MAKE_OUTPUT[make]!;
  await resultAsMaterial(p, o, s);
  const { data: existing } = await sdb().from("student_outputs").select("id").eq("project_id", p.id);
  const extra = text && !TALK_MAKES.some((m) => m.label.includes(text)) ? text.slice(0, 2000) : "";
  const settings: Record<string, unknown> = { ...autoSettings(kind, s.level || p.level), ...(extra ? { extra } : {}), fromTalk: true };
  if (kind === "audio") settings.source = "text";
  const { data, error } = await sdb()
    .from("student_outputs")
    .insert({ project_id: p.id, user_id: user.id, kind, ord: existing?.length ?? 0, title: `${OUTPUT_KINDS.find((x) => x.kind === kind)!.name}: ${o.title}`.slice(0, 200), status: "settings", settings })
    .select("id")
    .single();
  if (error || !data) throw error ?? new Error("no output");
  s.step = "done";
  s.messages.push(sadiq(`أجهز لك ${TALK_MAKES.find((m) => m.id === make)!.label.replace(/^\S+\s/, "")} من النتيجة. قبل أي خطوة مدفوعة يطلع لك سعرها هنا.`, { made: { make, outputId: data.id } }));
  await saveTalk(p.id, s);
  return { talk: s, outputId: data.id };
}

/**
 * The result becomes the project's approved material and understanding (one segment and one section per chapter), so
 * the branch's outputs are built on it as on any material — nothing is read or charged for this.
 */
async function resultAsMaterial(p: Project, o: Output, s: TalkState) {
  const fresh = (await sdb().from("student_projects").select("*").eq("id", p.id).single()).data as Project & { chat?: unknown };
  if (readTalk(fresh.chat)?.bridged === o.id && fresh.stage === "outputs") return;
  const doc = o.content as Doc;
  const segments = doc.chapters.map((ch) => ({ id: crypto.randomUUID(), label: ch.title, text: chapterText(ch) }));
  const tv = await addVersion(fresh, "text", { segments }, "من محادثة صادق");
  const understanding = {
    topic: doc.title,
    materialType: "نتيجة محادثة صادق",
    overview: doc.subtitle || doc.title,
    sections: segments.map((x) => ({ title: x.label, about: x.text.slice(0, 240), segments: [x.id.slice(0, 8)] })),
    ambiguous: [],
    unsure: [],
    coverage: { covered: segments.length, total: segments.length, missing: [] },
    notes: [],
    basedOnText: tv.version,
  };
  const uv = await addVersion({ ...fresh, text_version: tv.version }, "understanding", understanding, "من محادثة صادق");
  await sdb().from("student_versions").update({ approved: true }).in("id", [tv.id, uv.id]);
  await touch(p.id, { stage: "outputs", text_version: tv.version, understanding_version: uv.version, allow_additions: false, web_search: false } as Partial<Project>);
  s.bridged = o.id;
}

function chapterText(ch: Chapter) {
  const out: string[] = [];
  for (const bl of ch.blocks) {
    if (bl.title) out.push(bl.title);
    if (bl.text) out.push(bl.text);
    for (const it of bl.items) out.push(`- ${it.title ? `${it.title}: ` : ""}${it.text}`);
    for (const r of bl.rows) out.push(r.join(" | "));
  }
  return out.join("\n");
}

// ───────────────────────────── a reply in the chat (after the result) ─────────────────────────────

const REPLY_SCHEMA = {
  type: "object",
  properties: {
    reply: { type: "string" },
    rewrite: { type: "boolean" },
    title: { type: "string" },
    subtitle: { type: "string" },
    chapters: { type: "array", items: { type: "object", properties: { title: { type: "string" }, blocks: { type: "array", items: BLOCK_SCHEMA } }, required: ["title", "blocks"], additionalProperties: false } },
  },
  required: ["reply", "rewrite", "title", "subtitle", "chapters"],
  additionalProperties: false,
};

/** The student asks or asks for a change: صادق answers from the result (and rewrites it when asked). Charged as a chat reply. */
async function reply(user: User, p: Project, s: TalkState, text: string) {
  s.messages.push(userMsg(text));
  const o = s.outputId ? await getOutput(user.id, s.outputId).catch(() => null) : null;
  const doc = (o?.content as Doc | null) ?? null;
  const history = s.messages
    .slice(-12, -1)
    .filter((m) => m.text)
    .map((m) => `${m.role === "user" ? "STUDENT" : "SADIQ"}: ${m.text.slice(0, 1500)}`)
    .join("\n");
  const r = await robotTurn(user, STUDENT.model, "الطالب الذكي · محادثة صادق", async () => {
    const a = await askJson<{ reply: string; rewrite: boolean; title: string; subtitle: string; chapters: Chapter[] }>({
      system: `You talk with a student in the chat of «الطالب الذكي». Level: ${s.level || "unspecified"}.
Reply in the student's language (Arabic: clear, short, friendly; Gulf-friendly but correct). Answer from the RESULT below (written earlier from the student's own material); you may explain further from your own knowledge when it helps, saying plainly that it is an addition.
If the student asks to CHANGE the result (shorter, longer, simpler, add examples, reorder, another form), set "rewrite" true and return the whole new result in "title", "subtitle" and "chapters" (blocks), keeping everything they did not ask to change; "reply" then says in one line what changed. Otherwise "rewrite" false, "chapters" empty, "title"/"subtitle" empty.
${BLOCK_GUIDE}
Blocks' "segments" and "sources": empty arrays. Never output blocks of type "research" or "image".`,
      parts: [
        ...(doc ? [{ type: "text" as const, text: `RESULT:\n${JSON.stringify(doc)}`, cache: true }] : []),
        { type: "text", text: `${history ? `EARLIER IN THE CHAT:\n${history}\n\n` : ""}THE STUDENT NOW SAYS:\n${text}` },
      ],
      schema: REPLY_SCHEMA,
      maxTokens: 16000,
      effort: "low",
    });
    return { ...a.data, usd: a.usd };
  }, undefined, { memory: "isolated" });
  if (r.rewrite && r.chapters.length && o) {
    const next: Doc = { title: r.title || doc?.title || o.title, subtitle: r.subtitle || "", chapters: r.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map(cleanBlock) })) };
    const id = await resultOutput(user.id, p, o.kind, next, s.level || p.level);
    s.outputId = id;
    s.messages.push(sadiq(r.reply || "عدلتها 👇", { result: { outputId: id }, options: MAKE_OPTIONS }));
  } else s.messages.push(sadiq(r.reply || "…"));
  await saveTalk(p.id, s);
  return { talk: s, coins: r.coins };
}

const cleanBlock = (b: Block): Block => ({ t: b.t, text: b.text ?? "", title: b.title ?? "", items: b.items ?? [], rows: b.rows ?? [], sources: [], segments: [] });

/** A written result kept as an output of the project (its content the document), ready for PDF / Word and the rest. */
async function resultOutput(userId: string, p: Project, kind: Output["kind"], doc: Doc, level: string) {
  const plan: DocPlan = { title: doc.title, subtitle: doc.subtitle, chapters: doc.chapters.map((c) => ({ title: c.title, purpose: "", segments: [], image: emptyImage() })) };
  const { data: existing } = await sdb().from("student_outputs").select("id").eq("project_id", p.id);
  const { data, error } = await sdb()
    .from("student_outputs")
    .insert({
      project_id: p.id,
      user_id: userId,
      kind,
      ord: existing?.length ?? 0,
      title: doc.title.slice(0, 200) || OUTPUT_KINDS.find((x) => x.kind === kind)!.name,
      status: "done",
      approved: true,
      settings: { ...autoSettings(kind, level), design: TALK_DESIGN, fromTalk: true },
      plan,
      plan_approved: true,
      content: doc,
    })
    .select("id")
    .single();
  if (error || !data) throw error ?? new Error("no output");
  return data.id as string;
}

// ───────────────────────────── the reading (job «talk_read») ─────────────────────────────

const DOC_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    subtitle: { type: "string" },
    chapters: { type: "array", items: { type: "object", properties: { title: { type: "string" }, blocks: { type: "array", items: BLOCK_SCHEMA } }, required: ["title", "blocks"], additionalProperties: false } },
  },
  required: ["title", "subtitle", "chapters"],
  additionalProperties: false,
};

type ReadInput = ReturnType<typeof readInput>;
type ReadProgress = { i?: number; chapters?: Chapter[]; title?: string; subtitle?: string; research?: string; sources?: { url: string; title: string }[] };

function task(inp: ReadInput) {
  const purpose = PURPOSES.find((x) => x.id === inp.purpose)?.label ?? (inp.purpose === "ask" ? "سؤال سريع" : inp.purposeNote || "دراسة");
  const kind = inp.want === "explain" ? "explain" : inp.want === "preread" ? "preread" : "summary";
  const want = TALK_WANTS.find((w) => w.id === inp.want);
  const what =
    inp.want === "answer"
      ? `answer the student's question exactly and completely: «${inp.ask}»`
      : inp.want === "custom"
        ? `do exactly what the student asked, in their own words: «${inp.ask}»`
        : `write ${want?.task ?? "a study summary"}`;
  return [
    `What the student is studying for: ${purpose}${inp.purposeNote && inp.purpose !== "custom" ? ` (${inp.purposeNote})` : ""}. Level: ${inp.level || "unspecified"}.`,
    `Your task: ${what}.`,
    inp.ask && inp.want !== "answer" && inp.want !== "custom" ? `The student's own words, followed literally over any default: «${inp.ask}»` : "",
    inp.focus ? `What they want from the material: «${inp.focus}» — keep to it.` : "",
    methodLine(kind, studyAudience(inp.level, PURPOSES.some((x) => x.id === inp.purpose) ? inp.purpose : "understand")),
  ]
    .filter(Boolean)
    .join("\n");
}

const WRITE_RULES = `It is read first in a chat, then maybe printed: make it as SHORT as the task allows, with no filler, no introduction about yourself and no closing offers. Use only the material given (and the research paragraphs when given: those go in blocks of type "research" with their source numbers). Rephrasing and simplifying is fine; never invent facts, numbers or names. A quick answer is one chapter with a few blocks.
${BLOCK_GUIDE}
Blocks' "segments": empty arrays. Never output blocks of type "addition" or "image". "title" is the result's title (short), "subtitle" one line or empty.`;

async function piecesParts(job: Job, chunk: Piece[]): Promise<StudentPart[]> {
  const out: StudentPart[] = [];
  const srcs = await sources(job.project_id);
  for (const piece of chunk) {
    if (piece.kind === "text") {
      out.push({ type: "text", text: `<file name="${piece.name}">\n${piece.text}\n</file>` });
      continue;
    }
    const src = srcs.find((x) => x.id === piece.sourceId);
    if (!src?.path) continue;
    if (piece.kind === "image") {
      out.push({ type: "text", text: `Picture «${piece.name}»:` });
      out.push({ type: "image", url: await signFile(src.path, 900) });
      continue;
    }
    const whole = await PDFDocument.load(await getFile(src.path), { ignoreEncryption: true });
    const part = await PDFDocument.create();
    const pages = await part.copyPages(whole, piece.pages.map((n) => n - 1).filter((n) => n < whole.getPageCount()));
    for (const pg of pages) part.addPage(pg);
    out.push({ type: "text", text: `«${piece.name}» — ${pagesLabel(piece.pages, src.pages)} (in this order; ${piece.pages.length} page(s)):` });
    out.push({ type: "pdf", base64: Buffer.from(await part.save()).toString("base64") });
  }
  return out;
}

async function readStep(job: Job): Promise<StepResult> {
  const inp = job.input as unknown as ReadInput;
  const pr = (job.progress ?? {}) as ReadProgress;
  const n = inp.chunks.length;
  const i = pr.i ?? 0;

  // «ابحث لي»: the web first (its paragraphs and sources are handed to the writing)
  if (inp.research && pr.research === undefined) {
    const r = await webResearch({
      system: `Search reliable sources (curricula, encyclopedias, universities, official bodies) for what a student at level «${inp.level || "unspecified"}» needs about the topic. Answer in Arabic, factual and well organised.`,
      question: [inp.focus, inp.ask].filter(Boolean).join("\n") || "الموضوع",
    });
    const research = r.paragraphs.map((x) => `${x.text} [sources: ${x.cites.join(", ")}]`).join("\n\n");
    return { done: false, usd: r.usd, stage: "صادق يكتب من البحث", progress: { ...pr, research, sources: r.sources.map((x) => ({ url: x.url, title: x.title })) } };
  }

  const researchPart: StudentPart[] = pr.research ? [{ type: "text", text: `<research>\n${pr.research}\n</research>\nSources (0-based): ${(pr.sources ?? []).map((x, k) => `${k}: ${x.title} ${x.url}`).join(" · ")}` }] : [];

  if (i < n || (n === 0 && !pr.chapters)) {
    const chunk = inp.chunks[i] ?? [];
    const partNote = n > 1 ? (inp.merge ? `This is part ${i + 1} of ${n} of the material. Write NOTES of everything in this part that serves the task (they are joined afterwards into one answer).` : `This is part ${i + 1} of ${n} of the material: write the chapters for THIS part only${i ? " (the earlier parts are already written)" : ""}.`) : "";
    const r = await askJson<Doc>({
      system: `${task(inp)}\n${WRITE_RULES}`,
      parts: [...(await piecesParts(job, chunk)), ...researchPart, { type: "text", text: partNote || "Write the result now." }],
      schema: DOC_SCHEMA,
      maxTokens: OUT_TOKENS,
      effort: "low",
    });
    const chapters = [...(pr.chapters ?? []), ...r.data.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map((b) => ({ ...cleanBlock(b), sources: b.t === "research" ? (b.sources ?? []) : [] })) }))];
    const next: ReadProgress = { ...pr, i: i + 1, chapters, title: pr.title || r.data.title, subtitle: pr.subtitle ?? r.data.subtitle };
    const left = n - (i + 1);
    if (left > 0 || inp.merge) return { done: false, usd: r.usd, stage: left > 0 ? `قريت ${i + 1} من ${n} أجزاء` : "أجمع الجواب", progress: next };
    return { done: true, usd: r.usd, stage: "النتيجة جاهزة", progress: next, result: { doc: { title: next.title, subtitle: next.subtitle ?? "", chapters } } };
  }

  // the parts' notes joined into one answer
  const notes: Doc = { title: pr.title ?? "", subtitle: "", chapters: pr.chapters ?? [] };
  const r = await askJson<Doc>({
    system: `${task(inp)}\n${WRITE_RULES}\nYou are given NOTES taken from every part of the material; write the final result from them.`,
    parts: [{ type: "text", text: `NOTES:\n${JSON.stringify(notes)}` }, ...researchPart],
    schema: DOC_SCHEMA,
    maxTokens: OUT_TOKENS,
    effort: "low",
  });
  const doc: Doc = { title: r.data.title, subtitle: r.data.subtitle, chapters: r.data.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map(cleanBlock) })) };
  return { done: true, usd: r.usd, stage: "النتيجة جاهزة", result: { doc } };
}

const OUT_OF: Record<string, Output["kind"]> = { summary: "summary", explain: "explain", preread: "preread", qa: "summary", answer: "explain", custom: "explain" };

export const talkReadHandler: Handler = {
  label: "قراءة صادق وكتابته",
  step: readStep,
  onSuccess: async (job) => {
    const doc = (job.result as { doc?: Doc } | null)?.doc;
    if (!doc) return;
    const { data: proj } = await sdb().from("student_projects").select("*").eq("id", job.project_id).single();
    const p = proj as Project;
    const inp = job.input as unknown as ReadInput;
    const id = await resultOutput(job.user_id, p, OUT_OF[inp.want] ?? "summary", doc, inp.level || p.level);
    if (doc.title && (p.title === "محادثة جديدة" || p.title === "مادة جديدة")) await touch(p.id, { title: doc.title.slice(0, 200) } as Partial<Project>);
    await changeTalk(job.project_id, (s) => {
      s.step = "done";
      s.outputId = id;
      s.messages.push(sadiq("تفضل 👇 تقدر تسألني عنها أو تطلب تعديل، أو تحولها:", { result: { outputId: id }, options: MAKE_OPTIONS }));
    });
  },
  onFail: async (job, message) => {
    await changeTalk(job.project_id, (s) => {
      s.step = "go";
      s.pending = { action: "read" };
      s.messages.push(sadiq(`${message}\nأعيدها؟`, { options: [{ id: "go", label: "أعد المحاولة" }] }));
    });
  },
};

// ───────────────────────────── PDF / Word (job «talk_file», free) ─────────────────────────────

async function fileStep(job: Job): Promise<StepResult> {
  const o = await getOutput(job.user_id, String(job.input.outputId));
  const doc = o.content as Doc;
  const design = designOf(o);
  const base = `${o.user_id}/${o.project_id}/out/${o.id}/${Date.now()}`;
  if (job.input.format === "docx") {
    const buf = await docDocx(doc, design, { page: "A4" });
    const path = `${base}-document.docx`;
    await putFile(path, buf, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    await saveOutput(o.id, { files: { ...o.files, docx: path } });
  } else {
    // printed as it reads in the chat: its title on top, no cover / contents / chapter labels (the test of 20 Dec 2026)
    const r = await htmlToPdf(docHtml(doc, design, { fontFaces: await fontFacesData(designFonts(design)), page: "A4", compact: true }), { numbered: true });
    const pdf = design.frame !== false ? await framePdf(r.pdf, { color: colorsOf(design, design.main).accent, size: "A4", skipFirst: true }) : r.pdf;
    const path = `${base}-book.pdf`;
    await putFile(path, pdf, "application/pdf");
    await saveOutput(o.id, { files: { ...o.files, pdf: path } });
  }
  return { done: true, stage: "الملف جاهز" };
}

export const talkFileHandler: Handler = {
  label: "ملف من نتيجة المحادثة",
  step: fileStep,
  onSuccess: async (job) => {
    const make = job.input.format === "docx" ? "docx" : "pdf";
    await changeTalk(job.project_id, (s) => {
      s.step = "done";
      s.messages.push(sadiq(make === "pdf" ? "ملف PDF جاهز 📄" : "ملف Word جاهز 📝 (تقدر تعدله)", { made: { make, outputId: String(job.input.outputId) } }));
    });
  },
  onFail: async (job, message) => {
    await changeTalk(job.project_id, (s) => {
      s.step = "done";
      s.messages.push(sadiq(message, { options: MAKE_OPTIONS }));
    });
  },
};

// ───────────────────────────── «شرح بالكود» (job «talk_video») ─────────────────────────────

export const VIDEO_LAYOUTS = ["title", "points", "steps", "compare", "term", "diagram", "question", "end"] as const;
export interface VideoScene {
  layout: (typeof VIDEO_LAYOUTS)[number];
  heading: string;
  items: { title: string; text: string }[];
  say: string;
  /** filled after ElevenLabs read it */
  audio?: string;
  seconds?: number;
}
export interface VideoScript {
  title: string;
  scenes: VideoScene[];
}

/** The spoken text of the whole explainer, at most (ElevenLabs is priced by character). */
const VIDEO_SAY_MAX = 2600;
const DEFAULT_VOICE = "p:JBFqnCBsd6RMkjVDRZzb";

const VIDEO_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    scenes: {
      type: "array",
      items: {
        type: "object",
        properties: {
          layout: { type: "string", enum: [...VIDEO_LAYOUTS] },
          heading: { type: "string" },
          items: { type: "array", items: { type: "object", properties: { title: { type: "string" }, text: { type: "string" } }, required: ["title", "text"], additionalProperties: false } },
          say: { type: "string" },
        },
        required: ["layout", "heading", "items", "say"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "scenes"],
  additionalProperties: false,
};

function videoInput(o: Output, text: string) {
  return { outputId: o.id, voice: DEFAULT_VOICE, extra: text.slice(0, 1000) };
}

/** Claude's writing at Claude's profit, ElevenLabs' voice at the general one (each part priced on its own). */
function videoUsd(o: Output) {
  const chars = JSON.stringify(o.content ?? {}).length;
  return { claude: claudeCeilingUsd(chars + 3000, 8000), image: 0, other: (VIDEO_SAY_MAX / 1000) * ELEVEN_PRICE.v4PerKChars * 1.02 + 0.01 };
}

async function videoStep(job: Job): Promise<StepResult> {
  const pr = (job.progress ?? {}) as { script?: VideoScript };
  if (!pr.script) {
    const o = await getOutput(job.user_id, String(job.input.outputId));
    const r = await askJson<VideoScript>({
      system: `You turn a student's study result into a short EXPLAINER VIDEO drawn in code: 5 to 9 scenes, each one idea, with a narrator who explains it (Arabic, clear, warm, like a good teacher; MSA).
- "say": what the narrator says in the scene: 1–3 short sentences (all scenes together at most ${VIDEO_SAY_MAX - 200} characters). No stage directions, no emojis, no reading of the on-screen text word for word.
- "layout": title (opening: heading = the topic, items empty) · points (2–4 short points) · steps (3–5 ordered steps) · compare (exactly 2 items: two sides, title + short text) · term (one term: heading = the term, one item whose text is its definition) · diagram (3–5 connected ideas: items in the order they connect) · question (a check question: heading = the question, one item whose text is the answer) · end (the one line to remember).
- On-screen text is SHORT: a heading of at most 6 words, each item title at most 4 words and text at most 12 words.
- Start with "title", end with "end". Use only what is in the result.${job.input.extra ? `\nThe student asked: «${String(job.input.extra)}» — follow it.` : ""}`,
      parts: [{ type: "text", text: `RESULT:\n${JSON.stringify(o.content)}` }],
      schema: VIDEO_SCHEMA,
      maxTokens: 8000,
      effort: "low",
    });
    // the spoken text kept within its ceiling (the estimate held for it)
    let left = VIDEO_SAY_MAX;
    const scenes = r.data.scenes.slice(0, 10).map((x) => {
      const say = x.say.slice(0, Math.max(0, left));
      left -= say.length;
      return { ...x, say };
    }).filter((x) => x.say.trim() || x.layout === "title");
    return { done: false, usd: r.usd, stage: `كتبت ${scenes.length} مشاهد، أسجل الصوت`, progress: { script: { title: r.data.title, scenes } } };
  }
  const script = pr.script;
  const k = script.scenes.findIndex((x) => x.say.trim() && !x.audio);
  if (k >= 0) {
    const voice = await resolveVoice(job.user_id, String(job.input.voice ?? DEFAULT_VOICE));
    if (!voice.ok) throw new UserError(voice.reason, 400);
    const scene = script.scenes[k];
    const mp3 = await elevenSpeech({ voiceId: voice.voiceId, text: scene.say, model: "eleven_v4", languageCode: "ar" });
    const check = checkMp3(mp3);
    if (!check.ok) throw new Error("scene audio failed the MP3 check");
    const path = `${job.user_id}/${job.project_id}/video/${job.id}/scene-${k + 1}.mp3`;
    await putFile(path, mp3, "audio/mpeg");
    const scenes = script.scenes.map((x, j) => (j === k ? { ...x, audio: path, seconds: check.seconds } : x));
    const done = scenes.filter((x) => x.audio).length;
    const all = scenes.filter((x) => x.say.trim()).length;
    return { done: false, usd: (scene.say.length / 1000) * ELEVEN_PRICE.v4PerKChars, stage: `أسجل صوت المشهد ${done} من ${all}`, progress: { script: { ...script, scenes } } };
  }
  return { done: true, stage: "الفيديو جاهز للرسم", result: { script } };
}

export const talkVideoHandler: Handler = {
  label: "فيديو الشرح بالكود",
  step: videoStep,
  onSuccess: async (job) => {
    await changeTalk(job.project_id, (s) => {
      s.step = "done";
      s.messages.push(sadiq("فيديو الشرح جاهز 🎬 شغله هنا، ونزله MP4 من الزر تحته (ينرسم بالكود في جهازك، ما يكلف شي زيادة).", { made: { make: "video", jobId: job.id } }));
    });
  },
  onFail: async (job, message) => {
    await changeTalk(job.project_id, (s) => {
      s.step = "done";
      s.messages.push(sadiq(message, { options: MAKE_OPTIONS }));
    });
  },
};

/** The explainer's scenes with links to their voice (for the page to draw and export). */
export async function talkVideo(userId: string, p: Project, jobId: string) {
  const { data } = await sdb().from("student_jobs").select("user_id,project_id,kind,status,result").eq("id", jobId).maybeSingle();
  if (!data || data.user_id !== userId || data.project_id !== p.id || data.kind !== "talk_video" || data.status !== "succeeded") throw new UserError("ما لقينا الفيديو.", 404);
  const script = (data.result as { script?: VideoScript } | null)?.script;
  if (!script) throw new UserError("ما لقينا الفيديو.", 404);
  const scenes = await Promise.all(script.scenes.map(async (x) => ({ ...x, audio: x.audio ? await signFile(x.audio, 3600) : null })));
  return { title: script.title, scenes };
}

/** How many pages a talk will read (for the page's own hints). */
export const talkPages = (s: TalkState, srcs: TalkSource[]) => srcs.filter((x) => x.kind === "pdf").reduce((n, x) => n + pagesCount(s.pages[x.id], x.pages), 0);
