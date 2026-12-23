// «الطالب الذكي» · the conversation (config/jawad/student-talk.ts). Server only.
//
// The free questions are answered by the site (`advance`, no model). The paid steps run as the branch's ordinary
// resumable jobs (jobs.ts: quote → hold → settle → refund on failure):
//   • talk_read  — reads ONLY the pages / files the student chose and writes the result into the chat. The result is
//                  a written output of the project (its content the document), so everything the branch makes from a
//                  document works on it.
//   • talk_quiz  — «اختبرني»: a test from the result, from the pages sent, or on a topic alone (easy / medium / hard),
//                  answered in the chat; the choices are marked by the site itself, free (quiz.ts).
//   • talk_file  — the result as a PDF or an editable Word file, or the test's sheets (no model: printed; free).
//   • talk_video — «شرح بالكود»: صادق writes the scenes of an explainer and ElevenLabs reads each one; the page draws
//                  the scenes in code (Remotion) on the voice and exports the MP4 in the browser.
// «صديق المذاكرة» is a reply of صادق (`reply`): he sees the page just photographed, the result and the last test, says
// whether what the student explained is right, corrects a solution typed or photographed, and draws. What a reply costs is
// shown once before the first one. A code («عندي كود») is entered in the chat too, and its free limit pays first (gift.ts).
// Slides, a recording, a mind map and a leaflet are the branch's own outputs, made from the result: the result
// becomes the material (one segment per chapter) and the output goes its usual way, each paid step priced first.

import { PDFDocument } from "pdf-lib";
import { UserError } from "@/lib/api";
import { studentFreeFor } from "@/lib/access";
import { claudeFor } from "@/lib/access-perks";
import { robotTurn } from "@/lib/claude-run";
import { coinsRequired, loadPricing, priceOf } from "@/lib/coins";
import { redeemCode } from "@/lib/redeem-code";
import { claudeModelOf, typicalReplyUsd } from "@config/claude-models";
import { ELEVEN_PRICE } from "@config/jawad/generators";
import { defaultDesign, OUTPUT_KINDS, PURPOSES, STUDENT } from "@config/jawad/student";
import {
  advance,
  afterOptions,
  askCode,
  askedOptions,
  askLang,
  bestOption,
  buddyOptions,
  checkOptions,
  diffName,
  doneLabel,
  doneMove,
  focusTitle,
  FOCUS_NOTE,
  GIFT_OPTION,
  goLine,
  harderThan,
  isGo,
  langLine,
  looksLikeCode,
  matchOption,
  moveOn,
  pagesCount,
  pagesLabel,
  parsePages,
  pictureOptions,
  QUIZ_COUNT,
  readTalk,
  readTestAsk,
  sadiq,
  SHEET_OPTION,
  speechCode,
  TALK_DIFFS,
  TALK_MAKES,
  TALK_WANTS,
  userMsg,
  working,
  type MakeId,
  type TalkCheck,
  type TalkDrawing,
  type TalkOption,
  type TalkPending,
  type TalkSource,
  type TalkState,
} from "@config/jawad/student-talk";
import { methodLine, studyAudience } from "@config/jawad/study-methods";
import { elevenSpeech } from "@/lib/jawad/server/providers/elevenlabs";
import { robotSub } from "@/lib/jawad/server/subscriptions";
import { resolveVoice } from "@/lib/jawad/server/voices";
import { checkMp3 } from "./audio";
import { askJson, claudeCeilingUsd, studentModel, webResearch, type StudentPart } from "./claude";
import { addVersion, getFile, getOutput, putFile, saveOutput, sdb, signFile, sources, touch, type Output, type Project } from "./db";
import { autoSettings } from "./defaults";
import { cleanDrawing, DRAWING_GUIDE, DRAWING_SCHEMA } from "./drawing";
import { giftFor, type StudentGift } from "./gift";
import type { Handler, Job, StepResult } from "./jobs";
import { docText, emptyImage, type Block, type Chapter, type Doc, type DocPlan, type Question } from "./model";
import { BLOCK_GUIDE, BLOCK_SCHEMA, designOf } from "./outputs";
import { docDocx } from "./render/docx";
import { designFonts, fontFacesData, htmlToPdf } from "./render/server";
import { quizHtml } from "./render/html";
import { POSTER, posterHtml } from "./render/poster";
import { checkOf, cleanQuestions, isChoice, LETTERS, markChoices, readAnswers, trustMarks } from "./quiz";
import { researchCeiling } from "./research";

type User = { id: string; email?: string | null; team?: Parameters<typeof robotTurn>[0]["team"] };
type Body = Record<string, unknown>;
/** actions.ts `paid`: a quote first (nothing runs), the job once confirmed; a free step starts at once. */
export type PaidFn = (user: User, b: Body, o: { projectId: string; outputId?: string; kind: string; usd: number | { claude: number; image: number; other: number }; input?: Record<string, unknown>; stage?: string }) => Promise<Quoted>;
/** `gift`: a code's free limit covers this price (what is left of it before the step). */
type Quoted = { quote?: number; balance?: number | null; gift?: { left: number; until: string | null }; job?: { id: string } };
type Act = (body: Body) => Promise<unknown>;

// ───────────────────────────── the state ─────────────────────────────

export const talkOf = (p: Project) => readTalk((p as { chat?: unknown }).chat);

