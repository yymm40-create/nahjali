// «تصويت محبوبة الباري» in «لأجل المهدي»: the three clips of the qasida «محبوبة الباري» people vote on. Pure data.
// The page is unlisted (/mahdi/vote): no link to it anywhere in the app, not for search engines, only its own address.
// The owner (29 November 2026): people vote on the clips, as the voting carousel shows them, not on the team's members.

export interface VoteClip {
  /** kept with each vote (the table's «performer» column): never rename one after voting starts */
  id: string;
  /** what people see: the same name the carousel gives it */
  name: string;
  /** the clip itself, the carousel's slide (public/mahdi/vote) */
  video: string;
  /** a still of it */
  poster: string;
}

export const VOTE_TITLE = "تصويت محبوبة الباري";
export const VOTE_LINE = "اسمع المقاطع الثلاثة واختر الأفضل صوتيًا";

// clip 1 = the 111 reel (كورال ١), clip 2 = the 340 reel (كورال ٢), clip 3 = the first reel (كورال ٣): the carousel's order
export const VOTE_CLIPS: VoteClip[] = [
  { id: "clip-1", name: "المقطع ١", video: "/mahdi/vote/clip-1.mp4", poster: "/mahdi/vote/clip-1.jpg" },
  { id: "clip-2", name: "المقطع ٢", video: "/mahdi/vote/clip-2.mp4", poster: "/mahdi/vote/clip-2.jpg" },
  { id: "clip-3", name: "المقطع ٣", video: "/mahdi/vote/clip-3.mp4", poster: "/mahdi/vote/clip-3.jpg" },
];

/** Votes sent while the page still listed the members (before the clips): only their names, for the results list. */
export const VOTE_OLD_CHOICES: Record<string, string> = {
  "hasan-qattan": "حسن القطان",
  "yusuf-owaishir": "يوسف العويشير",
  "mahmoud-bukhodor": "محمود بوخضر",
  hassoun: "حسن العويشير (حسّون)",
  "mhussain-bukhodor": "محمد حسين بوخضر",
  mubarak: "محمد المبارك",
  "yusuf-bukhodor": "يوسف بوخضر",
  "hasan-kuwaiti": "حسن الكويتي",
  "abdullah-qattan": "عبدالله القطان",
};

/** a vote from the public counts 1 point; from «الرواديد» 2 */
export const VOTE_POINTS = { public: 1, radood: 2 } as const;

export const VOTE_LIMITS = {
  name: 40,
  reason: 500,
  /** votes one address may send in an hour (a family on one home connection votes together) */
  perAddressHour: 15,
  /** the same name from the same address again within this time is the same person: refused */
  sameNameMinutes: 24 * 60,
} as const;
