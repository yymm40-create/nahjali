// «الطالب الذكي» · the conversation (the owner, 20 December 2026: «نخليه محادثة بدال من ان يكون خيارات»).
//
// The talk walks ONE fixed path. Its first questions (what for, the level, where the material comes from, which pages
// to read, what to make) are the same on every path and are answered by the SITE, never by a model, so they cost
// nothing («الخيارات الاولية … ماتنحسب منها فلوس عشان مانخسر الزبون»). Every option works pressed or typed. Then one
// paid step reads ONLY the pages the student chose and writes the result straight into the chat; a PDF, a Word file,
// slides, a recording, a map, a quiz, a leaflet or a code-drawn explainer video are made from that result afterwards,
// only if asked. Pure: shared by the server and the page.

import { LEVELS, PURPOSES } from "./student";

/** Words a student types for each purpose («أبي أراجع للاختبار», «اشرح لي»…), so the first message is understood free. */
const PURPOSE_WORDS: Record<string, readonly string[]> = {
  exam: ["اراجع", "راجع", "مراجعه", "للاختبار", "الاختبار", "اختبار", "امتحان", "للامتحان", "الامتحان", "اختبارات"],
  understand: ["اشرح", "شرح", "افهم", "فهم", "فهمني", "ما فهمت", "مافهمت", "ابسط", "اسهل"],
  research: ["بحث", "ابحث", "تقرير", "بحوث"],
  teach: ["احضر", "تحضير درس", "احضر درس", "اشرح لغيري", "لطلابي", "طلابي"],
  present: ["عرض", "عرض تقديمي", "مشروع", "بريزنتيشن", "برزنتيشن"],
  debate: ["مناظره", "مناظرات"],
  ask: ["سؤال", "عندي سؤال", "اسال", "سوال"],
};
export const TALK_PURPOSES = [...PURPOSES.filter((p) => p.id !== "other").map((p) => ({ id: p.id as string, label: p.label })), { id: "ask", label: "سؤال سريع" }].map((p) => ({ ...p, words: PURPOSE_WORDS[p.id] ?? [] }));

export const TALK_LEVELS = LEVELS.map((l) => ({ id: l as string, label: l as string }));

export const TALK_SOURCES = [
  { id: "files", label: "📎 أرفع ملف أو صور" },
  { id: "text", label: "✍️ ألصق نص" },
  { id: "link", label: "🎬 رابط فيديو" },
  { id: "research", label: "🔎 ابحث لي" },
];

/** What the one paid step writes into the chat (a written result: the document kinds of the branch). */
export const TALK_WANTS = [
  { id: "summary", label: "ملخص", out: "summary", task: "a concise study summary of the essential ideas" },
  { id: "explain", label: "شرح أسهل", out: "explain", task: "a new, easier explanation with examples" },
  { id: "preread", label: "تحضير قبل الدرس", out: "preread", task: "a pre-lesson sheet: the big picture, the key terms, and questions to enter the lesson with" },
  { id: "qa", label: "أسئلة وأجوبة", out: "summary", task: "the questions most likely to be asked about it, each with its full model answer" },
] as const;
export type WantId = (typeof TALK_WANTS)[number]["id"] | "answer" | "custom";

/** What can be made from a result, afterwards (buttons under it; typed works too). */
export const TALK_MAKES = [
  { id: "pdf", label: "📄 PDF", words: ["pdf", "بي دي اف", "بيدياف", "ملف pdf"] },
  { id: "docx", label: "📝 Word", words: ["word", "وورد", "ورد", "docx"] },
  { id: "slides", label: "🖥️ عرض تقديمي", words: ["عرض", "بوربوينت", "باوربوينت", "شرائح", "سلايد", "pptx"] },
  { id: "audio", label: "🎧 تسجيل صوتي", words: ["صوت", "تسجيل", "صوتي", "اسمعه", "mp3"] },
  { id: "mindmap", label: "🧠 خريطة ذهنية", words: ["خريطة", "ذهنية", "خريطه"] },
  { id: "quiz", label: "✅ اختبار", words: ["اختبار", "اختبرني", "كويز", "امتحان"] },
  { id: "brochure", label: "📰 مطوية", words: ["مطوية", "مطويه", "بروشور"] },
  { id: "video", label: "🎬 شرح بالكود (فيديو)", words: ["فيديو", "شرح بالكود", "موشن", "رسم متحرك", "مقطع"] },
] as const;
export type MakeId = (typeof TALK_MAKES)[number]["id"];

