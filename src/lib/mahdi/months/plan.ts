// «الأشهر الثلاثة» · «خطتي»: the person's plan for the season, the habits it can make, the month counters, the
// once-in-the-month deeds, and the suggested levels. Names are ours; the deeds and their wording are Mafatih's.
// Pure (no React, no JSON import): used by the screens, the API and the tests.

import type { ISODate } from "../engine/dates";
import { cleanAdjust, seasonById, type Adjust } from "./season";

export interface MonthsPlan {
  season: string;
  level: Level | null;
  /** keys in the person's plan: habit keys (HABITS), counter ids (COUNTERS), once ids (ONCE) */
  picks: string[];
  /** the number chosen where the person chooses (only the allowed choices are kept) */
  targets: Record<string, number>;
  /** habit key → habit id (after «أدخلها في عاداتي») */
  links: Record<string, string>;
  projectId: string | null;
  /** month counters: the total so far */
  counters: Record<string, number>;
  /** "n13"/"d13" → dated item ids done that night/day; "once" → one-time items done; "g:YYYY-MM-DD" → general items read that day */
  done: Record<string, string[]>;
  /** Hijri days fasted */
  fasts: number[];
  adjust: Adjust;
  savedAt: string;
}

export type Level = "light" | "mid" | "full" | "custom";

export interface HabitSpec {
  key: string;
  /** the Mafatih item it comes from */
  itemId: string;
  name: string;
  icon: string;
  measure: "check" | "count";
  target: number;
  unit: string;
  freq: "daily" | "days";
  days: number[];
  notes: string;
}

interface HabitDef {
  itemId: string;
  name: string;
  icon: string;
  measure: "check" | "count";
  /** the default first; the person may pick any of these */
  choices: number[];
  unit: string;
  days: number[];
  /** shown under the choice (our words, never a ruling) */
  hint?: string;
}

/** A. The daily habits (decided — encoded exactly). The key is the item id, except the Friday form of سورة التوحيد. */
export const HABITS: Record<string, HabitDef> = {
  "intro-istighfar-asaluhu-tawba": { itemId: "intro-istighfar-asaluhu-tawba", name: "استغفار رجب: أستغفر الله وأسأله التوبة", icon: "📿", measure: "count", choices: [100, 70, 300, 1000], unit: "مرة", days: [], hint: "في مفاتيح الجنان «فاستكثروا» بلا عدد محدد، فاختر العدد اللي يناسبك" },
  "intro-tasbih-badal-sawm": { itemId: "intro-tasbih-badal-sawm", name: "تسبيح رجب (لمن لم يقدر على الصوم)", icon: "📿", measure: "count", choices: [100], unit: "مرة", days: [] },
  "dua-ya-man-arjuhu": { itemId: "dua-ya-man-arjuhu", name: "دعاء يا من أرجوه لكل خير", icon: "🤲", measure: "count", choices: [5, 2], unit: "مرة", days: [], hint: "٥ = بعد صلوات يومك وليلتك · ٢ = صباحًا ومساءً" },
  "dua-ya-man-yamliku": { itemId: "dua-ya-man-yamliku", name: "دعاء يا من يملك حوائج السائلين", icon: "🤲", measure: "check", choices: [1], unit: "", days: [] },
  "dua-khaba-alwafidun": { itemId: "dua-khaba-alwafidun", name: "دعاء خاب الوافدون على غيرك", icon: "🤲", measure: "check", choices: [1], unit: "", days: [] },
  "dua-sabr-alshakirin": { itemId: "dua-sabr-alshakirin", name: "دعاء اللهم إني أسألك صبر الشاكرين لك", icon: "🤲", measure: "check", choices: [1], unit: "", days: [] },
  "dua-ya-dha-alminan": { itemId: "dua-ya-dha-alminan", name: "دعاء يا ذا المنن السابغة", icon: "🤲", measure: "check", choices: [1], unit: "", days: [] },
  "dua-tawqi-bimaani": { itemId: "dua-tawqi-bimaani", name: "دعاء الناحية: بمعاني جميع ما يدعوك به ولاة أمرك", icon: "🤲", measure: "check", choices: [1], unit: "", days: [] },
  "dua-bilmawludayn": { itemId: "dua-bilmawludayn", name: "دعاء الناحية: بالمولودَين في رجب", icon: "🤲", measure: "check", choices: [1], unit: "", days: [] },
  "istighfar-70-ghadat-ashiyy": { itemId: "istighfar-70-ghadat-ashiyy", name: "استغفار سبعين بالغداة وسبعين بالعشي", icon: "📿", measure: "count", choices: [2], unit: "مرة", days: [], hint: "المرة = سبعين كاملة مع دعائها" },
  "salat-60-rakaa": { itemId: "salat-60-rakaa", name: "ركعتا كل ليلة من رجب", icon: "🕌", measure: "check", choices: [1], unit: "", days: [] },
  "amal-zad-almaad-yawm-layla": { itemId: "amal-zad-almaad-yawm-layla", name: "عمل كل يوم وليلة في الأشهر الثلاثة", icon: "🌙", measure: "check", choices: [1], unit: "", days: [], hint: "هذي تكمل معك في شعبان وشهر رمضان" },
  "tahlil-1000-kull-layla": { itemId: "tahlil-1000-kull-layla", name: "لا إله إلا الله ألف مرة كل ليلة", icon: "📿", measure: "count", choices: [1000], unit: "مرة", days: [] },
  "salat-jumua-4-rakaat": { itemId: "salat-jumua-4-rakaat", name: "صلاة يوم الجمعة في رجب", icon: "🕌", measure: "check", choices: [1], unit: "", days: [5] },
  "qiraat-altawhid:friday": { itemId: "qiraat-altawhid", name: "قل هو الله أحد مئة مرة يوم الجمعة", icon: "📖", measure: "count", choices: [100], unit: "مرة", days: [5] },
};
export const HABIT_KEYS = Object.keys(HABITS);