export async function saveTalk(projectId: string, s: TalkState) {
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

type Srcs = Awaited<ReturnType<typeof talkSources>>;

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

/** The material cut into calls, in the student's order, with only the chosen pages (of the files the work is on now). */
function chunksOf(s: TalkState, srcs: Srcs): Piece[][] {
  const pieces: Piece[] = [];
  for (const x of working(s, srcs).sort((a, b) => a.ord - b.ord)) {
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

/** What the next paid step reads: the latest result itself («أبسط», «بلغة ثانية», «اختبرني»), or the files. */
async function materialOf(userId: string, s: TalkState, srcs: Srcs): Promise<Piece[][]> {
  if (s.from !== "result" || !s.outputId) return chunksOf(s, srcs);
  const o = await getOutput(userId, s.outputId);
  return [[{ kind: "text", name: o.title, text: docText(o.content as Doc) }]];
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
  if (searches(s)) usd += researchCeiling() + claudeCeilingUsd(40_000, OUT_TOKENS);
  return usd;
}
/** «ابحث لي»: the web is searched for the first writing, never again for a new form of what was written. */
const searches = (s: TalkState) => s.source === "research" && s.from !== "result" && !s.take.length;

/** «ركّز على هذي قبل الاختبار» comes with every summary, and with anything written for an exam. */
const marksExam = (s: TalkState) => s.want === "summary" || (s.purpose === "exam" && s.want !== "answer" && s.want !== "custom");

function readInput(s: TalkState, chunks: Piece[][]) {
  return { chunks, want: s.want, ask: s.ask, focus: s.focus, purpose: s.purpose, purposeNote: s.purposeNote, level: s.level, research: searches(s), merge: needsMerge(s, chunks.length), lang: s.lang, marks: marksExam(s), draw: s.want === "explain" };
}

// ───────────────────────────── the student says something ─────────────────────────────

const MATERIAL_WORDS = /صفح|من\s*\d|من\s*[٠-٩]|الفصل|الدرس|الوحدة/;
const GO_OPTIONS: TalkOption[] = [{ id: "go", label: "ابدأ" }];

/** The conversation is open (a result, a test, or «صديق المذاكرة»): an offer not taken leaves it as it was. */
const isOpen = (s: TalkState) => Boolean(s.outputId || s.quizId || s.buddy || s.open);

/**
 * `{ action: "talk", text?, pick?, event?, answers?, key }`: one message of the student (or a button pressed, or
 * «material»: a file / text / transcript just arrived, or the answers of a test). Returns the talk; paid steps answer
 * with their price first.
 */
export async function talkAction(user: User, p: Project, b: Body, paid: PaidFn, act: Act) {
  // only a material made as a conversation talks (an older one keeps its step pages)
  const s0 = talkOf(p);
  if (!s0) throw new UserError("هذه المادة على الصفحات القديمة، ابدأ محادثة جديدة من صفحة «الطالب الذكي».", 400);
  const srcs = await talkSources(p.id);
  const text = String(b.text ?? "").replace(/\r\n?/g, "\n").slice(0, 60_000).trim();
  const pick = typeof b.pick === "string" ? b.pick.slice(0, 40) : undefined;
  const event = b.event === "material" ? ("material" as const) : undefined;
  const answers = b.answers && typeof b.answers === "object" ? (b.answers as Record<string, unknown>) : null;
  if (!text && !pick && !event && !answers) throw new UserError("اكتب رسالتك.");
  const key = typeof b.key === "string" ? b.key : undefined;

  // something is being made: wait for it (a material event still moves a link's transcript on)
  if (s0.step === "working" && !event) throw new UserError("صادق يشتغل على طلبك، انتظر يخلص.", 409);

  let s: TalkState = { ...s0, messages: [...s0.messages] };

  // «عندي كود هدية», or the code itself, at any point: what was being asked waits for it
  if (s.step !== "gift" && s.step !== "purpose" && (pick === GIFT_OPTION.id || (!pick && bestOption(text, [GIFT_OPTION], undefined, true)))) {
    s.messages.push(userMsg(text || doneLabel(GIFT_OPTION.id)), askCode());
    s.back = s.step;
    s.step = "gift";
    await saveTalk(p.id, s);
    return { talk: s };
  }
  if (!pick && s.step !== "gift" && s.step !== "pages" && looksLikeCode(text)) {
    s.messages.push(userMsg(text));
    return enterCode(user, p, s, text);
  }

  // «ابدأ» (pressed or typed) agrees to the price shown last
  if (s.pending && s.step !== "gift" && (pick === "go" || (text && isGo(text)))) {
    s.messages.push(userMsg(text || "ابدأ"));
    return start(user, p, s, s.pending, srcs, paid, act, { confirm: true, key, gift: s.pending.gift === true });
  }
  // anything else said moves on: the price shown is dropped (it waits while a code is being entered)
  if (s.step !== "gift" && !event) s.pending = null;

  if (s.step === "go") {
    // a new wording of the request before agreeing to its price
    let say = "";
    if (text || pick) {
      s.messages.push(userMsg(text || (pick === "go" ? "كمل" : pick) || ""));
      if (text && s.mode === "test") {
        const t = readTestAsk(text);
        if (t.diff) s.diff = t.diff;
        if (t.count) s.count = t.count;
        if (t.topic && !working(s, srcs).length) s.focus = t.topic;
      } else if (text && s.mode === "buddy") say = text;
      else if (text) {
        const w = matchOption(text, TALK_WANTS.map((x) => ({ id: x.id, label: x.label })));
        s.want = w && text.length < 30 ? (w as TalkState["want"]) : s.purpose === "ask" ? "answer" : "custom";
        s.ask = w && text.length < 30 ? "" : text.slice(0, 3000);
      }
    }
    return offer(user, p, s, srcs, paid, {}, say);
  }

  if (s.step === "done" && event) {
    // a page photographed in the middle of the talk: what to do with it is asked (nothing new = nothing said)
    const r = advance(s, { event }, srcs).state;
    if (r.messages.length === s.messages.length && r.take.join() === s.take.join()) return { talk: s0 };
    r.pending = null;
    if (r.step === "go") return offer(user, p, r, srcs, paid);
    await saveTalk(p.id, r);
    return { talk: r };
  }
  if (s.step === "done") return converse(user, p, s, srcs, { text, pick, answers }, paid);

  // the free path (no model)
  const r = advance(s, { text, pick, event }, srcs);
  s = r.state;
  if (r.code) return enterCode(user, p, s, r.code);
  if (r.pasted) {
    await sdb().from("student_sources").insert({ project_id: p.id, user_id: user.id, ord: srcs.length, kind: "text", name: "نص ملصوق", body: r.pasted, mime: "text/plain", bytes: Buffer.byteLength(r.pasted), pages: 1, status: "ready" });
    const after = await talkSources(p.id);
    s = advance(s, { event: "material" }, after).state;
    if (s.step === "go") return offer(user, p, s, after, paid);
  }
  if (r.link) return offerLink(user, p, s, r.link, act);
  if (r.find) return offerFind(user, p, s, r.find, srcs, paid);
  if (s.step === "go") return offer(user, p, s, srcs, paid);
  await saveTalk(p.id, s);
  return { talk: s };
}

/** What the path led to: a written result, a test, or studying together (each says its price first). */
function offer(user: User, p: Project, s: TalkState, srcs: Srcs, paid: PaidFn, b: Body = {}, say = "") {
  if (s.mode === "test") return offerQuiz(user, p, s, srcs, paid, b);
  if (s.mode === "buddy") return offerBuddy(user, p, s, srcs, paid, say);
  return offerRead(user, p, s, srcs, paid, b);
}

/**
 * A paid step: its price with «ابدأ», or the step itself once agreed to (or when nothing is charged). Asked again with a
 * price after it was agreed to, the code's free limit no longer covers it: the new price is said, nothing ran.
 */
async function priced(p: Project, s: TalkState, r: Quoted, pending: TalkPending, o: { line: string; what: string; working: string; after?: "material"; again?: boolean }) {
  if (r.job) {
    s.pending = null;
    return started(p, s, r.job.id, o.working, o.after);
  }
  s.pending = { ...pending, ...(r.gift ? { gift: true } : {}) };
  s.messages.push(sadiq(o.again ? `خلص حدك المجاني قبل هذي الخطوة، وهذا سعرها من رصيدك.\n${o.line}` : o.line, { quote: { coins: r.quote ?? 0, what: o.what, ...(r.gift ? { gift: { left: r.gift.left } } : {}) }, options: GO_OPTIONS }));
  await saveTalk(p.id, s);
  return { talk: s, quote: r.quote, balance: r.balance };
}

/** The reading's price (or the reading itself, when nothing is charged or it was agreed to). */
async function offerRead(user: User, p: Project, s: TalkState, srcs: Srcs, paid: PaidFn, b: Body = {}, before = "") {
  const chunks = await materialOf(user.id, s, srcs);
  // a quick question with no file is answered from what صادق knows (the cheapest answer)
  if (!chunks.length && s.source !== "research" && s.purpose !== "ask") {
    s.step = isOpen(s) ? "done" : "source";
    s.messages.push(sadiq("ما عندي مادة أقرا منها. ارفع ملفك أو الصق النص، أو اختر «ابحث لي».", { options: [{ id: "files", label: "📎 أرفع ملف أو صور" }, { id: "research", label: "🔎 ابحث لي" }] }));
    await saveTalk(p.id, s);
    return { talk: s };
  }
  s.step = isOpen(s) ? "done" : "go";
  const r = await paid(user, b, { projectId: p.id, kind: "talk_read", usd: readUsd(s, chunks), input: readInput(s, chunks), stage: "صادق يقرا ويكتب" });
  return priced(p, s, r, { action: "read" }, { line: `${before}${goLine(s, srcs)}`, what: "القراءة والكتابة", working: "أقرا الحين وأكتب لك… ⏳", again: b.gift === true });
}

// ───────────────────────────── «عندي كود» ─────────────────────────────

/** A code entered in the chat, by the site's own rules (lib/redeem-code): what it gave, then what was being asked. */
async function enterCode(user: User, p: Project, s: TalkState, code: string) {
  const waiting = askedOptions(s);
  const asking = s.step === "gift";
  try {
    const r = await redeemCode(user, code);
    s.step = asking ? s.back || "purpose" : s.step;
    s.back = "";
    s.messages.push(sadiq([r.first === false ? "هذا الكود مفعّل عندك من قبل 👌" : "تم، الكود اشتغل 🎁", ...(r.welcome ?? ["انفتح لك الموقع كله."]), "نكمّل 👇"].join("\n"), { options: waiting }));
  } catch (e) {
    if (!(e instanceof UserError)) throw e;
    s.messages.push(sadiq(asking ? `${e.message}\nتأكد من الكود واكتبه مرة ثانية، أو كمّل بدونه.` : e.message, { options: asking ? [{ id: "skip", label: "كمّل بدون كود" }] : waiting }));
  }
  await saveTalk(p.id, s);
  return { talk: s };
}

// ───────────────────────────── the open conversation ─────────────────────────────

async function converse(user: User, p: Project, s: TalkState, srcs: Srcs, input: { text: string; pick?: string; answers: Record<string, unknown> | null }, paid: PaidFn) {
  const { text, pick } = input;
  const ready = srcs.filter((x) => x.status === "ready");
  // the page on the table is known now: the next one that arrives is a new page
  s.used = [...new Set([...s.used, ...s.take])];

  // a test's answers: from its card, or typed («١ أ، ٢ صح»)
  if (s.quizId && (input.answers || (text && /\d|[٠-٩]/.test(text)))) {
    const o = await getOutput(user.id, s.quizId).catch(() => null);
    const qs = questionsOf(o);
    const given = input.answers ? cleanAnswers(input.answers, qs) : readAnswers(text, qs);
    if (o && Object.keys(given).length) {
      s.messages.push(userMsg(text || `إجاباتي: ${answersLine(qs, given)}`));
      return grade(user, p, s, o, given);
    }
  }
  if (input.answers) throw new UserError("جاوب على سؤال واحد على الأقل.");

  const move = doneMove(s, { text, pick });
  const said = () => s.messages.push(userMsg(text || doneLabel(pick)));

  // more pages named («زيد من صفحة ٣١ إلى ٤٥»): a new reading of those pages
  const pdf = !pick && (move.do === "say" || move.do === "read") && MATERIAL_WORDS.test(text) ? ready.find((x) => x.kind === "pdf" && (!s.take.length || s.take.includes(x.id))) : undefined;
  const more = pdf ? parsePages(text, pdf.pages) : null;
  if (pdf && more) {
    said();
    s.pages = { ...s.pages, [pdf.id]: more };
    for (const x of srcs) if (x.id !== pdf.id && x.kind === "pdf") s.pages[x.id] = s.pages[x.id] ?? "all";
    s.from = "";
    s.want = move.do === "read" ? move.want : "custom";
    s.ask = text.slice(0, 3000);
    return offerRead(user, p, s, srcs, paid);
  }

  // what the next step works on: the page just sent, else the result, else everything sent
  const from: TalkState["from"] = !s.take.length && s.outputId ? "result" : "";
  switch (move.do) {
    case "make":
      said();
      return offerMake(user, p, s, move.make, text, paid);
    case "sheet":
      said();
      return makeSheet(user, p, s, paid);
    case "read": {
      said();
      if (!from && !ready.length) return tell(p, s, "ما عندي مادة أشتغل عليها للحين. صوّر صفحتك أو ارفعها من 📎، أو اسألني على طول.");
      s.from = from;
      s.mode = "";
      s.want = move.want;
      s.ask = text.split(/\s+/).length > 4 ? text.slice(0, 3000) : "";
      if (move.lang) s.lang = move.lang;
      return offerRead(user, p, s, srcs, paid);
    }
    case "lang":
      said();
      if (!from && !ready.length) return tell(p, s, "ما عندي شي أترجمه للحين. صوّر صفحتك أو ارفعها من 📎.");
      Object.assign(s, { from, mode: "", want: "explain", ask: "", back: "done", step: "lang" });
      s.messages.push(askLang());
      await saveTalk(p.id, s);
      return { talk: s };
    case "quiz": {
      said();
      const again = move.weak || move.harder;
      Object.assign(s, {
        from: move.topic && !s.take.length ? "" : from,
        mode: "test",
        back: "done",
        count: move.count,
        diff: move.harder ? harderThan(s.diff) : move.weak ? s.diff || "medium" : move.diff,
        focus: again ? s.focus : move.topic,
      });
      if (!move.weak) s.weak = "";
      moveOn(s, srcs);
      if (s.step === "go") return offerQuiz(user, p, s, srcs, paid);
      await saveTalk(p.id, s);
      return { talk: s };
    }
    case "buddy":
      said();
      return offerBuddy(user, p, s, srcs, paid);
    case "mine":
      said();
      return tell(p, s, "تفضل، اشرحها لي بكلامك كأني ما أعرف عنها شي (اكتبها أو سجّلها بصوتك 🎤)، واختمها بـ «عدل؟». بقول لك وين الصح، ووين الناقص.");
    case "page":
      said();
      return tell(p, s, "صوّرها أو ارفعها من 📎 تحت، وأسألك وش تبي أسوي فيها.");
    case "gift":
      return { talk: s };
    case "say":
      if (!move.text) return { talk: s };
      s.messages.push(userMsg(text || doneLabel(pick) || move.text));
      return answerOrAsk(user, p, s, srcs, move.text);
  }
}

/** Everything sent so far: what arrives after it is new (a page to ask about, a solution to correct). */
const readyIds = (srcs: Srcs) => srcs.filter((x) => x.status === "ready").map((x) => x.id);

/** A free line of the site's own. */
async function tell(p: Project, s: TalkState, line: string, options?: TalkOption[]) {
  s.messages.push(sadiq(line, options ? { options } : {}));
  await saveTalk(p.id, s);
  return { talk: s };
}

// ───────────────────────────── what a reply costs, agreed to once ─────────────────────────────

/** About one reply (0: nothing is charged, a robots plan running included), and the code's free limit when it covers it. */
export async function replyPrice(user: User): Promise<{ coins: number; gift: StudentGift | null }> {
  if ((await studentFreeFor(user.email)) || !(await coinsRequired())) return { coins: 0, gift: null };
  const plan = user.team ? null : await robotSub(user.id, claudeModelOf(await claudeFor(user.email, STUDENT.model)).key).catch(() => null);
  if (plan) return { coins: 0, gift: null };
  await loadPricing();
  const coins = priceOf(typicalReplyUsd(studentModel()), "claude");
  return { coins, gift: await giftFor(user, coins) };
}
type ReplyPrice = Awaited<ReturnType<typeof replyPrice>>;
/** Free, or the price of a reply was agreed to (and, when a free limit was to pay it, the limit still does). */
const mayReply = (s: TalkState, price: ReplyPrice) => !price.coins || (s.buddy && (!s.gifted || Boolean(price.gift)));

/** Something said to صادق: answered at once, or (the first time) after the price of a reply is agreed to. */
async function answerOrAsk(user: User, p: Project, s: TalkState, srcs: Srcs, say: string) {
  const price = await replyPrice(user);
  if (mayReply(s, price)) return reply(user, p, s, srcs, say, price);
  return askReplyPrice(p, s, price, { action: "buddy", say }, s.buddy ? "خلص حدك المجاني. نكمل من رصيدك؟ كل رد مني سعره تقريبًا:" : "أجاوبك وأصحح لك هنا في المحادثة. كل رد مني سعره تقريبًا:");
}

async function askReplyPrice(p: Project, s: TalkState, price: ReplyPrice, pending: TalkPending, line: string) {
  s.pending = { ...pending, ...(price.gift ? { gift: true } : {}) };
  s.messages.push(sadiq(line, { quote: { coins: price.coins, what: "الرد تقريبًا", ...(price.gift ? { gift: { left: price.gift.left } } : {}) }, options: GO_OPTIONS }));
  await saveTalk(p.id, s);
  return { talk: s, quote: price.coins };
}

/** Pages, pictures and characters a reply can carry with it; more than this is read once first (its own price). */
const TURN_PAGES = 4;
const TURN_IMAGES = 6;
const TURN_CHARS = 12_000;
function tooLong(s: TalkState, srcs: Srcs) {
  const w = working(s, srcs);
  return (
    w.filter((x) => x.kind === "pdf").reduce((n, x) => n + pagesCount(s.pages[x.id], x.pages), 0) > TURN_PAGES ||
    w.filter((x) => x.kind === "image").length > TURN_IMAGES ||
    w.reduce((n, x) => n + (x.kind === "text" ? (x.body?.length ?? 0) : 0), 0) > TURN_CHARS
  );
}

const BUDDY_HOW = "نذاكر سوا 🤝\n• صوّر الصفحة من 📎 وقول «اشرح لي هذي».\n• أو اشرحها لي أنت، كتابة أو بصوتك 🎤، وقول «عدل؟» وأقول لك وين الصح ووين الناقص.\n• أسوي لك اختبار، وترسل حلك مكتوب أو مصوّر وأصححه: نقاط ضعفك وقوتك، وليش الجواب الصح صح.";

/** «صديق المذاكرة»: a long material is read once first; then what a reply costs is shown, and the talk is open. */
async function offerBuddy(user: User, p: Project, s: TalkState, srcs: Srcs, paid: PaidFn, say = "") {
  if (!s.outputId && !say && tooLong(s, srcs)) {
    s.want = "summary";
    return offerRead(user, p, s, srcs, paid, {}, "مادتك طويلة، فأقراها مرة وحدة أول، وبعدها نذاكر منها براحتنا.\n");
  }
  const price = await replyPrice(user);
  if (mayReply(s, price)) return openBuddy(user, p, s, srcs, say, price);
  s.step = isOpen(s) ? "done" : "go";
  return askReplyPrice(p, s, price, { action: "buddy", ...(say ? { say } : {}) }, say ? "أجاوبك هنا في المحادثة. كل رد مني سعره تقريبًا:" : `${BUDDY_HOW}\nكل رد مني سعره تقريبًا:`);
}

/** The price agreed to: the talk is open, and what the student already said is answered. */
async function openBuddy(user: User, p: Project, s: TalkState, srcs: Srcs, say: string, price: ReplyPrice) {
  Object.assign(s, { buddy: true, gifted: Boolean(price.gift), step: "done", mode: "", back: "", used: readyIds(srcs) });
  if (say) return reply(user, p, s, srcs, say, price);
  const pictures = !s.outputId && working(s, srcs).some((x) => x.kind !== "text");
  if (pictures && !s.take.length) s.take = working(s, srcs).map((x) => x.id);
  // (the price message already said how it goes: only the start is said again)
  const how = s.messages.some((m) => m.text.startsWith(BUDDY_HOW)) ? "يلا نبدأ 🤝" : BUDDY_HOW;
  return tell(p, s, pictures ? `${how}\nصفحتك عندي، وش أسوي فيها؟` : how, pictures ? pictureOptions() : buddyOptions());
}

// ───────────────────────────── «دوّره أنت»: the topic looked for in the file (job «talk_find») ─────────────────────────────

/** A look through the whole file is a short answer per 40 pages: the pages read once, a few numbers written. */
const FIND_OUT_TOKENS = 1200;

function findJob(s: TalkState, sourceId: string, srcs: Srcs) {
  const src = srcs.find((x) => x.id === sourceId && x.kind === "pdf" && x.status === "ready");
  if (!src) return null;
  const chunks: Piece[][] = [];
  for (let i = 1; i <= src.pages; i += PAGES_PER_CALL) chunks.push([{ kind: "pdf", sourceId: src.id, name: src.name, pages: range1(i, Math.min(src.pages, i + PAGES_PER_CALL - 1)) }]);
  const usd = chunks.reduce((n, c) => n + claudeCeilingUsd(3000, FIND_OUT_TOKENS, (c[0] as { pages: number[] }).pages.length * TOKENS_PER_PAGE), 0);
  return { usd, input: { sourceId: src.id, name: src.name, total: src.pages, topic: s.focus, chunks } };
}
const range1 = (a: number, b: number) => Array.from({ length: b - a + 1 }, (_, k) => a + k);

async function offerFind(user: User, p: Project, s: TalkState, sourceId: string, srcs: Srcs, paid: PaidFn, b: Body = {}) {
  const f = findJob(s, sourceId, srcs);
  if (!f) {
    if (b.confirm) throw new UserError("ما لقيت الملف. ارفعه مرة ثانية.");
    await saveTalk(p.id, s);
    return { talk: s };
  }
  const r = await paid(user, b, { projectId: p.id, kind: "talk_find", usd: f.usd, input: f.input, stage: "صادق يدور الموضوع في الملف" });
  return priced(p, s, r, { action: "find", sourceId }, {
    line: `أتصفح «${f.input.name}» كله (${f.input.total} صفحة) وألقى صفحات الموضوع، وبعدها أعطيك سعر قراءتها. وتذكير: لو تكتب أرقام الصفحات بنفسك يكون أرخص وأسرع.`,
    what: "الدوران في الملف",
    working: `أدوّر «${s.focus.split("\n").pop()?.slice(0, 60) ?? ""}» في الملف… 🔎`,
    again: b.gift === true,
  });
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
    parts: [...(await piecesParts(job.project_id, chunk)), { type: "text", text: `The topic: «${inp.topic}»` }],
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

async function offerLink(user: User, p: Project, s: TalkState, url: string, act: Act, b: Body = {}) {
  const r = (await act({ action: "media_transcribe", url, ...b })) as Quoted;
  return priced(p, s, r, { action: "link", url }, { line: "أكتب كلام الفيديو أول (التفريغ)، وبعدها أشتغل عليه. السعر حسب طول المقطع (يرجع لك الفرق إذا كان أقصر).", what: "تفريغ الفيديو", working: "أكتب كلام الفيديو الحين… ⏳", after: "material", again: b.gift === true });
}

/** A paid step the student agreed to (`b`: confirm, the key, and whether a free limit was said to pay it). */
async function start(user: User, p: Project, s: TalkState, pending: TalkPending, srcs: Srcs, paid: PaidFn, act: Act, b: Body) {
  s.pending = null;
  switch (pending.action) {
    case "link":
      return offerLink(user, p, s, pending.url, act, b);
    case "find":
      return offerFind(user, p, s, pending.sourceId, srcs, paid, b);
    case "make":
      return offerMake(user, p, s, pending.make, pending.text ?? "", paid, b);
    case "quiz":
      return offerQuiz(user, p, s, srcs, paid, b);
    case "read":
      return offerRead(user, p, s, srcs, paid, b);
    case "buddy":
    case "grade": {
      // agreed to what a reply costs; when a free limit was to pay it and is gone meanwhile, the price is said again
      const price = await replyPrice(user);
      if (b.gift === true && price.coins && !price.gift) return askReplyPrice(p, s, price, { ...pending, gift: undefined }, "خلص حدك المجاني. نكمل من رصيدك؟ كل رد مني سعره تقريبًا:");
      if (pending.action === "buddy") return openBuddy(user, p, s, srcs, pending.say ?? "", price);
      Object.assign(s, { buddy: true, gifted: Boolean(price.gift), step: "done" });
      return grade(user, p, s, await getOutput(user.id, pending.outputId), pending.answers);
    }
  }
}

async function started(p: Project, s: TalkState, jobId: string, line: string, after?: "material") {
  // a transcript: the talk waits for the material (the page sends «material» when the job is done)
  s.step = after === "material" ? "material" : "working";
  s.messages.push(sadiq(line, { jobId }));
  await saveTalk(p.id, s);
  return { talk: s };
}

// ───────────────────────────── made from the result ─────────────────────────────

const MAKE_OUTPUT: Partial<Record<MakeId, Output["kind"]>> = { slides: "slides", audio: "audio", mindmap: "mindmap", brochure: "brochure" };

async function offerMake(user: User, p: Project, s: TalkState, make: MakeId, text: string, paid: PaidFn, b: Body = {}) {
  if (!s.outputId) return tell(p, s, "ما عندي نتيجة أحولها للحين. قول لي «لخصها» أو «اشرحها أبسط» وأكتبها أول، وبعدها أحولها لك.");
  const o = await getOutput(user.id, s.outputId);
  if (make === "video") {
    const r = await paid(user, b, { projectId: p.id, kind: "talk_video", usd: videoUsd(o), input: videoInput(o, text, s.lang), stage: "صادق يكتب مشاهد الشرح ويسجل الصوت" });
    return priced(p, s, r, { action: "make", make, ...(text ? { text: text.slice(0, 1000) } : {}) }, {
      line: "أكتب مشاهد شرح قصير من النتيجة، وأسجل صوته بـ ElevenLabs، وترسمه الصفحة بالكود فيديو تنزله MP4.",
      what: "فيديو الشرح بالكود",
      working: "أكتب مشاهد الشرح وأسجل الصوت… 🎬",
      again: b.gift === true,
    });
  }
  if (make === "pdf" || make === "docx") {
    const r = await paid(user, {}, { projectId: p.id, outputId: o.id, kind: "talk_file", usd: 0, input: { outputId: o.id, format: make }, stage: make === "pdf" ? "تجهيز ملف PDF" : "تجهيز ملف Word" });
    if (!r.job) throw new UserError("ما بدأ التجهيز. جرّب مرة ثانية.");
    return started(p, s, r.job.id, make === "pdf" ? "أجهز ملف PDF… 📄" : "أجهز ملف Word… 📝");
  }
  // one of the branch's outputs, made from the result (its steps priced as they come)
  const kind = MAKE_OUTPUT[make];
  if (!kind) throw new UserError("طلب غير معروف.");
  await resultAsMaterial(p, o, s);
  const { data: existing } = await sdb().from("student_outputs").select("id").eq("project_id", p.id);
  const extra = text && !TALK_MAKES.some((m) => m.label.includes(text)) ? text.slice(0, 2000) : "";
  const settings: Record<string, unknown> = { ...autoSettings(kind, s.level || p.level), ...(extra ? { extra } : {}), fromTalk: true };
  // read in the result's own language
  if (kind === "audio") Object.assign(settings, { source: "text", ...(s.lang ? { lang: s.lang } : {}) });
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

// ───────────────────────────── a reply of صادق: «صديق المذاكرة» ─────────────────────────────

const strs = { type: "array", items: { type: "string" } };
const MARK = { type: "string", enum: ["right", "partly", "wrong"] };
const TURN_FIELDS = {
  reply: { type: "string" },
  verdict: { type: "string", enum: ["none", "right", "partly", "wrong"] },
  of_test: { type: "boolean" },
  check: {
    type: "array",
    items: {
      type: "object",
      properties: { n: { type: "integer" }, question: { type: "string" }, yours: { type: "string" }, mark: MARK, correct: { type: "string" }, why: { type: "string" } },
      required: ["n", "question", "yours", "mark", "correct", "why"],
      additionalProperties: false,
    },
  },
  strong: strs,
  weak: strs,
  drawing: DRAWING_SCHEMA,
};
const CHAPTERS_SCHEMA = { type: "array", items: { type: "object", properties: { title: { type: "string" }, blocks: { type: "array", items: BLOCK_SCHEMA } }, required: ["title", "blocks"], additionalProperties: false } };
const REWRITE_FIELDS = { rewrite: { type: "boolean" }, title: { type: "string" }, subtitle: { type: "string" }, chapters: CHAPTERS_SCHEMA };
export const turnSchema = (withDoc: boolean) => {
  const properties = { ...TURN_FIELDS, ...(withDoc ? REWRITE_FIELDS : {}) };
  return { type: "object", properties, required: Object.keys(properties), additionalProperties: false };
};

export interface Turn {
  reply: string;
  verdict: "none" | "right" | "partly" | "wrong";
  of_test: boolean;
  check: TalkCheck["items"];
  strong: string[];
  weak: string[];
  drawing: TalkDrawing;
  rewrite?: boolean;
  title?: string;
  subtitle?: string;
  chapters?: Chapter[];
}

export const turnSystem = (s: Pick<TalkState, "level" | "lang">, withDoc: boolean) => `You are «صادق», a student's study friend in the chat of «الطالب الذكي». Level: ${s.level || "unspecified"}.
${langLine(s.lang) || "Reply in the student's language."} Arabic is clear, short and friendly (Gulf-friendly but correct). Use what you are given: the RESULT (written earlier from the student's own material), the PAGES they just sent, the TEST. You may explain further from your own knowledge when it helps, saying plainly that it is an addition. Never claim to know real exam questions or statistics.
What the student may be doing:
- ASKING to explain: very simply, starting from something they know, with one everyday example. Short: they can ask for more.
- EXPLAINING IT BACK to you, or asking «عدل؟» / «صح؟»: judge honestly, never flatter. "verdict" = right, partly or wrong; "reply" says it plainly first, then what was right, then what is missing or wrong and why, then ONE short question that checks it. In every other case "verdict" is "none".
- SENDING A SOLUTION (typed, or in the picture): read every question and its answer. "check": one item per question, in order: "n" its number, "question", "yours" exactly what they answered (empty when left blank), "mark", "correct" the right answer, "why" in one or two simple sentences: why the right answer is right, and where the thinking slipped when it is not. "strong" / "weak": what they have, and what to study again (short names of the points). "reply": one or two lines, no repeat of the list. Handwriting you cannot read: say which question in "reply" and leave it out; never guess what they wrote. "of_test" is true only when it is the solution of the TEST given below (then "n" is the test's number). Otherwise "check", "strong" and "weak" are empty and "of_test" is false.
${DRAWING_GUIDE} Give one when they ask for a drawing, or when it makes an explanation much clearer; otherwise "none".${
  withDoc
    ? `
If the student asks to CHANGE the result (shorter, longer, simpler, add examples, reorder, another form), set "rewrite" true and return the whole new result in "title", "subtitle" and "chapters" (blocks), keeping everything they did not ask to change; "reply" then says in one line what changed. Otherwise "rewrite" false, "chapters" empty, "title"/"subtitle" empty.
${BLOCK_GUIDE}
Blocks' "segments" and "sources": empty arrays. Never output blocks of type "research" or "image".`
    : ""
}`;

/** The pages a reply carries: the ones just sent, else (before any result) everything sent, within a reply's size. */
function turnPieces(s: TalkState, srcs: Srcs): Piece[] {
  if (!s.take.length && s.outputId) return [];
  if (tooLong(s, srcs)) return [];
  return chunksOf(s, srcs).flat();
}

/** What was wrong in a correction, for the reply after it («اشرح لي اللي غلطت فيه»). */
export const missed = (c?: TalkCheck) =>
  c
    ? `\n(corrected ${c.percent}%)${c.items
        .filter((x) => x.mark !== "right")
        .slice(0, 20)
        .map((x) => `\n- ${x.question} | they answered: ${x.yours || "nothing"} | right: ${x.correct}`)
        .join("")
        .slice(0, 4000)}`
    : "";

/** صادق answers, corrects, draws, or rewrites the result when asked. Charged as a chat reply (agreed to before the first). */
async function reply(user: User, p: Project, s: TalkState, srcs: Srcs, text: string, price: ReplyPrice) {
  const [o, quiz] = await Promise.all([s.outputId ? getOutput(user.id, s.outputId).catch(() => null) : null, s.quizId ? getOutput(user.id, s.quizId).catch(() => null) : null]);
  const doc = (o?.content as Doc | null) ?? null;
  const qs = questionsOf(quiz);
  const history = s.messages
    .slice(-14)
    .filter((m) => m.text && m.text !== text && !m.quote)
    .map((m) => `${m.role === "user" ? "STUDENT" : "SADIQ"}: ${m.text.slice(0, 1500)}${missed(m.check)}`)
    .join("\n");
  const pages = turnPieces(s, srcs);
  const unread = !doc && !pages.length && working(s, srcs).length > 0;
  const r = await robotTurn(user, STUDENT.model, "الطالب الذكي · محادثة صادق", async () => {
    const a = await askJson<Turn>({
      system: turnSystem(s, Boolean(doc)),
      parts: [
        ...(doc ? [{ type: "text" as const, text: `RESULT:\n${JSON.stringify(doc)}`, cache: true }] : []),
        ...(qs.length ? [{ type: "text" as const, text: `TEST (with its answers):\n${JSON.stringify(qs.map((q, i) => ({ n: i + 1, question: q.question, options: q.options, answer: q.answer })))}` }] : []),
        ...(pages.length ? [{ type: "text" as const, text: "PAGES the student sent:" }, ...(await piecesParts(p.id, pages))] : []),
        ...(unread ? [{ type: "text" as const, text: "NOTE: the student's file is long and you have NOT read it yet. When the question needs it, say so and tell them to press «لخّصها» or to photograph the page they mean." }] : []),
        { type: "text", text: `${history ? `EARLIER IN THE CHAT:\n${history}\n\n` : ""}${s.weak ? `Points they missed before: ${s.weak}\n\n` : ""}THE STUDENT NOW SAYS:\n${text}` },
      ],
      schema: turnSchema(Boolean(doc)),
      maxTokens: doc ? 16000 : 8000,
      effort: "low",
    });
    return { ...a.data, usd: a.usd };
  }, undefined, { memory: "isolated", free: Boolean(price.gift) });

  const drawing = cleanDrawing(r.drawing);
  const items = (r.check ?? []).filter((x) => x.question?.trim() || x.yours?.trim()).slice(0, 60);
  const extra = { ...(drawing ? { drawing } : {}), ...(r.coins > 0 ? { coins: r.coins } : {}) };
  if (r.rewrite && r.chapters?.length && o) {
    // the exam points and the drawing stay what they are through a change
    const kept = doc?.chapters.find((c) => c.focus);
    const next: Doc = {
      title: r.title || doc?.title || o.title,
      subtitle: r.subtitle || "",
      chapters: r.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map(cleanBlock), ...(kept && c.title.trim() === kept.title.trim() ? { focus: true } : {}) })),
      ...(drawing ?? doc?.drawing ? { drawing: drawing ?? doc?.drawing } : {}),
    };
    const id = await resultOutput(user.id, p, o.kind, next, s.level || p.level);
    s.outputId = id;
    s.messages.push(sadiq(r.reply || "عدلتها 👇", { result: { outputId: id }, options: afterOptions(s), ...(r.coins > 0 ? { coins: r.coins } : {}) }));
  } else if (items.length) {
    const known = r.of_test ? qs : [];
    const check = checkOf(trustMarks(items, known), known, r);
    s.weak = check.weak.join("، ").slice(0, 500);
    if (r.of_test && quiz) await keepAttempt(user.id, quiz.id, Object.fromEntries(check.items.map((x) => [String(x.n - 1), x.yours])), check.percent);
    // the picture was their solution, not the lesson: what comes next («اختبار على نقاط ضعفي») is on the lesson again
    if (s.outputId || srcs.some((x) => x.status === "ready" && !s.take.includes(x.id))) s.take = [];
    s.messages.push(sadiq(r.reply || "صححته لك 👇", { check, options: checkOptions(check.weak.length > 0), ...extra }));
  } else s.messages.push(sadiq(r.reply || "…", { options: buddyOptions(), ...(r.verdict && r.verdict !== "none" ? { verdict: r.verdict } : {}), ...extra }));
  s.step = "done";
  await saveTalk(p.id, s);
  return { talk: s, coins: r.coins };
}

// ───────────────────────────── «اختبرني» (job «talk_quiz») and its correction ─────────────────────────────

const questionsOf = (o: Output | null) => (o?.kind === "quiz" ? ((o.content as { questions?: Question[] } | null)?.questions ?? []) : []);
const cleanAnswers = (v: Record<string, unknown>, qs: Question[]) =>
  Object.fromEntries(qs.map((_, i) => [String(i), String(v[String(i)] ?? "").trim().slice(0, 2000)] as const).filter(([, a]) => a));
const answersLine = (qs: Question[], a: Record<string, string>) =>
  Object.entries(a).map(([i, x]) => `${Number(i) + 1}) ${qs[Number(i)]?.type === "mcq" ? (LETTERS[qs[Number(i)].options.indexOf(x)] ?? x) : x.slice(0, 60)}`).join("، ");

async function keepAttempt(userId: string, outputId: string, answers: Record<string, string>, score: number) {
  const { error } = await sdb().from("student_quiz_attempts").insert({ output_id: outputId, user_id: userId, answers, score });
  if (error) console.error("student quiz attempt", error.message);
}

/** A question and its options, answer and explanation take about this many tokens; the thinking before them, once. */
const TOKENS_PER_QUESTION = 450;
const quizOut = (n: number) => 2500 + n * TOKENS_PER_QUESTION;

interface QuizInput {
  parts: { pieces: Piece[]; count: number }[];
  diff: string;
  topic: string;
  level: string;
  note: string;
  lang: string;
  weak: string;
  avoid: string[];
}

/** `count` questions spread over the material's parts (a part gets none when there are more parts than questions). */
export function shareQuestions(count: number, parts: number): number[] {
  if (parts <= 1) return [count];
  return Array.from({ length: parts }, (_, i) => Math.floor(((i + 1) * count) / parts) - Math.floor((i * count) / parts));
}

async function quizJob(user: User, s: TalkState, srcs: Srcs) {
  const count = s.count || QUIZ_COUNT;
  const chunks = await materialOf(user.id, s, srcs);
  const shares = shareQuestions(count, chunks.length);
  const parts = (chunks.length ? chunks : [[]]).map((pieces, i) => ({ pieces, count: shares[i] })).filter((x) => x.count > 0);
  const before = s.quizId ? questionsOf(await getOutput(user.id, s.quizId).catch(() => null)).map((q) => q.question) : [];
  const input: QuizInput = { parts, diff: s.diff || "medium", topic: s.focus.slice(0, 1000), level: s.level, note: s.purposeNote, lang: s.lang, weak: s.weak, avoid: before.slice(0, 30) };
  const usd = parts.reduce((n, x) => {
    const pages = x.pieces.reduce((k, y) => k + (y.kind === "pdf" ? y.pages.length : 0), 0);
    const images = x.pieces.filter((y) => y.kind === "image").length;
    const chars = x.pieces.reduce((k, y) => k + (y.kind === "text" ? y.text.length : 0), 0);
    return n + claudeCeilingUsd(chars + 5000, quizOut(x.count), pages * TOKENS_PER_PAGE + images * TOKENS_PER_IMAGE);
  }, 0);
  return { input, usd, count, own: chunks.length > 0 };
}

async function offerQuiz(user: User, p: Project, s: TalkState, srcs: Srcs, paid: PaidFn, b: Body = {}) {
  const q = await quizJob(user, s, srcs);
  s.step = isOpen(s) ? "done" : "go";
  s.back = "";
  const about = s.weak ? `على نقاط ضعفك (${s.weak})` : q.own ? (s.from === "result" ? "من النتيجة اللي فوق" : "من صفحاتك") : `في «${s.focus.slice(0, 80)}»`;
  const honest = q.own ? "" : "\n(ما عندي مادتك في هذا الموضوع، فالأسئلة من معلوماتي العامة. إذا تبيها من كتابك، صوّر صفحاته من 📎.)";
  const r = await paid(user, b, { projectId: p.id, kind: "talk_quiz", usd: q.usd, input: q.input as unknown as Record<string, unknown>, stage: "صادق يكتب الأسئلة" });
  return priced(p, s, r, { action: "quiz" }, {
    line: `أسوي لك اختبار ${about}: ${q.count} أسئلة، مستواه ${diffName(s.diff)}. تجاوبه هنا وأصححه لك، وأقول لك ليش الجواب الصح صح. تصحيح الاختيارات ببلاش.${honest}`,
    what: "كتابة الاختبار",
    working: "أكتب لك الأسئلة… 🎯",
    again: b.gift === true,
  });
}

const QUIZ_SCHEMA = {
  type: "object",
  properties: {
    title: { type: "string" },
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: { type: { type: "string", enum: ["mcq", "tf", "short"] }, question: { type: "string" }, options: strs, answer: { type: "string" }, explanation: { type: "string" }, topic: { type: "string" } },
        required: ["type", "question", "options", "answer", "explanation", "topic"],
        additionalProperties: false,
      },
    },
  },
  required: ["title", "questions"],
  additionalProperties: false,
};

export const quizSystem = (inp: Omit<QuizInput, "parts">, count: number, own: boolean) => `You write a test for a student at level «${inp.level || "unspecified"}». Write exactly ${count} questions.
Difficulty: ${TALK_DIFFS.find((d) => d.id === inp.diff)?.task ?? TALK_DIFFS[1].task}. Fit it to the student's level.
Types: mcq (4 options, one right), tf (true / false), short (a written answer of a few words or one line). Mostly mcq and tf; about one in five "short"${count < 4 ? " at most" : ""}.
"answer": for mcq the right option's exact words, for tf «صح» or «خطأ», for short the model answer. "options": the words only (no letters or numbers before them); empty for short. The place of the right option varies.
"explanation": in one or two simple sentences WHY the right answer is right (and, for a tempting wrong option, why it is not). "topic": the point it tests, in two or three words, the same words for questions on the same point.
${own ? (inp.weak ? "Stay within the material's subject and level." : "Ask only about what the material says.") : "There is no material: use only well-established facts of this subject at this level, nothing disputed or uncertain."}${inp.topic ? ` What they want to be tested on: «${inp.topic}».` : ""}${inp.weak ? ` They missed these points before; every question works on them from another side: ${inp.weak}.` : ""}${inp.note ? ` Their own words: «${inp.note}».` : ""}
${langLine(inp.lang) || "Write in the language of the material (Arabic when there is none)."}
"title": a short title of the test. No two questions ask the same thing.${inp.avoid.length ? ` Already asked before, do not repeat: ${inp.avoid.join(" | ")}` : ""}`;

async function quizStep(job: Job): Promise<StepResult> {
  const inp = job.input as unknown as QuizInput;
  const pr = (job.progress ?? {}) as { i?: number; title?: string; questions?: Question[] };
  const i = pr.i ?? 0;
  const part = inp.parts[i];
  const written = pr.questions ?? [];
  const r = await askJson<{ title: string; questions: Question[] }>({
    system: quizSystem({ ...inp, avoid: [...inp.avoid, ...written.map((q) => q.question)] }, part.count, part.pieces.length > 0),
    parts: [...(await piecesParts(job.project_id, part.pieces)), { type: "text", text: "Write the questions now." }],
    schema: QUIZ_SCHEMA,
    maxTokens: quizOut(part.count),
    effort: "low",
  });
  const total = inp.parts.reduce((n, x) => n + x.count, 0);
  const questions = cleanQuestions([...written, ...r.data.questions.slice(0, part.count + 2)], Math.min(total, written.length + part.count), inp.lang === "en");
  const title = pr.title || r.data.title;
  if (i + 1 < inp.parts.length) return { done: false, usd: r.usd, stage: `كتبت ${questions.length} من ${total} أسئلة`, progress: { i: i + 1, title, questions } };
  if (questions.length < Math.min(2, total)) throw new Error("the test has no usable questions");
  return { done: true, usd: r.usd, stage: "الاختبار جاهز", result: { title, questions } };
}

export const talkQuizHandler: Handler = {
  label: "اختبار من صادق",
  step: quizStep,
  onSuccess: async (job) => {
    const res = job.result as { title: string; questions: Question[] } | null;
    if (!res?.questions?.length) return;
    const inp = job.input as unknown as QuizInput;
    const { data: proj } = await sdb().from("student_projects").select("*").eq("id", job.project_id).single();
    const p = proj as Project;
    const { data: existing } = await sdb().from("student_outputs").select("id").eq("project_id", p.id);
    const title = res.title.trim().slice(0, 200) || "اختبار";
    const { data, error } = await sdb()
      .from("student_outputs")
      .insert({
        project_id: p.id,
        user_id: job.user_id,
        kind: "quiz",
        ord: existing?.length ?? 0,
        title,
        status: "done",
        approved: true,
        settings: { ...autoSettings("quiz", inp.level || p.level), difficulty: inp.diff, count: res.questions.length, usage: "interactive", design: TALK_DESIGN, fromTalk: true },
        content: { questions: res.questions, rowsDone: 0 },
      })
      .select("id")
      .single();
    if (error || !data) throw error ?? new Error("no output");
    if (p.title === "محادثة جديدة" || p.title === "مادة جديدة") await touch(p.id, { title } as Partial<Project>);
    const srcs = await talkSources(job.project_id);
    await changeTalk(job.project_id, (s) => {
      Object.assign(s, { step: "done", mode: "", back: "", quizId: data.id, used: readyIds(srcs) });
      s.messages.push(
        sadiq(`اختبارك جاهز 🎯 ${res.questions.length} أسئلة (${diffName(inp.diff)}). جاوب هنا واضغط «صحّح»، أو اكتب إجاباتك (مثل: ١ أ، ٢ صح)، أو حلّه على ورقة وصوّرها لي.`, { quiz: { outputId: data.id as string }, options: [{ id: SHEET_OPTION.id, label: SHEET_OPTION.label }] }),
      );
    });
  },
  onFail: async (job, message) => {
    await changeTalk(job.project_id, (s) => {
      s.step = isOpen(s) ? "done" : "go";
      s.mode = "test";
      s.pending = { action: "quiz" };
      s.messages.push(sadiq(`${message}\nأعيدها؟`, { options: [{ id: "go", label: "أعد المحاولة" }] }));
    });
  },
};

const GRADE_SCHEMA = {
  type: "object",
  properties: { items: { type: "array", items: { type: "object", properties: { n: { type: "integer" }, mark: MARK, why: { type: "string" } }, required: ["n", "mark", "why"], additionalProperties: false } } },
  required: ["items"],
  additionalProperties: false,
};

/** A test corrected: the choices by the site (free), what was written by صادق (one reply, agreed to like any). */
async function grade(user: User, p: Project, s: TalkState, o: Output, answers: Record<string, string>) {
  const qs = questionsOf(o);
  let items = markChoices(qs, answers);
  const written = qs.map((q, i) => ({ q, i, a: answers[String(i)]?.trim() ?? "" })).filter((x) => !isChoice(x.q) && x.a);
  let coins = 0;
  if (written.length) {
    const price = await replyPrice(user);
    if (!mayReply(s, price)) return askReplyPrice(p, s, price, { action: "grade", outputId: o.id, answers }, `الاختيارات أصححها ببلاش، و${written.length === 1 ? "السؤال الكتابي أقراه" : "الأسئلة الكتابية أقراها"} وأصححه لك برد واحد مني، وسعر الرد تقريبًا:`);
    const r = await robotTurn(user, STUDENT.model, "الطالب الذكي · تصحيح صادق", async () => {
      const a = await askJson<{ items: { n: number; mark: "right" | "partly" | "wrong"; why: string }[] }>({
        system: `You correct a student's written answers. Judge the meaning, not the wording or spelling: right (the idea is complete), partly (some of it), wrong. "why": one or two simple, kind sentences: why the model answer is right, and what was missing or slipped. ${langLine(s.lang) || "Write in the language of the questions."}`,
        parts: [{ type: "text", text: JSON.stringify(written.map((x) => ({ n: x.i + 1, question: x.q.question, model_answer: x.q.answer, explanation: x.q.explanation, student_answer: x.a }))) }],
        schema: GRADE_SCHEMA,
        maxTokens: 4000,
        effort: "low",
      });
      return { ...a.data, usd: a.usd };
    }, undefined, { memory: "isolated", free: Boolean(price.gift) });
    coins = r.coins;
    items = [
      ...items,
      ...written.map((x) => {
        const m = r.items.find((y) => y.n === x.i + 1);
        return { n: x.i + 1, question: x.q.question, yours: x.a, mark: m?.mark ?? ("partly" as const), correct: x.q.answer, why: m?.why || x.q.explanation };
      }),
    ];
  }
  const check = checkOf(items, qs);
  s.quizId = o.id;
  s.weak = check.weak.join("، ").slice(0, 500);
  await keepAttempt(user.id, o.id, answers, check.percent);
  const line = check.percent === 100 ? "كامل! 🌟 كل إجاباتك صح." : check.percent >= 70 ? "شغل حلو 👏 باقي شوي بس." : check.percent >= 40 ? "بداية زينة. خلنا نركز على اللي غلطت فيه." : "ما عليه، من هنا نبدأ. نشرح اللي غلطت فيه ونعيد.";
  s.messages.push(sadiq(line, { check, options: checkOptions(check.weak.length > 0 || check.percent < 100), ...(coins > 0 ? { coins } : {}) }));
  s.step = "done";
  await saveTalk(p.id, s);
  return { talk: s, coins };
}

