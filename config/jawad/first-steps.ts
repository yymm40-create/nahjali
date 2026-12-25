// «ابدأ من هنا» — three ready starts on the home of an account that has made nothing yet (the owner, 25 December 2026).
// His numbers: 152 of 182 new accounts never generated anything, the studio's 72٪ left without writing a word, and the
// people's own answers ask for exactly these three (kids' stories, an occasion's announcement, a film scene) and «أتعلم
// خطوة بخطوة». Each start opens the picture studio with the idea already written — the cheapest first result there is,
// and free while the account still has its first picture. Pure: the page and the tests alike.

export interface FirstStep {
  id: "kids" | "occasion" | "scene";
  icon: string;
  title: string;
  line: string;
  /** the words written into the studio for them; they can change any of it before pressing */
  idea: string;
  tint: string;
}

export const FIRST_STEPS: readonly FirstStep[] = [
  {
    id: "kids",
    icon: "🧸",
    title: "قصة لطفلك",
    line: "أول صورة من قصة بطلها طفل. غيّر الوصف باسم طفلك وشكله.",
    idea: "صورة من قصة أطفال: ولد صغير يمسك فانوسًا مضيئًا ويمشي في غابة هادئة وقت الغروب ومعه قطة صغيرة، ستايل كرتون ثلاثي الأبعاد دافئ، ألوان زاهية وإضاءة ناعمة",
    tint: "#f472b6",
  },
  {
    id: "occasion",
    icon: "🕌",
    title: "إعلان مناسبة",
    line: "خلفية دعوة لمجلس أو مناسبة، وفيها مكان فاضي تكتب عليه.",
    idea: "خلفية بطاقة دعوة لمناسبة دينية: قبة ومنارة عند الغروب وفوانيس مضيئة وزخارف هندسية خفيفة، مساحة فاضية في النصف الأعلى للكتابة، بدون أشخاص وبدون أي كتابة، ألوان دافئة وإضاءة هادئة",
    tint: "#a78bfa",
  },
  {
    id: "scene",
    icon: "🎬",
    title: "مشهد من فيلم",
    line: "لقطة سينمائية من فكرتك، وبعدها تحرّكها فيديو.",
    idea: "لقطة سينمائية واسعة: ولد يقف على تل ويشوف مدينة قديمة عند الفجر، ضباب خفيف وإضاءة ذهبية من جهة الشمس، ألوان فيلم سينمائي وتفاصيل دقيقة",
    tint: "#22d3ee",
  },
];

export interface FirstStepLink extends FirstStep {
  href: string;
  /** the account still has its first picture: this start costs nothing */
  free: boolean;
}

/** Where each start goes: the picture studio with the idea written, on the free first picture while it is there. */
export function firstStepLinks(imagePath: string | null | undefined, freeImage: boolean): FirstStepLink[] {
  if (!imagePath) return [];
  return FIRST_STEPS.map((s) => ({ ...s, free: freeImage, href: `${imagePath}?${freeImage ? "welcomeFree=1&" : ""}from=first&idea=${encodeURIComponent(s.idea.slice(0, 500))}` }));
}
