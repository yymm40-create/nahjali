// «الطالب الذكي» for someone who has not signed in (the owner, 23 December 2026: «المستخدم مباشرة تنفتح له المحادثة يكتب،
// ماينطلب منه تسجيل الدخول الا ٤ رسايل مجانية يرسلها هو، ماتشمل رسائل البي دي اف اكثر من ٥ صفحات»). The numbers, the words
// and where each message goes; shared by the page and the server, no server imports. The server counts and enforces
// (src/lib/jawad/student/guest.ts).

import { STUDENT } from "./student";
import { bestOption, FOCUS_NOTE, GIFT_OPTION, isCommand, looksLikeCode, OPENING_OPTIONS, plain, sadiq, TALK_AFTER_CHECK, TALK_BUDDY, TALK_MAKES, TALK_NEXT, TALK_OPENERS, TALK_PICTURE, type TalkMsg, type TalkOption } from "./student-talk";

export const GUEST = {
  /** messages of the visitor's own that صادق answers before asking them to sign in */
  free: 4,
  /** a PDF longer than this is read after signing in */
  pdfPages: 5,
  /**
   * answers one internet address gets in 24 hours, whatever cookies it sends: 50 visitors' worth, since a phone network puts
   * many people behind one address (an answer costs us about 2 to 4 cents)
   */
  perIpDay: 200,
  /** answers all visitors together get in 24 hours: past it everyone is asked to sign in (the bill's ceiling) */
  perDay: 3000,
  /** files and voice notes one visitor sends, and one address in 24 hours */
  files: 10,
  voices: 10,
  uploadsPerIpDay: 300,
  imageBytes: 12_000_000,
  pdfBytes: 25_000_000,
  /** the longest message (a pasted text included) */
  chars: 12_000,
  /** days a visitor's conversation is kept without signing in (the section's own rule) */
  keepDays: STUDENT.keepDays,
  cookie: "st_guest",
  api: "/api/jawad/student/guest",
  /** where signing in comes back to: the conversation moves to the account there */
  resume: `${STUDENT.base}/resume`,
} as const;

/** Why signing in is asked: the free messages are done, or this needs an account. */
export type GuestWhy = "free" | "busy" | "pdf" | "make" | "code" | "long" | "media";

export interface GuestLogin {
  why: GuestWhy;
  /** the message that waits for the account (answered there first) */
  text?: string;
  /** the file it is about */
  file?: { name: string; pages: number };
}

/** What the page shows (the server's answer to every action). */
export interface GuestView {
  messages: TalkMsg[];
  files: { id: string; kind: "image" | "pdf"; name: string; pages: number; ready: boolean }[];
  /** free messages left */
  left: number;
  login: GuestLogin | null;
  /** opens this conversation in another browser (the app's own browser refuses Google's sign-in); null until there is one */
  handoff: string | null;
}

const count = (n: number) => (n === 1 ? "رسالة مجانية وحدة" : n === 2 ? "رسالتين مجانيتين" : `${n} رسايل مجانية`);
/** «صفحتين»، «6 صفحات»، «40 صفحة». */
export const pagesWord = (n: number) => (n === 1 ? "صفحة وحدة" : n === 2 ? "صفحتين" : n <= 10 ? `${n} صفحات` : `${n} صفحة`);
/** The line under the message box. */
export const leftLine = (left: number) => (left > 0 ? (left === GUEST.free ? `أول ${GUEST.free} رسايل ببلاش، بدون تسجيل دخول.` : `باقي لك ${count(left)}.`) : "رسالتك الجاية تحتاج تسجيل دخول، وتكمل من نفس المكان.");

/** What صادق says when signing in is needed: short, with why. */
export function loginLine(l: GuestLogin): string {
  switch (l.why) {
    case "free":
      return `خلصت رسايلك المجانية (${GUEST.free}) 🌟\nسجّل دخولك وأكمل معك من نفس المكان: محادثتك وصورك ورسالتك هذي كلها محفوظة.`;
    case "busy":
      return "الضغط عالي على الرسايل المجانية الحين.\nسجّل دخولك وأكمل معك على طول، ورسالتك محفوظة.";
    case "pdf":
      return `«${l.file?.name ?? "ملفك"}» فيه ${pagesWord(l.file?.pages ?? GUEST.pdfPages + 1)}، والمجاني بدون تسجيل لين ${pagesWord(GUEST.pdfPages)}.\nسجّل دخولك وأقراه لك، ملفك محفوظ. أو صوّر الصفحة اللي تبيها وكمّل ببلاش.`;
    case "make":
      return "الملفات والصوت والفيديو تنحفظ في حسابك، فتحتاج تسجيل دخول.\nترجع لنفس المحادثة، وسعرها يطلع لك قبل لا تبدأ.";
    case "code":
      return "الكود يتفعّل على حسابك.\nسجّل دخولك وأفعّله لك هنا في نفس المحادثة.";
    case "long":
      return "نصك أطول من الرسالة المجانية.\nسجّل دخولك وأشتغل عليه كامل، ونصك محفوظ.";
    case "media":
      return "كتابة كلام الفيديو والتسجيلات تحتاج حساب.\nسجّل دخولك وارفعه هنا في نفس المحادثة. (رسالتك الصوتية القصيرة من 🎤 ببلاش.)";
  }
}

