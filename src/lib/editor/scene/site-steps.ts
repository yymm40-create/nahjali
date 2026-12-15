// «خطوات موقعنا» (the owner, 15 Dec 2026: «لما أتكلم عن طريقة صناعة فيلم سينمائي أو إعلان… أبيه يمشي على الخطوات نفسها،
// على نفس دسكتوب الشخص… نبيه يبحث كأنك أنت»): when the person's words (or the brief) are about one of JAWAD AI's own
// features, the motion lab is told that feature's REAL steps (from the platform's knowledge) and gets pictures of its
// pages taken in the person's own account (components/jawad/editor/site-shots.ts). Pure.

export interface SiteFeature {
  id: string;
  ar: string;
  /** what the person may say about it */
  says: RegExp;
  /** the pages whose pictures show its steps (same site), in the order of the journey */
  pages: { path: string; label: string }[];
  /** the knowledge section that tells its steps: the line starting with this, and its sub-lines */
  section: string;
}

export const SITE_FEATURES: SiteFeature[] = [
  { id: "ad", ar: "إعلان في الفيلم السينمائي", says: /اعلان|إعلان|استوديو الإعلانات|براند/, pages: [{ path: "/jawad-ai/film", label: "الفيلم السينمائي (مشاريعك)" }, { path: "/jawad-ai/film/new", label: "عمل جديد — فيه بطاقة «📣 إعلان»" }], section: "3. «الفيلم السينمائي»" },
  { id: "film", ar: "الفيلم السينمائي", says: /فيلم|افلام|أفلام|سينمائي|مشهد|السيناريست|صانع الشيت|المخرج|مسلسل/, pages: [{ path: "/jawad-ai/film", label: "الفيلم السينمائي (مشاريعك)" }, { path: "/jawad-ai/film/new", label: "فيلم جديد — اختيار النوع والقصة" }], section: "3. «الفيلم السينمائي»" },
  { id: "video", ar: "صناعة الفيديو", says: /صناعة الفيديو|سيدانس|seedance|وان ٣|wan|توليد فيديو|بكسفيرس|pixverse/i, pages: [{ path: "/jawad-ai/video", label: "صناعة الفيديو" }], section: "2. «صناعة الفيديو»" },
  { id: "images", ar: "الاستوديو الإبداعي", says: /الاستوديو الإبداعي|صناعة الصور|صورة|صور|نانو بنانا|جي بي تي/, pages: [{ path: "/jawad-ai/images", label: "الاستوديو الإبداعي" }], section: "1. «الاستوديو الإبداعي»" },
  { id: "editor", ar: "حيدرة كت", says: /حيدرة كت|حيدره كت|حيدرا|مونتاج|التايم ?لاين/, pages: [{ path: "/jawad-ai/editor", label: "حيدرة كت" }], section: "4. «حيدرة كت»" },
  { id: "content", ar: "صانع المحتوى", says: /صانع المحتوى|كاروسيل|باقر|محتوى/, pages: [{ path: "/jawad-ai/content", label: "صانع المحتوى" }], section: "9. «صانع المحتوى»" },
  { id: "designer", ar: "المصمم الذكي", says: /المصمم|كاظم|تصميم|بوستر/, pages: [{ path: "/jawad-ai/designer", label: "المصمم الذكي" }], section: "10. «المصمم الذكي»" },
  { id: "audio", ar: "صناعة الصوت", says: /صناعة الصوت|صوت|ايليفن|ElevenLabs/i, pages: [{ path: "/jawad-ai/audio", label: "صناعة الصوت" }], section: "5. «صناعة الصوت»" },
  { id: "student", ar: "الطالب الذكي", says: /الطالب الذكي|طالب|مذاكرة|دراسة/, pages: [{ path: "/jawad-ai/student", label: "الطالب الذكي" }], section: "6. «الطالب الذكي»" },
  { id: "unlimited", ar: "اللامحدود", says: /لامحدود|لا محدود|انلمتد|unlimited/i, pages: [{ path: "/jawad-ai/unlimited", label: "اللامحدود" }], section: "/jawad-ai/unlimited" },
];

/** The features the words are about, the clearest first (each feature once; at most 2). */
export function featuresIn(words: string): SiteFeature[] {
  const hits = SITE_FEATURES.map((f) => ({ f, n: (words.match(new RegExp(f.says.source, `g${f.says.flags.replace("g", "")}`)) ?? []).length })).filter((x) => x.n > 0);
  // «إعلان» inside a film talk is the ad path, so the plain film is dropped when the ad is there
  const ids = new Set(hits.map((h) => h.f.id));
  return hits
    .filter((h) => !(h.f.id === "film" && ids.has("ad")))
    .sort((a, b) => b.n - a.n)
    .slice(0, 2)
    .map((h) => h.f);
}