export type TalkStep = "purpose" | "level" | "source" | "material" | "pages" | "want" | "go" | "working" | "done";

export interface TalkOption {
  id: string;
  label: string;
}

export interface TalkMsg {
  id: string;
  role: "user" | "sadiq";
  text: string;
  at: string;
  /** buttons under the message (the same words typed count) */
  options?: TalkOption[];
  /** a price to agree to before a paid step runs */
  quote?: { coins: number; what: string };
  /** the written result (an output of the project: its content is the document) */
  result?: { outputId: string };
  /** something made from the result: an output of the project (slides, audio…) or the explainer video */
  made?: { make: MakeId; outputId?: string; jobId?: string };
  /** a running paid step */
  jobId?: string;
}

export interface TalkState {
  v: 1;
  step: TalkStep;
  purpose: string;
  purposeNote: string;
  level: string;
  source: string;
  /** per PDF source: the pages to read (1-based), or "all" */
  pages: Record<string, number[] | "all">;
  /** the student's own words about what to read («فصل الخلية») or the question asked */
  focus: string;
  want: WantId | "";
  /** the student's own request in words (a custom request or the quick question) */
  ask: string;
  /** the latest written result (an output of the project) */
  outputId: string;
  /** the result already made the project's material (for slides, audio… built on it) */
  bridged?: string;
  /** the paid step whose price was shown last, waiting for «ابدأ» */
  pending: TalkPending | null;
  messages: TalkMsg[];
}

export type TalkPending = { action: "read" } | { action: "make"; make: MakeId } | { action: "link"; url: string } | { action: "find"; sourceId: string };

/** «دوّره أنت»: صادق looks for the topic in the file himself (the owner: «عادي يدور بنفسه … مع التنبيه ان لو هو قال الصفحات احسن»). */
export const FIND_OPTION = { id: "find", label: "🔎 دوّره أنت في الملف", words: ["دوره", "دوره انت", "دور عليه", "دورها", "ابحث عنه", "ابحث انت", "انت دور", "لقه", "ما اعرف", "مااعرف", "ما ادري", "ماادري"] } as const;

/** The sources the talk sees (from the project). */
export interface TalkSource {
  id: string;
  kind: "text" | "image" | "pdf";
  name: string;
  pages: number;
  status: string;
}

// ───────────────────────────── words ─────────────────────────────

const AR_DIGITS = "٠١٢٣٤٥٦٧٨٩";
const FA_DIGITS = "۰۱۲۳۴۵۶۷۸۹";
/** Arabic-Indic and Persian digits as ASCII. */
export const asciiDigits = (s: string) => s.replace(/[٠-٩۰-۹]/g, (d) => String(AR_DIGITS.includes(d) ? AR_DIGITS.indexOf(d) : FA_DIGITS.indexOf(d)));

