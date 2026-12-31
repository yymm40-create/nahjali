// «ثواني الدورة»: whoever has the anime course open on his account writes its code in «ستوديو الأنمي» and gets a few free
// seconds of HappyWan, once (the owner, 31 December 2026). The numbers, the counting and the words. Pure: the server
// (src/lib/film/course-offer.ts, course-seconds.ts), the pages and tests/film/course-seconds.test.ts.
// The code itself is NEVER written here or anywhere in the repository (it is public): the owner sets it in /admin.

import { VIDEO_MODELS, videoCostUsd, type VideoModel, type VideoResolution } from "./film";

export const COURSE_SECONDS = {
  /** free seconds for one account, once (what an account got stays as it was when this changes) */
  total: 10,
  model: "happy-wan" as VideoModel,
  resolution: "480p" as VideoResolution,
} as const;

/** What one student can cost the platform at most, in dollars. */
export const COURSE_SECONDS_USD = videoCostUsd(COURSE_SECONDS.model, COURSE_SECONDS.resolution, COURSE_SECONDS.total);

/** The offer as the owner set it. */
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

/** One generation as the page and the server count it. */
export interface CourseGen {
  model: VideoModel;
  seconds: number;
  /** seconds of the plan video and of the real people's videos that go with it (the provider bills them like its own) */
  plan?: number;
  person?: number;
}

export const courseTakes = (model: VideoModel, resolution: string) => model === COURSE_SECONDS.model && resolution === COURSE_SECONDS.resolution;

/** The seconds the provider bills for a generation, whole: the video's own and every reference video's. */
export const billedSeconds = (g: CourseGen) =>
  Math.max(3, Math.min(VIDEO_MODELS[g.model].maxSeconds, Math.round(g.seconds))) + Math.ceil((g.plan ?? 0) - 1e-6) + Math.ceil((g.person ?? 0) - 1e-6);

export interface CourseQuote {
  /** free seconds these generations take */
  free: number;
  /** seconds of them that are paid as usual */
  paid: number;
  /** what the paid part costs at the provider, in dollars (the page turns it into the site's price) */
  usd: number;
}

/** What these generations take from the free seconds, and what stays to pay. */
export function courseQuote(gens: CourseGen[], resolution: VideoResolution, takes: number, left: number): CourseQuote {
  const q: CourseQuote = { free: 0, paid: 0, usd: 0 };
  for (const g of gens) {
    const of = billedSeconds(g);
    const usd = videoCostUsd(g.model, resolution, Math.max(3, Math.min(VIDEO_MODELS[g.model].maxSeconds, Math.round(g.seconds))), (g.plan ?? 0) + (g.person ?? 0));
    for (let i = 0; i < takes; i++) {
      const free = courseTakes(g.model, resolution) ? Math.min(left - q.free, of) : 0;
      q.free += free;
      q.paid += of - free;
      q.usd += usd * (1 - free / of);
    }
  }
  return q;
}

/** What a work's page knows about it. */
export interface CourseSecondsView {
  /** enter: the code can be written · have: seconds left · used: none left · closed: the course is not open on the account now */
  state: "enter" | "have" | "used" | "closed";
  left: number;
  /** the course's own page */
  link: string;
  /** a running pass or plan makes HappyWan free already: these seconds stay for later */
  pass: boolean;
}

/** One clear line for each refusal. */
export const COURSE_SAYS = {
  off: "كود الدورة مقفل الحين.",
  word: "الكود غير صحيح. اكتبه مثل ما انقال لك في الدورة.",
  empty: "اكتب كود الدورة.",
  course: "لازم الدورة تكون مفعّلة على هذا الحساب عشان يشتغل الكود. ادخل بنفس الإيميل اللي اشتركت فيه، أو اشترك من صفحة الدورة.",
  again: "استخدمت كود الدورة من قبل، وهو مرة وحدة لكل حساب.",
  changed: "ثوانيك المجانية تغيّرت، وما انخصم منك شي. حدّث الصفحة وشوف السعر من جديد.",
  busy: "ما قدرنا نتأكد من ثوانيك المجانية الحين. جرّب بعد شوي.",
} as const;