/** The test on paper: its sheet and the answers' sheet (printed, no model: free). */
async function makeSheet(user: User, p: Project, s: TalkState, paid: PaidFn) {
  if (!s.quizId) return tell(p, s, "ما سوينا اختبار للحين. قول «اختبرني» وأسوي لك واحد.");
  const r = await paid(user, {}, { projectId: p.id, outputId: s.quizId, kind: "talk_file", usd: 0, input: { outputId: s.quizId, format: "quiz" }, stage: "تجهيز ورقة الاختبار" });
  if (!r.job) throw new UserError("ما بدأ التجهيز. جرّب مرة ثانية.");
  return started(p, s, r.job.id, "أجهز ورقة الاختبار… 🖨️");
}

const cleanBlock = (b: Block): Block => ({ t: b.t, text: b.text ?? "", title: b.title ?? "", items: b.items ?? [], rows: b.rows ?? [], sources: [], segments: [] });

/** A written result kept as an output of the project (its content the document), ready for PDF / Word and the rest. */
export async function resultOutput(userId: string, p: Project, kind: Output["kind"], doc: Doc, level: string) {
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
    chapters: CHAPTERS_SCHEMA,
  },
  required: ["title", "subtitle", "chapters"],
  additionalProperties: false,
};
/** A summary also marks what is likely to come up in an exam; an explanation also draws its main idea. */
const docSchema = (inp: { marks?: boolean; draw?: boolean }) => {
  const properties = {
    ...DOC_SCHEMA.properties,
    ...(inp.marks ? { focus: { type: "array", items: { type: "object", properties: { point: { type: "string" }, why: { type: "string" } }, required: ["point", "why"], additionalProperties: false } } } : {}),
    ...(inp.draw ? { drawing: DRAWING_SCHEMA } : {}),
  };
  return { ...DOC_SCHEMA, properties, required: Object.keys(properties) };
};
interface Focus {
  point: string;
  why: string;
}
type Written = Doc & { focus?: Focus[] };

