// «لأجل المهدي» · the mourning days: for a set time the whole branch wears black (the owner, 12 December 2026 — the
// night of the martyrdom of Imam Ali al-Hadi, peace be upon him: «ثيم عزائي ما يتغير لين بكرة المغرب، ما حد يقدر يغيره»).
// While it lasts nobody can change the look; a line of condolence and the dome of the shrine sit on top of every page.
// Times are Riyadh time (+03:00). To add the next occasion, add a row.

export interface Mourning {
  from: string;
  until: string;
  /** the condolence line on top of every page */
  line: string;
  /** a second, smaller line */
  sub: string;
  /** the shrine whose dome shows (config/mahdi-shrines.ts) when there is no `hero` */
  shrineId: string;
  /** the picture on top of every page (public/), made for the occasion */
  hero?: string;
  /** the look: "black" (plain) or "tiles" (lapis-blue tilework with turquoise, the owner's pick #8, 12 December 2026) */
  look?: "black" | "tiles";
}

export const MOURNINGS: Mourning[] = [
  {
    from: "2026-12-12T10:00:00+03:00",
    until: "2026-12-13T17:15:00+03:00",
    line: "مأجورين بذكرى شهادة الإمام علي الهادي عليه السلام",
    sub: "عظّم الله أجوركم وأحسن لكم العزاء",
    shrineId: "askariyain",
    hero: "/mahdi/mourning/hadi-tiles.jpg",
    look: "tiles",
  },
];

/** The mourning in force now, or null. */
export const mourningNow = (now = Date.now()): Mourning | null =>
  MOURNINGS.find((m) => now >= Date.parse(m.from) && now < Date.parse(m.until)) ?? null;