/** The habit that continues after the season (it is not archived by «انتهى رجب»). */
export const CONTINUES = "amal-zad-almaad-yawm-layla";

/** B. Month counters (kept in the plan, not habits): the totals to choose from, the first is the default. */
export const COUNTERS: Record<string, { targets: number[]; name: string }> = {
  "istighfar-100-sadaqa": { targets: [100, 400], name: "الاستغفار مئة مرة وختمها بالصدقة" },
  "tahlil-1000": { targets: [1000], name: "لا إله إلا الله ألف مرة" },
  "istighfar-1000-dhaljalal": { targets: [1000], name: "الاستغفار ألف مرة" },
  "qiraat-altawhid": { targets: [100, 1000, 10000], name: "قراءة قل هو الله أحد" },
};
export const COUNTER_IDS = Object.keys(COUNTERS);

/** C. Once in the month: ticked once. */
export const ONCE = ["sawm-yawm-salat-4", "salat-rakatayn-100-tawhid", "salat-10-rakaat", "sawm-khamis-jumua-sabt", "ziyarat-alrida-wal-umra", "ziyara-rajabiyya"] as const;
export const ONCE_HINT: Record<string, string> = { "ziyara-rajabiyya": "عند زيارة أحد المشاهد" };

const LIGHT = ["dua-ya-man-arjuhu", "intro-istighfar-asaluhu-tawba", "dua-khaba-alwafidun", "tahlil-1000"];
const MID = [...LIGHT, "intro-tasbih-badal-sawm", "istighfar-70-ghadat-ashiyy", "dua-ya-man-yamliku", "dua-sabr-alshakirin", "salat-60-rakaa", "salat-jumua-4-rakaat", "istighfar-100-sadaqa", "istighfar-1000-dhaljalal"];
const FULL = [...HABIT_KEYS, ...COUNTER_IDS];

/** F. Suggested by time (the names say time, never merit). */
export const LEVELS: { id: Exclude<Level, "custom">; name: string; time: string; picks: string[] }[] = [
  { id: "light", name: "خفيفة", time: "حوالي ١٠ دقايق باليوم", picks: LIGHT },
  { id: "mid", name: "متوسطة", time: "حوالي ٢٥ دقيقة", picks: MID },
  { id: "full", name: "كاملة", time: "ساعة وأكثر", picks: FULL },
];

export const KNOWN_PICKS = new Set<string>([...HABIT_KEYS, ...COUNTER_IDS, ...ONCE]);

/** The item a pick reads from (the Friday habit reads «قراءة سورة التوحيد»). */
export const itemOfPick = (key: string) => HABITS[key]?.itemId ?? key;

export function emptyPlan(season: string): MonthsPlan {
  return { season, level: null, picks: [], targets: {}, links: {}, projectId: null, counters: {}, done: {}, fasts: [], adjust: 0, savedAt: "" };
}

const choicesOf = (key: string): number[] | null => HABITS[key]?.choices ?? COUNTERS[key]?.targets ?? null;
const ID = /^[a-z0-9:-]{1,80}$/;
const UUID = /^[0-9a-f-]{36}$/i;
const DONE_KEY = /^(n|d)([1-9]|[12]\d|30)$|^once$|^g:\d{4}-\d{2}-\d{2}$/;

/**
 * The plan as saved or sent, checked strictly: a known season; only known picks, allowed targets, uuid links of known
 * picks; counters of known counters (whole numbers, capped); done lists of plain ids (and of known ids when `known` is given);
 * fasts 1..30. Null when it is not a plan at all.
 */