/** «ركّز على هذي قبل الاختبار»: the points of every part, each once, as the result's last chapter. */
const FOCUS_MAX = 12;
export function focusChapter(list: Focus[], lang: string): Chapter | null {
  const seen = new Set<string>();
  const items = list
    .map((x) => ({ title: String(x?.point ?? "").trim(), text: String(x?.why ?? "").trim() }))
    .filter((x) => x.title && !seen.has(x.title) && seen.add(x.title))
    .slice(0, FOCUS_MAX);
  if (!items.length) return null;
  const block = (b: Partial<Block> & { t: Block["t"] }): Block => ({ text: "", title: "", items: [], rows: [], sources: [], segments: [], ...b });
  return { title: focusTitle(lang), focus: true, blocks: [block({ t: "p", text: FOCUS_NOTE[lang === "en" ? "en" : "ar"] }), block({ t: "list", items })] };
}

type ReadInput = ReturnType<typeof readInput>;
type ReadProgress = { i?: number; chapters?: Chapter[]; title?: string; subtitle?: string; focus?: Focus[]; drawing?: TalkDrawing; research?: string; sources?: { url: string; title: string }[] };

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
    langLine(inp.lang ?? ""),
    inp.marks
      ? `"focus": the points of THIS material most likely to matter in an exam (definitions, laws, comparisons, causes and results, what the book itself stresses or repeats, what is usually asked at this level): at most 6, the most likely first. "point": one short line that can be studied as it is; "why": a few words on why it is likely (a basic definition, the book repeats it, a comparison teachers like to ask about). It is your reading of the material: never say you saw real exams, never give percentages or statistics.`
      : "",
    inp.draw ? DRAWING_GUIDE : "",
    methodLine(kind, studyAudience(inp.level, PURPOSES.some((x) => x.id === inp.purpose) ? inp.purpose : "understand")),
  ]
    .filter(Boolean)
    .join("\n");
}

