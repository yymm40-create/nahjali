// «لمسات جاهزة» (the owner, 20 December 2026, from the Anime Studio analysis): ready Arabic buttons on each generation of
// the videos page — the mood, the colour palette and the pacing — that add a short English line to the video prompt for
// EVERY generator. One pick per group (or none); nothing is added when nothing is picked.

export const LOOK_CHIPS = {
  mood: {
    ar: "الإحساس",
    items: [
      { id: "epic", ar: "ملحمي", en: "epic, grand and heroic mood" },
      { id: "warm", ar: "دافئ", en: "warm, tender and intimate mood" },
      { id: "tense", ar: "مشدود", en: "tense, suspenseful mood" },
      { id: "dreamy", ar: "حالم", en: "dreamy, soft and magical mood" },
      { id: "sad", ar: "حزين", en: "sad, quiet and melancholic mood" },
      { id: "fun", ar: "مرح", en: "playful, light and funny mood" },
    ],
  },
  palette: {
    ar: "الألوان",
    items: [
      { id: "golden", ar: "ذهبي غروب", en: "golden-hour palette of warm amber and soft orange" },
      { id: "teal-orange", ar: "تيل وبرتقالي", en: "cinematic teal-and-orange palette" },
      { id: "pastel", ar: "باستيل", en: "soft pastel palette" },
      { id: "neon", ar: "نيون ليلي", en: "night neon palette of magenta and cyan" },
      { id: "cold", ar: "بارد أزرق", en: "cold blue palette" },
      { id: "earthy", ar: "ترابي", en: "earthy palette of browns, ochre and olive" },
      { id: "mono", ar: "أبيض وأسود", en: "black-and-white monochrome" },
    ],
  },
  pace: {
    ar: "الإيقاع",
    items: [
      { id: "slow", ar: "هادي", en: "slow, calm pacing with long smooth moves" },
      { id: "steady", ar: "متوسط", en: "steady, natural pacing" },
      { id: "fast", ar: "سريع", en: "fast, energetic pacing with quick dynamic moves" },
      { id: "action", ar: "أكشن", en: "high-energy action pacing with impactful hits and speed" },
    ],
  },
} as const;

export type LookGroup = keyof typeof LOOK_CHIPS;
export type LookPick = Partial<Record<LookGroup, string>>;

/** Only known ids, one per group. */
export function readLookPick(v: unknown): LookPick {
  if (!v || typeof v !== "object") return {};
  const out: LookPick = {};
  for (const g of Object.keys(LOOK_CHIPS) as LookGroup[]) {
    const id = (v as Record<string, unknown>)[g];
    if (typeof id === "string" && LOOK_CHIPS[g].items.some((c) => c.id === id)) out[g] = id;
  }
  return out;
}

/** The line added at the end of the prompt ("" when nothing is picked). */
export function lookLine(pick: LookPick): string {
  const parts = (Object.keys(LOOK_CHIPS) as LookGroup[]).map((g) => LOOK_CHIPS[g].items.find((c) => c.id === pick[g])?.en).filter(Boolean);
  return parts.length ? `\n\nOverall look of this shot: ${parts.join("; ")}.` : "";
}
