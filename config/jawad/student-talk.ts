// «الطالب الذكي» · the conversation (the owner, 20 December 2026: «نخليه محادثة بدال من ان يكون خيارات»).
//
// The talk walks ONE fixed path. Its first questions (what for, the level, where the material comes from, which pages
// to read, what to make) are the same on every path and are answered by the SITE, never by a model, so they cost
// nothing («الخيارات الاولية … ماتنحسب منها فلوس عشان مانخسر الزبون»). Every option works pressed or typed. Then one
// paid step reads ONLY the pages the student chose and writes the result straight into the chat; a PDF, a Word file,
// slides, a recording, a map, a quiz, a leaflet or a code-drawn explainer video are made from that result afterwards,
// only if asked. Pure: shared by the server and the page.
//
// The four things the reel promises stand first on the opening message and come back under every result (23 December
// 2026): «لخّص وركّز على المهم», «اشرح لي ببساطة» (any language, with a drawing), «اختبرني» (easy / medium / hard, on the
// material or on any topic) and «صديق المذاكرة» (an open conversation: photograph a page, explain it back, «عدل؟», a
// quiz, the solution typed or photographed and corrected); and «عندي كود هدية» to enter a code in the chat itself.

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

/** «سوّ لي كذا»: what the opening message offers first — the reel's four promises. */
export const TALK_OPENERS = [
  { id: "summarize", label: "📝 لخّص وركّز على المهم", hint: "الفصل الطويل يصير نقاط، ومعها اللي غالبًا يتكرر في الاختبار", purpose: "exam", words: ["لخص", "لخصلي", "لخصه", "لخصها", "ملخص", "تلخيص", "اختصر لي", "summarize", "summary"] },
  { id: "test", label: "🎯 اختبرني", hint: "في أي موضوع أو درس: سهل، متوسط، صعب", purpose: "exam", words: ["اختبرني", "تختبرني", "امتحني", "امتحنني", "اسالني", "كويز", "سو لي اختبار", "سوي لي اختبار", "ابي اختبار", "quiz", "test me"] },
  { id: "buddy", label: "🤝 صديق المذاكرة", hint: "صوّر الصفحة، اشرحها لي وقول «عدل؟»، وأصحح حلك", purpose: "understand", words: ["صديق المذاكره", "ذاكر معي", "نذاكر", "تذاكر معي", "ندرس مع بعض", "ادرس معي", "study with me"] },
  { id: "simplify", label: "💡 اشرح لي ببساطة", hint: "بالعربي أو الإنجليزي أو لغتك، مع رسمة وصوت وفيديو", purpose: "understand", words: ["اشرح", "اشرحلي", "اشرحها", "اشرحه", "تشرح", "شرح", "افهم", "فهمني", "ما فهمت", "مافهمت", "ابسط", "اسهل", "explain"] },
] as const;
export type OpenerId = (typeof TALK_OPENERS)[number]["id"];

/** «عندي كود هدية»: a code entered in the chat (pressed, these words, or the code itself typed at any point). */
export const GIFT_OPTION = { id: "gift", label: "🎁 عندي كود هدية", words: ["عندي كود", "عندي كود هديه", "كود هديه", "كود الهديه", "gift code"] } as const;

/**
 * What the first message (or press) asks for. The exact words of a button win; then the openers whose words say one
 * thing only («لخص», «اختبرني», «نذاكر»); then the purposes («بحث», «عرض», «سؤال»…); «اشرح» comes last, since it stands
 * inside other requests («تحضير درس أو شرح لغيري», «عندي سؤال: اشرح…»).
 */
export function matchOpening(text: string, pick?: string): { opener?: OpenerId; purpose?: string; gift?: boolean } | null {
  if (pick === GIFT_OPTION.id) return { gift: true };
  const all = [...TALK_OPENERS, ...TALK_PURPOSES];
  const known = pick ? all.find((o) => o.id === pick) : text ? all.find((o) => bare(o.label) === bare(text)) : undefined;
  const asOpener = (id: string) => TALK_OPENERS.find((o) => o.id === id);
  if (known) return asOpener(known.id) ? { opener: known.id as OpenerId } : { purpose: known.id };
  if (!text) return null;
  const strong = matchOption(text, TALK_OPENERS.filter((o) => o.id !== "simplify").map((o) => ({ id: o.id, label: o.label, words: o.words })));
  if (strong) return { opener: strong as OpenerId };
  const purpose = matchOption(text, TALK_PURPOSES.filter((o) => o.id !== "understand"));
  if (purpose) return { purpose };
  const simple = TALK_OPENERS.find((o) => o.id === "simplify")!;
  if (matchOption(text, [{ id: simple.id, label: simple.label, words: [...simple.words, ...PURPOSE_WORDS.understand] }])) return { opener: "simplify" };
  // «عندي كود» alone, never a word inside a longer request («كود» is also what a programming student asks about)
  if (plain(text).split(" ").length <= 4 && matchOption(text, [GIFT_OPTION])) return { gift: true };
  return null;
}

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

