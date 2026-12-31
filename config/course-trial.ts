// «تجربة الدورة»: whoever has the anime course open on his account writes its code in «ستوديو الأنمي» and tries the studio
// free for 24 hours from that moment, once (the owner, 31 December 2026: «له تجربة مجانية في ستوديو الأنمي، حدها ٤ صور
// مجانية، والردود مجانية، والفيديو هابي وان ١٥ ثانية ٤٨٠ الجودة، وله ٢٤ ساعة فقط من يفعل الكود»).
// The numbers and the words. The rules are the free film's own (config/anime-gift.ts), with these limits; the server is
// src/lib/film/course-trial.ts and tests/film/course-trial.test.ts tries it all.
// The code itself is NEVER written here or anywhere in the repository (it is public): the owner sets it in /admin.

import { ANIME_GIFT, giftRefusal, NOTHING_USED, type GiftLimits, type GiftView, type GiftWhy } from "./anime-gift";
import { VIDEO_MODELS, videoCostUsd, type VideoModel } from "./film";

export const COURSE_TRIAL = {
  /** from the person's own press on «فعّل الكود» */
  hours: 24,
  model: "happy-wan",
  resolution: "480p",
  /** the one free video, in seconds */
  seconds: 15,
  videos: 1,
  // one that failed does not count, but nothing is tried without end
  videoTries: 4,
  pictures: 4,
  pictureTries: 8,
  /** the pictures are the limit, not the people of the story */
  characters: Infinity,
  /** the replies are free; this only stops a machine or a day of pressing: dollars of real use, all works together */
  claudeUsd: ANIME_GIFT.claudeUsd,
} as const satisfies GiftLimits & { hours: number };

/** The most one student can cost the platform, in dollars: the video, every picture, and the whole of the writing. */
export const COURSE_TRIAL_USD = videoCostUsd(COURSE_TRIAL.model, COURSE_TRIAL.resolution, COURSE_TRIAL.seconds) + COURSE_TRIAL.pictures * 0.12 + COURSE_TRIAL.claudeUsd;

/** The code as the owner set it. */
export interface CourseOffer {
  on: boolean;
  word: string;
  /** the course that has to be open on the account */
  course: string;
}

/** A code as it is compared: letter case, spaces and Arabic digits make no difference. */
export const cleanWord = (v: unknown) =>
  String(v ?? "").replace(/[٠-٩]/g, (d) => String("٠١٢٣٤٥٦٧٨٩".indexOf(d))).replace(/\s+/g, "").toLowerCase().slice(0, 60);
export const validWord = (w: string) => /^[a-z0-9_-]{3,40}$/.test(w);

export function readCourseOffer(v: unknown): CourseOffer {
  const o = v && typeof v === "object" ? (v as Record<string, unknown>) : {};
  const word = cleanWord(o.word);
  const course = typeof o.course === "string" && /^[0-9a-f-]{36}$/i.test(o.course) ? o.course.toLowerCase() : "";
  const ready = validWord(word) && !!course;
  return { on: o.on === true && ready, word: validWord(word) ? word : "", course };
}

/** What the studio shows of it when it does not run: the code can be written · it ended · the course is not open any more. */
export interface CourseTrialView {
  state: "enter" | "over" | "closed";
  /** the course's own page */
  link: string;
}

const MODEL = VIDEO_MODELS[COURSE_TRIAL.model].label;
/** Why a step is not part of the trial (the page offers to do it from the wallet beside it). */
export const TRIAL_WHY: Record<GiftWhy, string> = {
  over: "انتهت تجربتك المجانية، وهذا ينخصم من رصيدك.",
  used: "استخدمت كود الدورة من قبل، وهو مرة وحدة لكل حساب.",
  full: "كود الدورة مقفل الحين.",
  device: "كود الدورة مرة وحدة لكل شخص.",
  busy: "ما قدرنا نتأكد من تجربتك المجانية الحين. جرّب بعد شوي.",
  model: `فيديو التجربة المجانية على ${MODEL} بس.`,
  resolution: `فيديو التجربة المجانية بجودة ${COURSE_TRIAL.resolution} بس.`,
  seconds: `فيديو التجربة المجانية أقصاه ${COURSE_TRIAL.seconds} ثانية.`,
  characters: "عدد الشخصيات أكثر من حد التجربة المجانية.",
  one: "استخدمت فيديو تجربتك المجانية، وهو فيديو واحد.",
  takes: "التجربة المجانية محاولة وحدة، اختر «محاولة» وحدة.",
  scenes: "التجربة المجانية فيديو واحد: ولّد مشهد واحد من «المشاهد»، أو الحلقة «بتوليد واحد» من «المخرج الذكي».",
  plan: "تخطيط المخرج، والتخطيط اللي ينرسل كفيديو، وفيديو الشخص مو من ضمن التجربة المجانية. اللقطات الجاهزة مجانية.",
  pictures: `خلصت صور تجربتك المجانية (${COURSE_TRIAL.pictures} صور).`,
  writing: "وصلت حد الردود المجانية في تجربتك.",
  sound: "الأصوات الجديدة ومونتاج الصوت مو من ضمن التجربة المجانية.",
};

/** One clear line for each refusal of the code. */
export const COURSE_SAYS = {
  off: "كود الدورة مقفل الحين.",
  word: "الكود غير صحيح. اكتبه مثل ما انقال لك في الدورة.",
  empty: "اكتب كود الدورة.",
  course: "لازم الدورة تكون مفعّلة على هذا الحساب عشان يشتغل الكود. ادخل بنفس الإيميل اللي اشتركت فيه، أو اشترك من صفحة الدورة.",
  again: TRIAL_WHY.used,
} as const;

/** What the director is told when he reads a new story of the trial: one short film its four pictures and one video can make. */
export const trialReadingNote = (total: number = COURSE_TRIAL.seconds) =>
  `حدود هذا الفيلم (لا تتعداها): حلقة وحدة، ومجموع ثواني كل المشاهد ${total} ثانية أو أقل، ومن مشهد إلى ٣ مشاهد. ومجموع العناصر كلها (شخصيات وأماكن وأغراض) ${COURSE_TRIAL.pictures} بالكثير، لأن له ${COURSE_TRIAL.pictures} صور بس: ابدأ بالشخصيات ثم المكان. إذا القصة أطول، خذ منها أقوى لحظة تنفهم بروحها واصنعها. إذا فيها ناس أو أغراض أكثر، خل الأهم عناصر والباقي ينذكر بالكلام في المشهد بدون عنصر.`;

/** Is the video «ولّد» would make now the trial's free one? (said on the button; the server decides again) */
export function trialVideoFree(gift: GiftView | null | undefined, gens: { model: VideoModel; seconds: number; plan: number }[], resolution: string, takes: number): boolean {
  if (gift?.kind !== "trial" || !gift.open || gift.videoUsed || gens.length !== 1) return false;
  const now = Date.now();
  const running = { start: new Date(now - 1).toISOString(), end: new Date(now + 60_000).toISOString(), films: 1 };
  return !giftRefusal(running, { kind: "video", model: gens[0].model, resolution, seconds: gens[0].seconds, characters: 0, takes, plan: gens[0].plan > 0 }, NOTHING_USED, now, COURSE_TRIAL);
}