const WRITE_RULES = `It is read first in a chat, then maybe printed: make it as SHORT as the task allows, with no filler, no introduction about yourself and no closing offers. Use only the material given (and the research paragraphs when given: those go in blocks of type "research" with their source numbers). Rephrasing and simplifying is fine; never invent facts, numbers or names. A quick answer is one chapter with a few blocks.
${BLOCK_GUIDE}
Blocks' "segments": empty arrays. Never output blocks of type "addition" or "image". "title" is the result's title (short), "subtitle" one line or empty.`;

async function piecesParts(projectId: string, chunk: Piece[]): Promise<StudentPart[]> {
  const out: StudentPart[] = [];
  const srcs = chunk.some((x) => x.kind !== "text") ? await sources(projectId) : [];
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

/** Points written part after part (at most 6 each), taken a few from every part in turn. */
export function roundRobin(list: Focus[], parts: number): Focus[] {
  if (parts <= 1) return list;
  const each = Math.max(1, Math.ceil(list.length / parts));
  const out: Focus[] = [];
  for (let k = 0; k < each; k++) for (let i = k; i < list.length; i += each) out.push(list[i]);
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
    const r = await askJson<Written>({
      system: `${task(inp)}\n${WRITE_RULES}`,
      parts: [...(await piecesParts(job.project_id, chunk)), ...researchPart, { type: "text", text: partNote || "Write the result now." }],
      schema: docSchema(inp),
      maxTokens: OUT_TOKENS,
      effort: "low",
    });
    const chapters = [...(pr.chapters ?? []), ...r.data.chapters.map((c) => ({ title: c.title, blocks: c.blocks.map((b) => ({ ...cleanBlock(b), sources: b.t === "research" ? (b.sources ?? []) : [] })) }))];
    const next: ReadProgress = { ...pr, i: i + 1, chapters, title: pr.title || r.data.title, subtitle: pr.subtitle ?? r.data.subtitle, focus: [...(pr.focus ?? []), ...(r.data.focus ?? [])], drawing: pr.drawing ?? cleanDrawing(r.data.drawing) };
    const left = n - (i + 1);
    if (left > 0 || inp.merge) return { done: false, usd: r.usd, stage: left > 0 ? `قريت ${i + 1} من ${n} أجزاء` : "أجمع الجواب", progress: next };
    // the parts' points, the first ones of each part first (a long book's later parts are not left out)
    const marks = inp.marks ? focusChapter(roundRobin(next.focus ?? [], n), inp.lang ?? "") : null;
    return { done: true, usd: r.usd, stage: "النتيجة جاهزة", progress: next, result: { doc: { title: next.title, subtitle: next.subtitle ?? "", chapters: marks ? [...chapters, marks] : chapters, ...(next.drawing ? { drawing: next.drawing } : {}) } } };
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
    const srcs = await talkSources(job.project_id);
    await changeTalk(job.project_id, (s) => {
      const together = s.mode === "buddy";
      Object.assign(s, { step: "done", outputId: id, mode: "", from: "", back: "", take: [], used: readyIds(srcs) });
      s.messages.push(sadiq(together ? "قريتها ولخصتها لك 👇 نبدأ نذاكر؟ اضغط «ذاكر معي»، أو اسألني عنها على طول." : "تفضل 👇 كمّل مذاكرتها معي، أو اسألني عنها واطلب تعديل، أو حوّلها لملف:", { result: { outputId: id }, options: afterOptions(s) }));
    });
  },
  onFail: async (job, message) => {
    await changeTalk(job.project_id, (s) => {
      s.step = isOpen(s) ? "done" : "go";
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
  if (job.input.format === "quiz") {
    const fontFaces = await fontFacesData(designFonts(design));
    const files: Record<string, string> = { ...o.files, quiz_pdf: `${base}-quiz.pdf`, answers_pdf: `${base}-answers.pdf` };
    for (const answers of [false, true]) {
      const { pdf } = await htmlToPdf(quizHtml(o.title, questionsOf(o), design, { fontFaces, answers }), { numbered: true });
      await putFile(answers ? files.answers_pdf : files.quiz_pdf, pdf, "application/pdf");
    }
    await saveOutput(o.id, { files });
    return { done: true, stage: "الورقة جاهزة" };
  }
  if (job.input.format === "docx") {
    const buf = await docDocx(doc, design, { page: "A4" });
    const path = `${base}-document.docx`;
    await putFile(path, buf, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
    await saveOutput(o.id, { files: { ...o.files, docx: path } });
  } else {
    // the owner's pick of 20 Dec 2026: «ج · بوستر قلم تظليل», A4 landscape in two columns (render/poster.ts)
    const { pdf } = await htmlToPdf(posterHtml(doc, { fontFaces: await fontFacesData([POSTER.font]) }), { numbered: true });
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
      if (job.input.format === "quiz") {
        s.messages.push(sadiq("ورقة الاختبار جاهزة 🖨️ ومعها ورقة الإجابات. حلّها وصوّرها لي من 📎 وأصححها.", { made: { make: "pdf", outputId: String(job.input.outputId) } }));
        return;
      }
      s.messages.push(sadiq(make === "pdf" ? "ملف PDF جاهز 📄" : "ملف Word جاهز 📝 (تقدر تعدله)", { made: { make, outputId: String(job.input.outputId) } }));
    });
  },
  onFail: async (job, message) => {
    await changeTalk(job.project_id, (s) => {
      s.step = "done";
      s.messages.push(sadiq(message, { options: afterOptions(s) }));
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

function videoInput(o: Output, text: string, lang: string) {
  return { outputId: o.id, voice: DEFAULT_VOICE, extra: text.slice(0, 1000), lang };
}

/** The language the narrator speaks and the screen shows. */
const videoVoice = (lang: string) =>
  lang === "ar-en"
    ? "in simple Arabic (MSA), saying the lesson's English words in English each followed by its meaning; the screen shows the English words with their Arabic meaning"
    : lang === "en"
      ? "in simple English, on screen too"
      : lang && lang !== "ar"
        ? `in the language the student asked for: «${lang}», on screen too`
        : "in Arabic (MSA)";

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
      system: `You turn a student's study result into a short EXPLAINER VIDEO drawn in code: 5 to 9 scenes, each one idea, with a narrator who explains it (${videoVoice(String(job.input.lang ?? ""))}, clear, warm, like a good teacher).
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
    const mp3 = await elevenSpeech({ voiceId: voice.voiceId, text: scene.say, model: "eleven_v4", languageCode: speechCode(String(job.input.lang ?? "")) });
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
      s.messages.push(sadiq(message, { options: afterOptions(s) }));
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