/** The language of an explanation (asked before it is written, and again with «بلغة ثانية» after a result). */
export const TALK_LANGS = [
  { id: "ar", label: "العربي", words: ["عربي", "بالعربي", "العربيه", "بالعربيه", "للعربي", "للعربيه", "arabic"] },
  { id: "ar-en", label: "العربي + الإنجليزي", words: ["عربي + انجليزي", "عربي وانجليزي", "عربي و انجليزي", "عربي انجليزي", "العربي والانجليزي", "بالعربي والانجليزي", "انجليزي وعربي", "الاثنين", "الثنتين", "باللغتين", "both"] },
  { id: "en", label: "English", words: ["انجليزي", "الانجليزي", "بالانجليزي", "الانجليزيه", "بالانجليزيه", "للانجليزي", "للانجليزيه", "انقليزي", "english"] },
  { id: "other", label: "🌍 لغة ثانية", words: ["لغه ثانيه", "لغه اخرى"] },
] as const;
export const langLabel = (lang: string) => TALK_LANGS.find((l) => l.id === lang)?.label ?? lang;

/** What the writer is told about the language. Empty = the student's own language. */
export function langLine(lang: string) {
  if (!lang) return "";
  if (lang === "ar") return "LANGUAGE: write everything in simple, correct Arabic (a foreign term keeps its original beside it).";
  if (lang === "ar-en")
    return "LANGUAGE: the reader may not know English at all (a parent helping a child with an English lesson). Explain in simple Arabic, and keep the lesson's own English next to it: every key English word or sentence is written in English first, then its meaning in Arabic, and for a beginner how it is pronounced in Arabic letters. Titles in both languages.";
  if (lang === "en") return "LANGUAGE: write everything in simple, clear English.";
  return `LANGUAGE: the student asked for this language: «${lang}». Write everything in it, simply and clearly.`;
}

/** The language code the voice is told («العربي + الإنجليزي» and any other language: it hears it by itself). */
export const speechCode = (lang: string) => (!lang || lang === "ar" ? "ar" : lang === "en" ? "en" : undefined);

/** «ركّز على هذي قبل الاختبار»: an expectation from the student's own material, said as one (never exam statistics). */
export const focusTitle = (lang: string) => (lang === "en" ? "Focus on these before the test" : "ركّز على هذي قبل الاختبار");
export const FOCUS_NOTE = {
  ar: "هذي توقعاتي من مادتك: نقاط تجي غالبًا في الاختبارات، مو أسئلة مضمونة. ذاكر الباقي بعد.",
  en: "My reading of your material: points that often come up in tests, not guaranteed questions. Study the rest too.",
} as const;

/** How hard a test is. */
export const TALK_DIFFS = [
  { id: "easy", label: "🙂 سهل", name: "سهل", words: ["سهل", "سهله", "بسيط", "خفيف", "easy"], task: "EASY: direct recall and recognition of the basic ideas and terms, one step each" },
  { id: "medium", label: "💪 متوسط", name: "متوسط", words: ["متوسط", "متوسطه", "وسط", "عادي", "medium"], task: "MEDIUM: understanding and simple application, distinguishing between close ideas" },
  { id: "hard", label: "🔥 صعب", name: "صعب", words: ["صعب", "صعبه", "اصعب", "قوي", "تحدي", "hard"], task: "HARD: analysis, application to a new case, comparing and spotting the common mistake; distractors that a half-prepared student would pick" },
] as const;
export type DiffId = (typeof TALK_DIFFS)[number]["id"];
export const diffName = (d: string) => TALK_DIFFS.find((x) => x.id === d)?.name ?? "متوسط";

/** Questions in one test, unless the student names a number («١٠ أسئلة»). */
export const QUIZ_COUNT = 6;
export const QUIZ_MAX = 20;

const ITS = ["فيها", "فيه", "فيهم", "عليها", "عليه", "عليهم", "منها", "منه", "هذي", "هذا", "هذه", "الحين", "الان", "مره", "ثانيه", "ثاني", "جديد", "جديده", "على", "علي", "من", "في", "لو", "سمحت"];
/** What a request for a test says by itself: its difficulty, its number of questions, and its topic («اختبرني في الكسور، صعب، ٨ أسئلة»). */
export function readTestAsk(text: string): { diff: DiffId | ""; count: number; topic: string } {
  const raw = asciiDigits(text);
  const n = raw.match(/(\d+)\s*(?:سؤال|سوال|أسئلة|اسئلة|أسئله|اسئله|questions?)/i);
  const count = n ? Math.min(QUIZ_MAX, Math.max(3, Number(n[1]))) : 0;
  const diff = (matchOption(text, TALK_DIFFS.map((d) => ({ id: d.id, label: d.name, words: d.words }))) ?? "") as DiffId | "";
  const topic = raw
    .replace(n?.[0] ?? "\u0000", " ")
    .replace(/(?:^|\s)(?:سو|سوي|سوّ|سوّي|ابي|أبي|ابغى|أبغى|ودي|اعطني|عطني)?\s*(?:لي\s+)?(?:اختبرني|إختبرني|تختبرني|امتحني|امتحنني|اسألني|اسالني|اختبار|إختبار|كويز|quiz|test me)(?=\s|$|[،,.:؟?!])/gi, " ")
    .replace(/(?:^|\s)(?:و)?(?:يكون\s+)?(?:مستوى\s+)?(?:سهل|سهلة|متوسط|متوسطة|صعب|صعبة|easy|medium|hard)(?=\s|$|[،,.:؟?!])/gi, " ")
    .replace(/[،,:.!؟?]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:في|عن|على|حول|موضوع|about|on|in)\s+/i, "")
    .replace(/\s+(?:في|عن|على|و)$/, "")
    .trim();
  // «اختبرني فيها»: what is on the screen, no topic of its own
  const own = plain(topic).split(" ").filter((w) => !ITS.includes(w)).join(" ");
  return { diff, count, topic: own.length >= 3 ? topic.slice(0, 300) : "" };
}