export function cleanPlan(raw: unknown, known?: ReadonlySet<string>): MonthsPlan | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const season = seasonById(r.season);
  if (!season) return null;
  const p = emptyPlan(season.id);
  p.level = r.level === "light" || r.level === "mid" || r.level === "full" || r.level === "custom" ? r.level : null;
  if (Array.isArray(r.picks)) p.picks = [...new Set(r.picks.filter((x): x is string => typeof x === "string" && KNOWN_PICKS.has(x)))];
  const obj = (v: unknown) => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
  for (const [k, v] of Object.entries(obj(r.targets))) if (choicesOf(k)?.includes(v as number)) p.targets[k] = v as number;
  for (const [k, v] of Object.entries(obj(r.links))) if (HABITS[k] && typeof v === "string" && UUID.test(v)) p.links[k] = v;
  p.projectId = typeof r.projectId === "string" && UUID.test(r.projectId) ? r.projectId : null;
  for (const [k, v] of Object.entries(obj(r.counters))) if (COUNTERS[k] && Number.isFinite(v as number)) p.counters[k] = Math.max(0, Math.min(100_000, Math.floor(v as number)));
  for (const [k, v] of Object.entries(obj(r.done))) {
    if (!DONE_KEY.test(k) || !Array.isArray(v)) continue;
    const ids = [...new Set(v.filter((x): x is string => typeof x === "string" && ID.test(x) && (!known || known.has(x))))].slice(0, 200);
    if (ids.length) p.done[k] = ids;
  }
  if (Array.isArray(r.fasts)) p.fasts = [...new Set(r.fasts.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 30))].sort((a, b) => a - b);
  p.adjust = cleanAdjust(r.adjust);
  p.savedAt = typeof r.savedAt === "string" && r.savedAt.length <= 40 ? r.savedAt : "";
  return p;
}

/** The target chosen for a habit or a counter (the default when none or not allowed). */
export function targetOf(plan: Pick<MonthsPlan, "targets">, key: string): number {
  const c = choicesOf(key);
  if (!c) return 1;
  const t = plan.targets[key];
  return t !== undefined && c.includes(t) ? t : c[0];
}

const NOTE_WHERE = "اقرأه في التطبيق: عاداتي ← الأشهر الثلاثة ← شهر رجب ← الأعمال.";

/** The habits the plan makes: picked habit keys not yet linked, with the chosen targets. */
/**
 * The plan's links that still point at a living habit: one the person still has (not deleted) and whose latest version
 * is not archived. A habit removed from «عاداتي» frees its deed, so «أدخلها في عاداتي» offers it again.
 */
export function liveLinks(links: Record<string, string>, habits: readonly { id: string; versions: readonly { state: string }[] }[]): Record<string, string> {
  const alive = new Set(habits.filter((h) => h.versions.length && h.versions[h.versions.length - 1].state !== "archived").map((h) => h.id));
  return Object.fromEntries(Object.entries(links).filter(([, id]) => alive.has(id)));
}

export function habitsFor(plan: Pick<MonthsPlan, "picks" | "targets" | "links">): HabitSpec[] {
  return plan.picks
    .filter((k) => HABITS[k] && !plan.links[k])
    .map((key) => {
      const h = HABITS[key];
      return {
        key,
        itemId: h.itemId,
        name: h.name,
        icon: h.icon,
        measure: h.measure,
        target: h.measure === "check" ? 1 : targetOf(plan, key),
        unit: h.unit,
        freq: h.days.length ? "days" : "daily",
        days: [...h.days],
        notes: `من أعمال شهر رجب في مفاتيح الجنان. ${NOTE_WHERE}`,
      };
    });
}

/** A level's picks as a plan's picks (keeps the once-in-the-month ticks the person already chose). */
export function applyLevel(plan: MonthsPlan, level: Exclude<Level, "custom">): MonthsPlan {
  const l = LEVELS.find((x) => x.id === level)!;
  const once = plan.picks.filter((p) => (ONCE as readonly string[]).includes(p));
  return { ...plan, level, picks: [...l.picks, ...once] };
}

/** «حصة اليوم»: what is left, shared over the days left (this one included). */
export function dailyShare(total: number, target: number, daysLeft: number): number {
  const left = Math.max(0, target - total);
  if (left === 0) return 0;
  return daysLeft <= 1 ? left : Math.ceil(left / daysLeft);
}

/** The fasting count, and how many of the days Mafatih names were fasted. */
export function fastingSummary(fasts: readonly number[], named: readonly number[]) {
  const set = new Set(fasts);
  return { count: set.size, named: named.length, namedDone: named.filter((d) => set.has(d)).length };
}

/** The done-key of a night or a day. */
export const doneKey = (time: "night" | "day", day: number) => `${time === "night" ? "n" : "d"}${day}`;
export const generalKey = (date: ISODate) => `g:${date}`;

/** Toggles an id in a done list (immutable). */
export function toggleDone(plan: MonthsPlan, key: string, id: string, on?: boolean): MonthsPlan {
  const cur = plan.done[key] ?? [];
  const has = cur.includes(id);
  const want = on ?? !has;
  if (want === has) return plan;
  const next = want ? [...cur, id] : cur.filter((x) => x !== id);
  const done = { ...plan.done };
  if (next.length) done[key] = next;
  else delete done[key];
  return { ...plan, done };
}