/** For matching typed words: no diacritics or tatweel, one alef / yaa / haa, lower case, single spaces. */
export function plain(s: string) {
  return asciiDigits(s)
    .normalize("NFKC")
    .replace(/[ً-ْٰـ]/g, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/ى/g, "ي")
    .replace(/ة/g, "ه")
    .replace(/ؤ/g, "و")
    .replace(/ئ/g, "ي")
    .replace(/[«»"'.,،!؟?:؛;()\[\]{}…\-–—_/\\]+/g, " ")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}

/** The option a message picks: its id sent with the press, or its label / id typed (whole words). */
export function matchOption(text: string, options: { id: string; label: string; words?: readonly string[] }[], pick?: string): string | null {
  if (pick && options.some((o) => o.id === pick)) return pick;
  const t = ` ${plain(text)} `;
  if (!t.trim()) return null;
  // the longest label first, so «تحضير قبل الدرس» wins over a shorter word inside it
  const ranked = [...options].sort((a, b) => plain(b.label).length - plain(a.label).length);
  for (const o of ranked) {
    const names = [o.label, o.id, ...(o.words ?? [])].map((x) => plain(x.replace(/^[^\p{L}\p{N}]+/u, ""))).filter(Boolean);
    if (names.some((n) => t.includes(` ${n} `) || t.trim() === n)) return o.id;
  }
  return null;
}

const GO = ["ابدا", "ابدأ", "يلا", "ياللا", "موافق", "اوكي", "ok", "okay", "تمام", "نعم", "اي", "ايه", "اكيد", "كمل", "ابدا الحين", "اعتمد", "go", "yes"].map(plain);
/** «ابدأ», «يلا», «موافق»…: the student agrees to the price shown (a short message only). */
export const isGo = (text: string) => {
  const t = plain(text);
  return t.length <= 24 && GO.some((g) => t === g || t.startsWith(`${g} `));
};

const ALL = ["كله", "كلها", "الكل", "كامل", "الملف كامل", "كل الصفحات", "كل الملف", "اقرا كله", "اقراه كله", "all"].map(plain);

/**
 * The pages a message names in a file of `max` pages: «كله», «من ١٢ إلى ٣٠», «12-30», «صفحة ٥ و ٩», «٥، ٧، ١٠-١٢»,
 * «أول ١٠ صفحات», «آخر ٥ صفحات». Null when it names no page (the student wrote a topic instead).
 */
export function parsePages(text: string, max: number): number[] | "all" | null {
  const t = plain(text);
  if (!t) return null;
  if (ALL.some((a) => t === a || t.includes(a))) return "all";
  const firstN = t.match(/(?:اول|أول)\s*(\d+)/);
  if (firstN) return range(1, Math.min(max, Number(firstN[1])), max);
  const lastN = t.match(/(?:اخر|آخر)\s*(\d+)/);
  if (lastN) return range(Math.max(1, max - Number(lastN[1]) + 1), max, max);
  const out = new Set<number>();
  // ranges first: «من ١٢ الى ٣٠», «12-30» (the dash is a space after plain()), «12 لين 30», «12 حتى 30»
  const raw = asciiDigits(text);
  const spans = [...raw.matchAll(/(\d+)\s*(?:-|–|—|إلى|الى|إلي|الي|لين|لين ما|حتى|to)\s*(\d+)/g)];
  let rest = raw;
  for (const m of spans) {
    const a = Number(m[1]);
    const b = Number(m[2]);
    for (const p of range(Math.min(a, b), Math.max(a, b), max)) out.add(p);
    rest = rest.replace(m[0], " ");
  }
  for (const m of rest.matchAll(/\d+/g)) {
    const n = Number(m[0]);
    if (n >= 1 && n <= max) out.add(n);
  }
  return out.size ? [...out].sort((a, b) => a - b) : null;
}

function range(a: number, b: number, max: number) {
  const out: number[] = [];
  for (let i = Math.max(1, a); i <= Math.min(max, b); i++) out.push(i);
  return out;
}

/** «12–30، 41» */
export function pagesLabel(p: number[] | "all", total: number) {
  if (p === "all") return `كل الصفحات (${total})`;
  const parts: string[] = [];
  for (let i = 0; i < p.length; i++) {
    let j = i;
    while (j + 1 < p.length && p[j + 1] === p[j] + 1) j++;
    parts.push(i === j ? String(p[i]) : `${p[i]}–${p[j]}`);
    i = j;
  }
  return `${p.length === 1 ? "صفحة" : "الصفحات"} ${parts.join("، ")}`;
}

export const pagesCount = (p: number[] | "all" | undefined, total: number) => (!p || p === "all" ? total : p.length);

// ───────────────────────────── the path ─────────────────────────────

/** Files longer than this are asked «وش أقرا منه؟»; shorter ones are read whole. */
export const ASK_PAGES_ABOVE = 4;

const id = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
const now = () => new Date().toISOString();
export const sadiq = (text: string, more: Partial<TalkMsg> = {}): TalkMsg => ({ id: id(), role: "sadiq", text, at: now(), ...more });
export const userMsg = (text: string): TalkMsg => ({ id: id(), role: "user", text, at: now() });

export const OPENING = "السلام عليكم، أنا صادق 📚 وش تبي تسوي اليوم؟ اختر أو اكتب طلبك بكلامك.";

export function newTalk(): TalkState {
  return { v: 1, step: "purpose", purpose: "", purposeNote: "", level: "", source: "", pages: {}, focus: "", want: "", ask: "", outputId: "", pending: null, messages: [sadiq(OPENING, { options: TALK_PURPOSES })] };
}

export function readTalk(v: unknown): TalkState | null {
  if (!v || typeof v !== "object") return null;
  const t = v as Partial<TalkState>;
  if (t.v !== 1 || !Array.isArray(t.messages)) return null;
  return { ...newTalk(), ...t, messages: t.messages.slice(-200) } as TalkState;
}

const askLevel = () => sadiq("وش مستواك الدراسي؟", { options: TALK_LEVELS });
const askSource = (s: TalkState) =>
  sadiq(s.purpose === "ask" ? "سؤالك من مادة عندك؟ ارفعها أو الصقها، أو خلني أبحث لك." : "من وين المادة؟ ارفع ملفك أو صورك هنا، أو الصق النص، أو حط رابط فيديو، أو خلني أبحث لك.", { options: TALK_SOURCES });
const wantQuestion = (s: TalkState) =>
  s.purpose === "ask"
    ? sadiq("اكتب سؤالك 👇")
    : sadiq("وش تبي أطلع لك؟ اختر أو اكتب طلبك بالضبط (مثل: «لخصها بنقاط قصيرة»).", { options: TALK_WANTS.map((w) => ({ id: w.id, label: w.label })) });

/** After the material (or its pages): the pages of the next long PDF, then what to make (or the price, when known). */
export function moveOn(s: TalkState, sources: TalkSource[]) {
  const ask = pagesToAsk(s, sources)[0];
  if (ask) {
    s.step = "pages";
    s.messages.push(askPages(ask));
    return;
  }
  s.step = "want";
  if (s.purpose === "ask" && s.ask) {
    s.step = "go";
    s.want = "answer";
  } else s.messages.push(wantQuestion(s));
}

/** The PDF files long enough to ask which pages to read, without an answer yet. */
export const pagesToAsk = (s: TalkState, sources: TalkSource[]) => sources.filter((x) => x.status === "ready" && x.kind === "pdf" && x.pages > ASK_PAGES_ABOVE && !s.pages[x.id]);

/** A topic instead of page numbers: the numbers are better; looking for it is offered second, with why. */
export function topicAsk(topic: string, src: TalkSource) {
  return sadiq(
    `حفظت إنك تبي «${topic.slice(0, 80)}».\n• الأحسن تكتب أرقام صفحاته (تلقاها في فهرس الملف): أسرع وأرخص وأدق.\n• وإذا ما تعرفها، أدوّره أنا: أتصفح الملف كله (${src.pages} صفحة) وألقى صفحاته، وبعدها أقرا اللي يخصه بس. هذا ينحسب عليك، وأقل من قراءة الملف كامل.`,
    { options: [{ id: FIND_OPTION.id, label: FIND_OPTION.label }, { id: "all", label: `كله (${src.pages} صفحة)` }] },
  );
}

function askPages(src: TalkSource) {
  return sadiq(`«${src.name}» فيه ${src.pages} صفحة. وش أقرا منه؟ اكتب الصفحات (مثل: من ١٢ إلى ٣٠، أو صفحة ٥ و ٩)، أو اختر «كله».\nكل ما قل اللي أقراه، صار أسرع وأرخص.`, {
    options: [
      { id: "all", label: `كله (${src.pages} صفحة)` },
      ...(src.pages > 20 ? [{ id: "first10", label: "أول ١٠ صفحات" }] : []),
    ],
  });
}

/**
 * One free move of the path: the student's message (typed, or an option pressed) and where the talk goes next. Paid
 * moves (the reading, what is made afterwards) are decided by the server after this returns step "go" / "done".
 * `sources`: the project's sources, to know when the material is in and which files to ask pages for.
 */
export function advance(s0: TalkState, input: { text?: string; pick?: string; event?: "material" }, sources: TalkSource[]): { state: TalkState; pasted?: string; link?: string; find?: string } {
  const s: TalkState = { ...s0, pages: { ...s0.pages }, messages: [...s0.messages] };
  const text = String(input.text ?? "").trim();
  const said = (t: string) => t && s.messages.push(userMsg(t));
  const ready = sources.filter((x) => x.status === "ready");
  const next = () => moveOn(s, sources);

  // a file arriving later (more files, a transcript finished): only a long PDF without pages chosen changes anything
  if (input.event === "material" && s.step !== "source" && s.step !== "material") {
    const ask = s.step === "want" || s.step === "go" ? pagesToAsk(s, sources)[0] : null;
    if (ask) {
      s.step = "pages";
      s.messages.push(askPages(ask));
    }
    return { state: s };
  }

  switch (s.step) {
    case "purpose": {
      const optionLabel = TALK_PURPOSES.find((p) => p.id === input.pick)?.label;
      said(text || optionLabel || "");
      const p = matchOption(text, TALK_PURPOSES, input.pick);
      if (p) {
        s.purpose = p;
        // their own words beyond a bare option name are kept: they guide the writing
        if (text && plain(text) !== plain(TALK_PURPOSES.find((x) => x.id === p)?.label ?? "")) s.purposeNote = text.slice(0, 1000);
      }
      else {
        // their own words: kept as the request itself (it guides the writing)
        s.purpose = "custom";
        s.purposeNote = text.slice(0, 1000);
      }
      // «سؤال سريع»: straight to the question (no level, no «where is the material»); the question may already be here
      if (s.purpose === "ask") {
        const bare = plain(text)
          .replace(/(عندي|سؤال|سوال|سريع|ابي|اسال|ابغى|ودي)/g, "")
          .replace(/[:؟?!.,،\s]+/g, " ")
          .trim();
        if (bare.length >= 12) s.ask = text.slice(0, 3000);
        const ready0 = sources.filter((x) => x.status === "ready");
        s.source = ready0.length ? "files" : "";
        if (s.ask && !pagesToAsk(s, sources).length) {
          s.want = "answer";
          s.step = "go";
          return { state: s };
        }
        if (ready0.length || s.ask) {
          moveOn(s, sources);
          return { state: s };
        }
        s.step = "want";
        s.messages.push(sadiq("اكتب سؤالك 👇 وإذا عندك ملف أو صورة له، ارفعها من 📎 وأجاوبك منها."));
        return { state: s };
      }
      s.step = "level";
      s.messages.push(askLevel());
      return { state: s };
    }
    case "level": {
      said(text || TALK_LEVELS.find((l) => l.id === input.pick)?.label || "");
      s.level = matchOption(text, TALK_LEVELS, input.pick) ?? text.slice(0, 120);
      // files attached from the first message on: no need to ask where the material comes from
      if (ready.length) {
        s.source = "files";
        next();
        return { state: s };
      }
      if (sources.some((x) => x.status === "pending")) {
        s.source = "files";
        s.step = "material";
        s.messages.push(sadiq("وصلتني ملفاتك، لحظة أجهزها…"));
        return { state: s };
      }
      s.step = "source";
      s.messages.push(askSource(s));
      return { state: s };
    }
    case "source":
    case "material": {
      if (input.event === "material") {
        // a file / text / transcript arrived: nothing to say, the talk moves on
        if (!ready.length) return { state: s };
        next();
        return { state: s };
      }
      const optionLabel = TALK_SOURCES.find((x) => x.id === input.pick)?.label;
      said(text.length > 400 ? `${text.slice(0, 160)}…` : text || optionLabel || "");
      const link = text.match(/https?:\/\/[^\s]+/)?.[0];
      if (link) {
        s.source = "link";
        s.step = "material";
        return { state: s, link };
      }
      // a long text pasted straight into the chat is the material
      if (text.length > 300) {
        s.source = "text";
        s.step = "material";
        return { state: s, pasted: text };
      }
      const src = matchOption(text, TALK_SOURCES, input.pick);
      if (src === "research") {
        s.source = "research";
        s.step = "want";
        s.messages.push(sadiq("تمام، بدور لك في مصادر موثوقة. وش الموضوع بالضبط؟ اكتبه 👇"));
        return { state: s };
      }
      if (src) {
        s.source = src;
        s.step = "material";
        s.messages.push(sadiq(src === "files" ? "ارفع الملفات أو الصور من زر 📎 تحت (PDF أو صور، أكثر من ملف عادي)." : src === "text" ? "الصق النص هنا في الرسالة وأرسله." : "الصق رابط الفيديو (يوتيوب أو غيره)، وأكتب لك كلامه قبل لا أشتغل عليه."));
        return { state: s };
      }
      // anything else typed here, with material already in: the request itself
      if (ready.length && text) {
        s.ask = text.slice(0, 3000);
        next();
        return { state: s };
      }
      s.messages.push(sadiq("ما وصلني ملف للحين. ارفعه من 📎، أو الصق النص، أو اختر «ابحث لي».", { options: TALK_SOURCES }));
      return { state: s };
    }
    case "pages": {
      const src = pagesToAsk(s, sources)[0];
      if (!src) {
        next();
        return { state: s };
      }
      // «دوّره أنت» (pressed or typed): a paid look through the file for the topic kept
      if (s.focus && (input.pick === "find" || (!input.pick && !parsePages(text, src.pages) && matchOption(text, [FIND_OPTION])))) {
        said(text || FIND_OPTION.label);
        return { state: s, find: src.id };
      }
      const pressed = input.pick === "all" ? "all" : input.pick === "first10" ? range(1, 10, src.pages) : null;
      said(text || (input.pick === "all" ? "كله" : input.pick === "first10" ? "أول ١٠ صفحات" : ""));
      const pages = pressed ?? parsePages(text, src.pages);
      if (pages) {
        s.pages[src.id] = pages;
        // a topic written with the numbers («فصل الخلية من ١٢ إلى ٣٠») is kept as the focus
        const words = plain(text).replace(/\d+/g, "").replace(/\b(من|الى|الي|صفحه|صفحات|و|لين|حتى|الصفحات)\b/g, "").trim();
        if (words.length > 3) s.focus = [s.focus, text].filter(Boolean).join("\n").slice(0, 1000);
        s.messages.push(sadiq(`تمام، بقرا ${pagesLabel(pages, src.pages)} بس.`));
        next();
        return { state: s };
      }
      // a topic, not pages: the page numbers are best (cheaper, faster, exact); صادق looking for it himself is the 2nd choice
      if (!text) {
        s.messages.push(askPages(src));
        return { state: s };
      }
      s.focus = [s.focus, text].filter(Boolean).join("\n").slice(0, 1000);
      s.messages.push(topicAsk(text, src));
      return { state: s };
    }
    case "want": {
      const w = matchOption(text, TALK_WANTS.map((x) => ({ id: x.id, label: x.label })), input.pick);
      said(text || TALK_WANTS.find((x) => x.id === input.pick)?.label || "");
      if (s.purpose === "ask") {
        s.want = "answer";
        s.ask = text.slice(0, 3000);
      } else if (s.source === "research" && !s.focus) {
        // «ابحث لي»: the first thing typed is the topic; then what to make of it
        s.focus = text.slice(0, 2000);
        s.messages.push(wantQuestion(s));
        return { state: s };
      } else if (w && plain(text).length <= plain(TALK_WANTS.find((x) => x.id === w)!.label).length + 6) {
        s.want = w as WantId;
      } else {
        // their own request in words: written exactly as asked
        s.want = w ? (w as WantId) : "custom";
        s.ask = text.slice(0, 3000);
      }
      if (!s.want && !s.ask) {
        s.messages.push(wantQuestion(s));
        return { state: s };
      }
      if (!s.want) s.want = "custom";
      s.step = "go";
      return { state: s };
    }
    default:
      said(text);
      return { state: s };
  }
}

/** One line of what the paid step will do, for the price message. */
export function goLine(s: TalkState, sources: TalkSource[]) {
  const what = s.want === "answer" ? "أجاوب سؤالك" : s.want === "custom" ? "أسوي طلبك" : `أكتب لك ${TALK_WANTS.find((w) => w.id === s.want)?.label ?? "النتيجة"}`;
  const ready = sources.filter((x) => x.status === "ready");
  const read = ready.length
    ? ready.map((x) => (x.kind === "pdf" ? `«${x.name}»: ${pagesLabel(s.pages[x.id] ?? "all", x.pages)}` : `«${x.name}»`)).join("، ")
    : s.source === "research"
      ? "مصادر موثوقة من البحث"
      : "";
  return `${read ? `بقرا ${read} و` : ""}${what} هنا في المحادثة. بعدها تقدر تحوله PDF أو Word أو عرض أو صوت أو فيديو شرح، إذا تبي.`;
}

/** The buttons under a written result. */
export const MAKE_OPTIONS: TalkOption[] = TALK_MAKES.map((m) => ({ id: m.id, label: m.label }));