/** What can be made from a result, afterwards (buttons under it; typed works too). */
export const TALK_MAKES = [
  { id: "pdf", label: "📄 PDF", words: ["pdf", "بي دي اف", "بيدياف", "ملف pdf"] },
  { id: "docx", label: "📝 Word", words: ["word", "وورد", "ورد", "docx"] },
  { id: "slides", label: "🖥️ عرض تقديمي", words: ["عرض", "بوربوينت", "باوربوينت", "شرائح", "سلايد", "pptx"] },
  { id: "audio", label: "🎧 تسجيل صوتي", words: ["صوت", "تسجيل", "صوتي", "اسمعه", "mp3"] },
  { id: "mindmap", label: "🧠 خريطة ذهنية", words: ["خريطة", "ذهنية", "خريطه"] },
  { id: "quiz", label: "🎯 اختبرني", words: ["اختبار", "اختبرني", "كويز", "امتحان", "امتحني", "اسئله علي"] },
  { id: "brochure", label: "📰 مطوية", words: ["مطوية", "مطويه", "بروشور"] },
  { id: "video", label: "🎬 شرح بالكود (فيديو)", words: ["فيديو", "شرح بالكود", "موشن", "رسم متحرك", "مقطع"] },
] as const;
export type MakeId = (typeof TALK_MAKES)[number]["id"];

/** What a student does next with a result besides turning it into a file (buttons under it; typed works too). */
export const TALK_NEXT = [
  { id: "buddy", label: "🤝 ذاكر معي", words: ["ذاكر معي", "صديق المذاكره", "نذاكر", "ندرس مع بعض"] },
  { id: "summarize", label: "📝 لخّصها وركّز على المهم", words: ["المهم للاختبار", "وش اركز عليه", "ركز على المهم", "لخصها وركز على المهم", "لخصها", "لخصه", "لخص", "ملخص", "لخص لي"] },
  { id: "simplify", label: "💡 اشرحها أبسط", words: ["اشرحها ابسط", "ابسط", "بسطها", "بسطها لي", "اسهل", "شرح ابسط"] },
  { id: "lang", label: "🌍 بلغة ثانية", words: ["بلغه ثانيه", "لغه ثانيه", "ترجمها", "ترجم", "ترجمها لي", "ترجمه"] },
  { id: "draw", label: "🖼️ ارسمها لي", words: ["ارسمها", "ارسمها لي", "ارسم لي", "ارسم", "رسمه", "رسمه توضيحيه"] },
] as const;

/** The conversation's own next moves in «صديق المذاكرة» (free unless they say otherwise: صادق only listens until the student speaks). */
export const TALK_BUDDY = [
  { id: "mine", label: "🗣️ أشرحها لك أنا", words: ["اشرحها لك", "بشرحها لك", "خلني اشرح", "خلني اشرحها", "اشرحها لك انا"] },
  { id: "page", label: "📸 صفحة ثانية", words: ["صفحه ثانيه", "صفحه جديده", "الصفحه الثانيه"] },
] as const;

/** A picture (or a file of a few pages) just arrived in the conversation: what to do with it. `say`: what صادق is asked. */
export const TALK_PICTURE = [
  { id: "explainthis", label: "💡 اشرح لي هذي", words: ["اشرح لي هذي", "اشرح هذي", "اشرحها", "اشرح", "اشرحها لي"], say: "اشرح لي هذي ببساطة." },
  { id: "fixthis", label: "✍️ صحّح حلي", words: ["صحح حلي", "صحح", "صححه", "هذا حلي", "شيك حلي", "صحح لي"], say: "هذا حلي في الصورة. صححه لي سؤال سؤال، وقول لي وين نقاط ضعفي وقوتي وليش الجواب الصح صح." },
  { id: "quiz", label: "🎯 اختبرني فيها", words: ["اختبرني فيها", "اختبرني", "اختبار"], say: "" },
] as const;

/** Under a correction. `say`: what صادق is asked (a reply); without it the site goes on by itself. */
export const TALK_AFTER_CHECK = [
  { id: "weakquiz", label: "🎯 اختبار على نقاط ضعفي", words: ["اختبار على نقاط ضعفي", "اختبرني في نقاط ضعفي", "نقاط ضعفي"] },
  { id: "weakexplain", label: "💡 اشرح لي اللي غلطت فيه", words: ["اشرح لي اللي غلطت فيه", "اشرح اخطايي", "اشرح نقاط ضعفي", "اشرح لي نقاط ضعفي"], say: "اشرح لي النقاط اللي غلطت فيها ببساطة ومثال على كل وحدة." },
  { id: "harder", label: "🔥 أصعب شوي", words: ["اصعب", "اصعب شوي", "ابي اصعب", "اختبار اصعب"] },
] as const;

/** The test as a sheet to print (no model: free). */
export const SHEET_OPTION = { id: "sheet", label: "🖨️ ورقة الاختبار PDF", words: ["ورقه الاختبار", "اطبع الاختبار", "الاختبار pdf", "ورقه الاختبار pdf"] } as const;

export type TalkStep = "purpose" | "level" | "source" | "material" | "pages" | "topic" | "want" | "lang" | "diff" | "gift" | "go" | "working" | "done";