/** Asked to sign in, may they still go on without it? (not when the free messages are what ran out) */
export const mayGoOn = (l: GuestLogin | null) => !l || (l.why !== "free" && l.why !== "busy");

/** The first message's buttons for a visitor: the reel's four, and the gift code. */
export const guestOpening = (): TalkOption[] => OPENING_OPTIONS.filter((o) => o.group === "main" || o.id === GIFT_OPTION.id);

/** Under an answer: go on studying (each is a message), then what needs an account. */
export const guestOptions = (): TalkOption[] => [
  { id: "mine", label: TALK_BUDDY[0].label, group: "study" },
  { id: "quiz", label: "🎯 اختبرني", group: "study" },
  { id: "draw", label: "🖼️ ارسمها لي", group: "study" },
  { id: "simplify", label: "💡 اشرحها أبسط", group: "study" },
  ...TALK_MAKES.filter((m) => m.id === "video" || m.id === "audio" || m.id === "pdf").map((m): TalkOption => ({ id: m.id, label: m.label, group: "file" })),
];
export const guestCheckOptions = (weak: boolean): TalkOption[] => TALK_AFTER_CHECK.filter((o) => weak || o.id === "harder").map((o) => ({ id: o.id, label: o.label }));
export const guestPictureOptions = (): TalkOption[] => [...TALK_PICTURE.map((p) => ({ id: p.id as string, label: p.label as string })), { id: "sumthis", label: "📝 لخّصها وركّز على المهم" }];

/** What an opening card (or its words typed alone) asks for next: free, the site's own words. */
const OPENER_ASKS: Record<string, string> = {
  summarize: "تمام 📝 صوّر صفحاتك من 📎، أو الصق النص هنا، أو اكتب اسم الدرس. ألخصه لك وأقول لك على وش تركز.",
  simplify: "تمام 💡 اكتب اللي ما فهمته، أو صوّر الصفحة من 📎.\nإذا الدرس إنجليزي وتبيه بالعربي (أو باللغتين)، قول لي معه.",
  test: "تمام 🎯 في وش أختبرك؟ اكتب الدرس والصعوبة، مثل: «الكسور، متوسط». أو صوّر الصفحة من 📎 وأسألك منها.",
  buddy: "تمام 🤝 صوّر الصفحة من 📎 وقول «اشرح لي هذي».\nأو اشرحها لي أنت، كتابة أو بصوتك 🎤، وقول «عدل؟» وأقول لك وين الصح.",
};
const MINE = "تفضل، اشرحها لي بكلامك كأني ما أعرف عنها شي (اكتبها أو سجّلها بصوتك 🎤)، واختمها بـ «عدل؟».";

/** The buttons that are a message to صادق, in the visitor's words. */
const SAY: Record<string, string> = {
  quiz: "اختبرني في اللي تكلمنا عنه.",
  draw: "ارسم لي الفكرة الأساسية رسمة توضيحية.",
  simplify: "اشرحها لي أبسط، بمثال من الحياة.",
  weakquiz: "اختبرني على نقاط ضعفي.",
  weakexplain: "اشرح لي النقاط اللي غلطت فيها ببساطة ومثال على كل وحدة.",
  harder: "اختبرني مرة ثانية، أصعب شوي.",
};
const PAGE_SAY: Record<string, string> = {
  explainthis: "اشرح لي هذي ببساطة.",
  fixthis: TALK_PICTURE.find((p) => p.id === "fixthis")!.say,
  quiz: "اختبرني في هذي الصفحة.",
  sumthis: "لخّص لي هذي، وقول لي على وش أركز قبل الاختبار.",
};