export interface TalkOption {
  id: string;
  label: string;
  /** one short line under the button's words (the opening's four) */
  hint?: string;
  /** which row it stands in: the opening's four, going on studying, or turning the result into a file */
  group?: "main" | "study" | "file";
}

/** A correction: every question with the student's answer, the right one and WHY it is right, then the strong and weak points. */
export interface TalkCheck {
  /** 0–100 */
  percent: number;
  items: { n: number; question: string; yours: string; mark: "right" | "partly" | "wrong"; correct: string; why: string }[];
  strong: string[];
  weak: string[];
}

/** A drawing made in code (src/lib/jawad/student/drawing.ts). */
export interface TalkDrawing {
  kind: "steps" | "cycle" | "tree" | "compare";
  title: string;
  nodes: { label: string; note: string; icon: string }[];
}

export interface TalkMsg {
  id: string;
  role: "user" | "sadiq";
  text: string;
  at: string;
  /** buttons under the message (the same words typed count) */
  options?: TalkOption[];
  /** a price to agree to before a paid step runs */
  quote?: { coins: number; what: string; /** taken from the student's free limit (a gift code), not from the wallet */ gift?: { left: number } };
  /** the written result (an output of the project: its content is the document) */
  result?: { outputId: string };
  /** something made from the result: an output of the project (slides, audio…) or the explainer video */
  made?: { make: MakeId; outputId?: string; jobId?: string };
  /** a running paid step */
  jobId?: string;
  /** a test to answer here (an output of the project: its content the questions) */
  quiz?: { outputId: string };
  /** the student explained it back: whether they have it right */
  verdict?: "right" | "partly" | "wrong";
  /** a corrected solution */
  check?: TalkCheck;
  /** a drawing with the reply */
  drawing?: TalkDrawing;
  /** what a paid reply really took (halalas) */
  coins?: number;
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
  /** on the way to a test, or to «صديق المذاكرة» ("" = to a written result) */
  mode: "" | "test" | "buddy";
  /** the student agreed to talk (what a reply costs was shown once) */
  buddy: boolean;
  /** …agreed to while a code's free limit paid: once it is spent, the price is said again */
  gifted: boolean;
  /** the language asked for (a TALK_LANGS id, or its name in the student's words); "" = not asked */
  lang: string;
  diff: DiffId | "";
  /** how many questions ("0" = QUIZ_COUNT) */
  count: number;
  /** the next paid step works on the latest result instead of the files */
  from: "" | "result";
  /** the sources the work is on now (a picture that just arrived); [] = all of them */
  take: string[];
  /** the sources already worked on: anything else that is ready is new */
  used: string[];
  /** the latest test, and the points missed in it */
  quizId: string;
  weak: string;
  /** where the talk goes back to after a side question (the code, a language or a difficulty asked after the result) */
  back: TalkStep | "";
  /** begun before signing in (student-guest.ts): the talk is open already, though nothing was made or agreed to yet */
  open?: boolean;
}

export type TalkPending = (
  | { action: "read" }
  | { action: "make"; make: MakeId; text?: string }
  | { action: "link"; url: string }
  | { action: "find"; sourceId: string }
  | { action: "quiz" }
  /** «صديق المذاكرة»: the price of a reply agreed to once; `say`: what the student already said (answered right after) */
  | { action: "buddy"; say?: string }
  /** the written answers of a test, read by صادق (the choices are marked free) */
  | { action: "grade"; outputId: string; answers: Record<string, string> }
) & {
  /** the price was said to come from the student's free limit: if it no longer covers it, the price is said again */
  gift?: boolean;
};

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

/** A label without its picture, as it is compared. */
const bare = (label: string) => plain(label.replace(/^[^\p{L}\p{N}]+/u, ""));