export type GuestMove = { do: "ask"; said: string; reply: string } | { do: "login"; why: GuestWhy; text: string } | { do: "say"; text: string };

const words = (label: string) => label.replace(/^[^\p{L}\p{N}]+/u, "");

/**
 * Where a visitor's message (or press) goes: a free question of the site's, signing in, or صادق (one of the free
 * messages). `page`: a picture or a short file is waiting to be used. Every button works typed: its exact words.
 */
export function guestMove(input: { text?: string; pick?: string }, s: { page: boolean; begun: boolean }): GuestMove {
  const text = String(input.text ?? "").trim();
  const find = (list: readonly { id: string; label: string; words?: readonly string[] }[]) => (input.pick && !text ? (list.find((o) => o.id === input.pick)?.id ?? null) : bestOption(text, list, undefined, true));
  if (looksLikeCode(text) || find([GIFT_OPTION])) return { do: "login", why: "code", text: text || words(GIFT_OPTION.label) };
  if (s.page) {
    const p = find([...TALK_PICTURE, { id: "sumthis", label: "📝 لخّصها وركّز على المهم", words: ["لخصها", "لخص", "لخص لي", "لخص لي هذي", "ملخص"] }]);
    if (p) return { do: "say", text: PAGE_SAY[p] };
  }
  if (!s.page && !s.begun) {
    const o = find(TALK_OPENERS);
    if (o) return { do: "ask", said: words(TALK_OPENERS.find((x) => x.id === o)!.label), reply: OPENER_ASKS[o] };
  }
  const mine = find(TALK_BUDDY);
  if (mine) return { do: "ask", said: words(TALK_BUDDY.find((x) => x.id === mine)!.label), reply: mine === "mine" ? MINE : "صوّرها أو ارفعها من 📎 تحت." };
  // («سوها فيديو» after an answer is that button too)
  const make = find(TALK_MAKES) ?? (s.begun && isCommand(text) ? bestOption(text, TALK_MAKES) : null);
  if (make && make !== "quiz") return { do: "login", why: "make", text: text || words(TALK_MAKES.find((m) => m.id === make)!.label) };
  const next = find([...TALK_AFTER_CHECK, ...TALK_NEXT.filter((n) => n.id === "draw" || n.id === "simplify"), { id: "quiz", label: "🎯 اختبرني", words: ["كويز"] }]);
  if (next && s.begun) return { do: "say", text: SAY[next] };
  if (text.length > GUEST.chars) return { do: "login", why: "long", text };
  return { do: "say", text };
}

/** Asked to sign in for a long file, and they write on: is it about that file? («لخصه», «اشرح لي الفصل الأول منه») */
export const aboutFile = (text: string) => /(^|\s)(لخص|اشرح|اختبر|ترجم|حل|اقرا|سو|الملف|ملف|الكتاب|الفصل|الصفحه|صفحه|منه|فيه|عليه)/.test(plain(text));

/** A page arrived: what to do with it. */
export const pageAsk = (n: number) => sadiq(n > 1 ? `${n === 2 ? "وصلني الملفين" : `وصلتني ${n} ملفات`} 📸 وش تبي أسوي فيها؟` : "وصلتني 📸 وش تبي أسوي فيها؟ اختر أو اكتب (مثل: «اشرح لي هذي»).", { options: guestPictureOptions() });

/** Added to صادق's own instructions when he talks with a visitor: few messages, so each answer must stand on its own. */
export const GUEST_NOTE = `This student is trying you before signing in and has only a few messages, so make every reply useful by itself: answer straight away with your best reading of what they want, and never spend a reply on asking them to clarify.
- They ask for a SUMMARY: the important points as short bullets, then a line «**ركّز على هذي قبل الاختبار**» with 3 to 5 points likely to come up, each with why in a few words, and this one short line: «${FOCUS_NOTE.ar}»
- They ask for a TEST: write 4 numbered questions in "reply" (choices as أ / ب / ج / د on their own lines; easy, medium or hard as they asked, else medium), WITHOUT the answers, then ask them to send their answers typed or photographed. When the test in the earlier chat is what they are answering, it is a SOLUTION: correct it in "check".
- An English lesson and an Arabic reader: explain in Arabic, each key English word or sentence first, then its meaning and how it is said in Arabic letters.
- A PDF, Word, slides, a recording or a video is made after signing in: when they ask for one, say so in one line and still give what you can here in text.
"reply" is plain text for a phone: short paragraphs, «• » bullets, **bold** for the key words, no headings with #, no tables. Never mention how many messages they have.`;