/** The option a message picks: its id sent with the press, or its label / id typed (whole words). */
export function matchOption(text: string, options: readonly { id: string; label: string; words?: readonly string[] }[], pick?: string): string | null {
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

/** Like matchOption, but the option whose matching words are the LONGEST wins («اختبار على نقاط ضعفي» over «اختبار»). */
export function bestOption(text: string, options: readonly { id: string; label: string; words?: readonly string[] }[], pick?: string, exact = false): string | null {
  if (pick && options.some((o) => o.id === pick)) return pick;
  const t = bare(text);
  if (!t) return null;
  let best: { id: string; n: number } | null = null;
  for (const o of options)
    for (const name of [bare(o.label), ...(o.words ?? []).map(plain)])
      if (name && (exact ? t === name : ` ${t} `.includes(` ${name} `)) && (!best || name.length > best.n)) best = { id: o.id, n: name.length };
  return best?.id ?? null;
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

/** The buttons of the last question asked (after the code, the talk goes on from them). */
export const askedOptions = (s: Pick<TalkState, "messages">) => [...s.messages].reverse().find((m) => m.options?.length && m.options[0].id !== "skip")?.options ?? [];

/** Files longer than this are asked «وش أقرا منه؟»; shorter ones are read whole. */
export const ASK_PAGES_ABOVE = 4;

const id = () => (globalThis.crypto?.randomUUID?.() ?? `${Date.now()}${Math.random()}`).replace(/[^A-Za-z0-9]/g, "").slice(0, 16);
const now = () => new Date().toISOString();
export const sadiq = (text: string, more: Partial<TalkMsg> = {}): TalkMsg => ({ id: id(), role: "sadiq", text, at: now(), ...more });
export const userMsg = (text: string): TalkMsg => ({ id: id(), role: "user", text, at: now() });

export const OPENING = "السلام عليكم، أنا صادق 📚 وش تبي تسوي اليوم؟ اختر أو اكتب طلبك بكلامك.";

/** The opening's buttons: the reel's four first, then the other purposes («فهم وشرح» is «اشرح لي ببساطة»), then the code. */
export const OPENING_OPTIONS: TalkOption[] = [
  ...(["summarize", "simplify", "test", "buddy"] as const).map((x) => {
    const o = TALK_OPENERS.find((y) => y.id === x)!;
    return { id: o.id as string, label: o.label as string, hint: o.hint as string, group: "main" as const };
  }),
  ...TALK_PURPOSES.filter((p) => p.id !== "understand").map((p) => ({ id: p.id, label: p.label })),
  { id: GIFT_OPTION.id, label: GIFT_OPTION.label },
];

export function newTalk(): TalkState {
  return {
    v: 1, step: "purpose", purpose: "", purposeNote: "", level: "", source: "", pages: {}, focus: "", want: "", ask: "", outputId: "", pending: null,
    mode: "", buddy: false, gifted: false, lang: "", diff: "", count: 0, from: "", take: [], used: [], quizId: "", weak: "", back: "",
    messages: [sadiq(OPENING, { options: OPENING_OPTIONS })],
  };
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
    : sadiq("وش تبي أطلع لك؟ اختر أو اكتب طلبك بالضبط (مثل: «لخصها بنقاط قصيرة»).", { options: [...TALK_WANTS.map((w) => ({ id: w.id, label: w.label })), ...WANT_MORE.map((w) => ({ id: w.id, label: w.label }))] });
/** Beside the written results: be tested on it, or study it together. */
const WANT_MORE = [
  { id: "quiz", label: "🎯 اختبرني", words: ["اختبرني", "اختبرني فيها", "كويز"] },
  { id: "buddy", label: "🤝 ذاكر معي", words: ["ذاكر معي", "نذاكر", "صديق المذاكره"] },
] as const;

export const askLang = () =>
  sadiq("بأي لغة أشرحها؟\nإذا الدرس إنجليزي وأنت (أو ولدك) ما تعرف إنجليزي، اختر «العربي + الإنجليزي»: أشرح بالعربي، وكل كلمة إنجليزية معها معناها ونطقها.", { options: TALK_LANGS.map((l) => ({ id: l.id, label: l.label })) });
export const askDiff = () => sadiq(`وش تبي صعوبة الاختبار؟ (${QUIZ_COUNT} أسئلة، وإذا تبي أكثر اكتب مثل: «صعب، ١٠ أسئلة»)`, { options: TALK_DIFFS.map((d) => ({ id: d.id, label: d.label })) });
const askTopic = () => sadiq("في وش أختبرك؟ اكتب الموضوع أو الدرس (مثل: «الكسور»، «الحرب العالمية الأولى»)، أو ارفع صفحاته أو صوّرها من 📎 وأسألك منها هي.", { options: [{ id: "files", label: "📎 أرفع صفحات الدرس" }] });
export const askCode = () => sadiq("اكتب الكود هنا 👇", { options: [{ id: "skip", label: "كمّل بدون كود" }] });

/** The sources the work is on: the ones just taken up, else every ready one. */
export const working = <T extends TalkSource>(s: TalkState, sources: T[]): T[] => sources.filter((x) => x.status === "ready" && (!s.take.length || s.take.includes(x.id)));

/** After the material (or its pages): the pages of the next long PDF, then what is still to ask (or the price, when all is known). */
export function moveOn(s: TalkState, sources: TalkSource[]) {
  const ask = s.from === "result" ? undefined : pagesToAsk(s, sources)[0];
  if (ask) {
    s.step = "pages";
    s.messages.push(askPages(ask));
    return;
  }
  if (s.mode === "test") {
    if (s.from !== "result" && !working(s, sources).length && !s.focus) {
      s.step = "topic";
      s.messages.push(askTopic());
    } else if (!s.diff) {
      s.step = "diff";
      s.messages.push(askDiff());
    } else s.step = "go";
    return;
  }
  if (s.mode === "buddy") {
    s.step = "go";
    return;
  }
  s.step = "want";
  if (s.purpose === "ask" && s.ask) {
    s.step = "go";
    s.want = "answer";
  } else if (s.want) wanted(s);
  else s.messages.push(wantQuestion(s));
}

/** What to write is known: an explanation is asked its language first (free), anything else is ready for its price. */
function wanted(s: TalkState) {
  if (s.want === "explain" && !s.lang) {
    s.step = "lang";
    s.messages.push(askLang());
  } else s.step = "go";
}

/** The PDF files long enough to ask which pages to read, without an answer yet. */
export const pagesToAsk = (s: TalkState, sources: TalkSource[]) => working(s, sources).filter((x) => x.kind === "pdf" && x.pages > ASK_PAGES_ABOVE && !s.pages[x.id]);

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
export function advance(s0: TalkState, input: { text?: string; pick?: string; event?: "material" }, sources: TalkSource[]): { state: TalkState; pasted?: string; link?: string; find?: string; code?: string } {
  const s: TalkState = { ...s0, pages: { ...s0.pages }, messages: [...s0.messages] };
  const text = String(input.text ?? "").trim();
  const said = (t: string) => t && s.messages.push(userMsg(t));
  const ready = sources.filter((x) => x.status === "ready");
  const next = () => moveOn(s, sources);

  // a page photographed (or a file sent) in the middle of the conversation: what to do with it is asked at once
  if (input.event === "material" && s.step === "done") {
    let fresh = ready.filter((x) => !s.used.includes(x.id));
    // a talk from before this was kept: only its newest file is new
    if (!s.used.length && s.outputId) fresh = fresh.slice(-1);
    if (!fresh.length) return { state: s };
    s.take = fresh.map((x) => x.id);
    if (fresh.every((x) => x.kind === "image" || (x.kind === "pdf" && x.pages <= ASK_PAGES_ABOVE))) {
      const last = s.messages[s.messages.length - 1];
      // several pictures sent together arrive one by one: one question for all of them
      if (last?.role === "sadiq" && last.options?.[0]?.id === TALK_PICTURE[0].id) s.messages.pop();
      s.messages.push(sadiq(fresh.length > 1 ? `وصلتني ${fresh.length} صفحات 📸 وش تبي أسوي فيها؟` : "وصلتني 📸 وش تبي أسوي فيها؟ اختر أو اكتب (مثل: «اشرح لي هذي»).", { options: pictureOptions() }));
      return { state: s };
    }
    // a long file: a new material, asked about like the first one (its pages, then what to make)
    Object.assign(s, { mode: "", from: "", want: "", ask: "", focus: "", source: "files" });
    next();
    return { state: s };
  }

  // a file arriving later (more files, a transcript finished): only a long PDF without pages chosen changes anything
  if (input.event === "material" && s.step !== "source" && s.step !== "material" && s.step !== "topic") {
    const ask = s.step === "want" || s.step === "lang" || s.step === "diff" || s.step === "go" ? pagesToAsk(s, sources)[0] : null;
    if (ask) {
      s.step = "pages";
      s.messages.push(askPages(ask));
    }
    return { state: s };
  }

  switch (s.step) {
    case "purpose": {
      const optionLabel = OPENING_OPTIONS.find((p) => p.id === input.pick)?.label ?? TALK_PURPOSES.find((p) => p.id === input.pick)?.label;
      said(text || optionLabel || "");
      const m = matchOpening(text, input.pick);
      if (m?.gift) {
        s.back = "purpose";
        s.step = "gift";
        s.messages.push(askCode());
        return { state: s };
      }
      // one of the reel's four: what to do is known already, only the level (and what is missing) is asked
      const opener = m?.opener ? TALK_OPENERS.find((o) => o.id === m.opener)! : null;
      if (opener) {
        s.purpose = opener.purpose;
        if (opener.id === "test") {
          s.mode = "test";
          const t = readTestAsk(text);
          s.diff = t.diff;
          s.count = t.count;
          s.focus = t.topic;
        } else if (opener.id === "buddy") s.mode = "buddy";
        else s.want = opener.id === "summarize" ? "summary" : "explain";
        // their own words beyond the button's are kept: they guide the writing
        if (opener.id !== "test" && text && plain(text) !== bare(opener.label)) s.purposeNote = text.slice(0, 1000);
        s.step = "level";
        s.messages.push(askLevel());
        return { state: s };
      }
      const p = m?.purpose;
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
      // a test or a study friend needs no file to start: a topic is enough (or a page photographed later)
      if (s.mode) {
        next();
        return { state: s };
      }
      s.step = "source";
      s.messages.push(askSource(s));
      return { state: s };
    }
    case "topic": {
      if (input.event === "material") {
        if (!ready.length) return { state: s };
        s.source = "files";
        next();
        return { state: s };
      }
      if (goBack(s, text)) return { state: s };
      said(text.length > 400 ? `${text.slice(0, 160)}…` : text || "أرفع صفحات الدرس");
      if (text.length > 300) {
        s.source = "text";
        s.step = "material";
        return { state: s, pasted: text };
      }
      if (input.pick === "files" || !text) {
        s.messages.push(sadiq("ارفعها أو صوّرها من زر 📎 تحت، وأسألك منها."));
        return { state: s };
      }
      const t = readTestAsk(text);
      s.focus = t.topic || text.slice(0, 300);
      if (t.diff) s.diff = t.diff;
      if (t.count) s.count = t.count;
      next();
      return { state: s };
    }
    case "diff": {
      if (goBack(s, text)) return { state: s };
      const t = readTestAsk(text);
      const d = TALK_DIFFS.find((x) => x.id === input.pick)?.id ?? t.diff;
      said(text || TALK_DIFFS.find((x) => x.id === input.pick)?.label || "");
      if (t.count) s.count = t.count;
      if (!d) {
        s.messages.push(sadiq("اختر الصعوبة: سهل، متوسط، أو صعب.", { options: TALK_DIFFS.map((x) => ({ id: x.id, label: x.label })) }));
        return { state: s };
      }
      s.diff = d;
      s.step = "go";
      return { state: s };
    }
    case "lang": {
      if (goBack(s, text)) return { state: s };
      const l = bestOption(text, TALK_LANGS, input.pick);
      said(text || TALK_LANGS.find((x) => x.id === input.pick)?.label || "");
      // a language is a word or two: a longer sentence is not taken for one
      if (l === "other" || (!l && (!text || plain(text).split(" ").length > 3))) {
        s.messages.push(sadiq("اكتب اسم اللغة (مثل: أوردو، فرنسي، فارسي) 👇"));
        return { state: s };
      }
      s.lang = l ?? text.slice(0, 60);
      s.step = "go";
      return { state: s };
    }
    case "gift": {
      const back = s.back || "purpose";
      if (input.pick === "skip" || !text || ["كمل بدون كود", "بدون كود", "كمل", "ما عندي", "ماعندي"].includes(plain(text))) {
        said(text || "كمّل بدون كود");
        s.step = back;
        s.back = "";
        s.messages.push(sadiq("تمام، كمّل 👇", { options: askedOptions(s) }));
        return { state: s };
      }
      said(text);
      return { state: s, code: text };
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
      said(text || [...TALK_WANTS, ...WANT_MORE].find((x) => x.id === input.pick)?.label || "");
      const more = s.purpose === "ask" || (s.source === "research" && !s.focus) || plain(text).split(" ").length > 6 ? null : matchOption(text, WANT_MORE, input.pick);
      if (more) {
        s.mode = more === "quiz" ? "test" : "buddy";
        const t = readTestAsk(text);
        if (t.diff) s.diff = t.diff;
        if (t.count) s.count = t.count;
        next();
        return { state: s };
      }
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
        wanted(s);
        return { state: s };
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

const NO = ["لا", "خلاص", "الغ", "الغاء", "الغي", "رجوع", "ارجع", "ما ابي", "ماابي", "بعدين", "cancel", "no"].map(plain);
/** «خلاص», «ما أبي»: out of a question asked after a result, back to the conversation. */
function goBack(s: TalkState, text: string) {
  if (s.back !== "done" || !NO.includes(plain(text))) return false;
  s.messages.push(userMsg(text));
  s.step = "done";
  s.back = "";
  s.mode = "";
  s.messages.push(sadiq("تمام. وش تبي بعد؟", { options: afterOptions(s) }));
  return true;
}

/** One line of what the paid step will do, for the price message. */
export function goLine(s: TalkState, sources: TalkSource[]) {
  const lang = s.lang && s.want !== "answer" ? ` (${langLabel(s.lang)})` : "";
  const extra = s.want === "summary" ? "، ومعه «ركّز على هذي قبل الاختبار»" : s.want === "explain" ? " مع رسمة توضيحية" : "";
  const what = s.want === "answer" ? "أجاوب سؤالك" : s.want === "custom" ? `أسوي طلبك${lang}` : `أكتب لك ${TALK_WANTS.find((w) => w.id === s.want)?.label ?? "النتيجة"}${lang}${extra}`;
  if (s.from === "result") return `من النتيجة اللي فوق ${what} هنا في المحادثة.`;
  const ready = working(s, sources);
  const read = ready.length
    ? ready.map((x) => (x.kind === "pdf" ? `«${x.name}»: ${pagesLabel(s.pages[x.id] ?? "all", x.pages)}` : `«${x.name}»`)).join("، ")
    : s.source === "research"
      ? "مصادر موثوقة من البحث"
      : "";
  return `${read ? `بقرا ${read} و` : ""}${what} هنا في المحادثة. بعدها تقدر تحوله PDF أو Word أو عرض أو صوت أو فيديو شرح، إذا تبي.`;
}

/** The buttons that only turn a result into something else. */
export const MAKE_OPTIONS: TalkOption[] = TALK_MAKES.map((m) => ({ id: m.id, label: m.label }));

/** The recording and the video explain; the rest are files. */
const STUDY_MAKES: readonly MakeId[] = ["audio", "video"];

/**
 * The buttons under a result: going on studying first (the reel's promises again: test me, study with me, simpler,
 * another language, a drawing, a voice, a video), then the files, then the code. Nothing already true of the result is
 * offered (a summary is not summarised again).
 */
export function afterOptions(s: Pick<TalkState, "want" | "outputId" | "buddy">): TalkOption[] {
  const study = (id: string, label: string): TalkOption => ({ id, label, group: "study" });
  if (!s.outputId) return [study("quiz", "🎯 اختبرني"), ...TALK_BUDDY.map((b) => study(b.id, b.label)), { id: GIFT_OPTION.id, label: GIFT_OPTION.label }];
  return [
    study("quiz", "🎯 اختبرني"),
    ...TALK_NEXT.filter((n) => (n.id !== "summarize" || s.want !== "summary") && (n.id !== "buddy" || !s.buddy)).map((n) => study(n.id, n.label)),
    ...TALK_MAKES.filter((m) => STUDY_MAKES.includes(m.id)).map((m) => study(m.id, m.label)),
    ...TALK_MAKES.filter((m) => m.id !== "quiz" && !STUDY_MAKES.includes(m.id)).map((m): TalkOption => ({ id: m.id, label: m.label, group: "file" })),
    { id: GIFT_OPTION.id, label: GIFT_OPTION.label },
  ];
}
export const buddyOptions = (): TalkOption[] => [{ id: "mine", label: TALK_BUDDY[0].label }, { id: "quiz", label: "🎯 اختبرني" }, { id: "draw", label: "🖼️ ارسمها لي" }, { id: "page", label: TALK_BUDDY[1].label }];
export const pictureOptions = (): TalkOption[] => TALK_PICTURE.map((p) => ({ id: p.id, label: p.label }));
export const checkOptions = (weak: boolean): TalkOption[] => TALK_AFTER_CHECK.filter((o) => weak || o.id === "harder").map((o) => ({ id: o.id, label: o.label }));

/** A request to MAKE something, told from a sentence that only mentions it («سرعة الصوت ٣٤٠، عدل؟» asks for no recording). */
const MAKE_VERBS = ["سو", "سوي", "سولي", "سوه", "سوها", "ابي", "ابيها", "ابيه", "ابغي", "ابغا", "ابغاها", "اريد", "ودي", "حول", "حوله", "حولها", "اعطني", "عطني", "اعطيني", "عطيني", "جهز", "نزل", "نزله", "طلع", "طلعه", "اصنع", "اعمل", "خله", "خلها", "ممكن", "اختبرني", "ترجم", "ترجمها", "make", "give", "i want"].map(plain);
const ASKS_IF_RIGHT = /(?:^|\s)(?:عدل|صح|صحيح|صحيحه|مضبوط|تمام|right|correct)\s*$/;
const ASKS = /^(?:وش|شو|شنو|ايش|ليش|ليه|لماذا|كيف|شلون|ما|من|متي|وين|اين|هل|كم|يعني|what|why|how|when|where|who)\s/;
export function isCommand(text: string) {
  const t = plain(text);
  if (!t || ASKS_IF_RIGHT.test(t) || ASKS.test(t)) return false;
  const words = t.split(" ");
  return words.length <= 3 || (words.length <= 12 && MAKE_VERBS.some((v) => ` ${t} `.includes(` ${v} `)));
}

/** A word shaped like a gift code («EK14»): letters then two digits or more, nothing else («CO2» is chemistry). */
export const looksLikeCode = (text: string) => /^[A-Za-z]{2,10}-?\d{2,6}$/.test(asciiDigits(text).trim());

// ───────────────────────────── the conversation (after a result, or in «صديق المذاكرة») ─────────────────────────────

/** What the student's message (or press) asks for once the talk is open. The server prices and runs it. */
export type TalkMove =
  | { do: "make"; make: MakeId }
  | { do: "sheet" }
  | { do: "read"; want: "summary" | "explain"; lang?: string }
  | { do: "lang" }
  | { do: "quiz"; weak: boolean; harder: boolean; diff: DiffId | ""; count: number; topic: string }
  | { do: "buddy" }
  | { do: "mine" }
  | { do: "page" }
  | { do: "gift" }
  | { do: "say"; text: string };

const DONE_OPTIONS: { id: string; label: string; words: readonly string[]; say?: string }[] = [...TALK_AFTER_CHECK, ...TALK_PICTURE.filter((p) => p.id !== "quiz"), ...TALK_NEXT, ...TALK_BUDDY, SHEET_OPTION, GIFT_OPTION, ...TALK_MAKES];
/** The words of a button pressed in the conversation, as the student's own message. */
export const doneLabel = (pick?: string) => DONE_OPTIONS.find((o) => o.id === pick)?.label.replace(/^[^\p{L}\p{N}]+/u, "") ?? "";
const DRAW_SAY = "ارسم لي الفكرة الأساسية رسمة توضيحية.";

/**
 * Every button works typed: the exact words of a button on the screen first, then of any button, then a short request
 * that names one («أبي ملف وورد»); anything else is said to صادق.
 */
export function doneMove(s: Pick<TalkState, "messages" | "quizId" | "want" | "outputId">, input: { text?: string; pick?: string }): TalkMove {
  const text = String(input.text ?? "").trim();
  const shown = [...s.messages].reverse().find((m) => m.options?.length)?.options?.map((o) => o.id) ?? [];
  const known = DONE_OPTIONS.filter((o) => o.id !== "sheet" || s.quizId);
  const id =
    (input.pick && known.find((o) => o.id === input.pick)?.id) ||
    bestOption(text, known.filter((o) => shown.includes(o.id)), undefined, true) ||
    bestOption(text, known, undefined, true) ||
    (isCommand(text) ? bestOption(text, known.filter((o) => o.id !== "summarize" || s.want !== "summary")) : null);
  // a language named by itself, or with a request («ترجمها للإنجليزي», «بالعربي والإنجليزي»)
  const lang = text && (id === "lang" || (!id && plain(text).split(" ").length <= 3 && isCommand(text))) ? bestOption(text, TALK_LANGS.filter((l) => l.id !== "other")) : null;
  if (lang) return { do: "read", want: "explain", lang };
  switch (id) {
    case null:
    case undefined:
    case "":
      return { do: "say", text };
    case "quiz":
    case "weakquiz":
    case "harder": {
      const t = readTestAsk(text);
      return { do: "quiz", weak: id === "weakquiz", harder: id === "harder", diff: id === "harder" ? "" : t.diff, count: t.count, topic: id === "quiz" ? t.topic : "" };
    }
    case "summarize":
      return { do: "read", want: "summary" };
    case "simplify":
      return { do: "read", want: "explain" };
    case "draw":
      return { do: "say", text: text && bestOption(text, known, undefined, true) !== "draw" ? text : DRAW_SAY };
    case "sheet":
    case "lang":
    case "buddy":
    case "mine":
    case "page":
    case "gift":
      return { do: id };
    case "explainthis":
    case "fixthis":
    case "weakexplain":
      return { do: "say", text: DONE_OPTIONS.find((o) => o.id === id)!.say! };
    default:
      return { do: "make", make: id as MakeId };
  }
}

/** The next difficulty up («أصعب شوي»). */
export const harderThan = (d: DiffId | ""): DiffId => (d === "easy" ? "medium" : "hard");
