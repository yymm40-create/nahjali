// «لأجل المهدي» — the home screen's cards («الويدجت»): what each is, the standard set, and reading what the person
// arranged. Pure (the server checks with it, the page draws with it).
//
// The standard home answers three questions at a glance (researched: trackers that win keep the day's state on one
// screen and let a habit be completed in ONE tap — Streaks' big buttons, Duolingo's streak, bento cards of 6–9 tiles):
// how far am I in today's habits, how far in today's reading goal, and what is left to tap. Everything else can be
// added, removed and moved by the person.

import { addDays, startOfWeek, type ISODate } from "./engine";
import { isPickMark } from "./growth-pick";

export type WidgetId = "habits" | "reading" | "quick" | "priorities" | "tasks" | "week" | "book" | "phrase" | "projects" | "health" | "khatma" | "booklet" | "stories" | "daily" | "dayNote" | "growth";

export interface WidgetDef {
  id: WidgetId;
  name: string;
  hint: string;
  /** half = two side by side on a phone (the rings); full = the whole width */
  size: "half" | "full";
}

export const WIDGETS: readonly WidgetDef[] = [
  { id: "growth", name: "نرجستي والبيت المهدوي", hint: "نرجسة تكبر كل أسبوع والبيت المهدوي ينبني في ٣٠ يوم، من العادة اللي تختارها", size: "full" },
  { id: "habits", name: "هدف العادات اليومي", hint: "كم أنجزت من عادات اليوم، وسلسلة أيامك", size: "half" },
  { id: "reading", name: "هدف القراءة اليومي", hint: "كم قرأت اليوم من هدفك", size: "half" },
  { id: "daily", name: "آية اليوم ورواية اليوم", hint: "آية ورواية من الثقلين لكل يوم من السنة، بمصدرهما", size: "full" },
  { id: "dayNote", name: "ملاحظاتي على يومي", hint: "كيف كان يومك، تكتبها هنا وتنحفظ لحالها", size: "full" },
  { id: "quick", name: "اضغط وأنجز", hint: "عادات اليوم أزرار كبيرة: ضغطة وحدة وتكتمل", size: "full" },
  { id: "priorities", name: "أولويات اليوم", hint: "أهم ثلاث أشياء اليوم", size: "full" },
  { id: "tasks", name: "مهام اليوم", hint: "قائمة المهام السريعة", size: "full" },
  { id: "week", name: "أسبوعك", hint: "أعمدة الأيام السبعة ونسبة الأسبوع", size: "full" },
  { id: "book", name: "الكتاب الحالي", hint: "كتابك وزر «ابدأ القراءة»", size: "full" },
  { id: "phrase", name: "كلمة اليوم", hint: "عبارة تحفيزية تتغير كل يوم", size: "full" },
  { id: "projects", name: "عاداتي حسب المشاريع", hint: "القائمة الكاملة مقسمة على مشاريعك", size: "full" },
  { id: "health", name: "الصحة العلوية", hint: "تمرين اليوم وتقدّمك", size: "full" },
  { id: "khatma", name: "الختمة العلوية", hint: "ختمتك للقرآن ووين وصلت", size: "full" },
  { id: "booklet", name: "الكتيّب", hint: "كتيّب لأجل المهدي", size: "full" },
  { id: "stories", name: "قصص المتابَعين", hint: "قصص من تتابعهم في المجتمع", size: "full" },
];

/**
 * The standard home is lean («اليوم» of the redesign, 26 November 2026): what the days build («نرجستي وبيتي», 28 December 2026), the day card (the two goals, drawn the design's way) and
 * the habits to tap. Under them the home adds ONE card of its own (an excuse day, a note to write, a day to make up, the
 * notifications, or «آية اليوم ورواية اليوم»). Every other card is one switch away in «رتّب رئيسيتك».
 */
export const DEFAULT_WIDGETS: readonly WidgetId[] = ["growth", "habits", "reading", "quick"];

const IDS = new Set<string>(WIDGETS.map((w) => w.id));

/** What the person arranged, checked: known cards only, each once, in their order. */
export function parseWidgets(v: unknown): WidgetId[] {
  if (!Array.isArray(v)) return [...DEFAULT_WIDGETS];
  const out: WidgetId[] = [];
  for (const x of v) if (typeof x === "string" && IDS.has(x) && !out.includes(x as WidgetId)) out.push(x as WidgetId);
  return out;
}

/**
 * Kept beside the cards of an arrangement made since «نرجستي وبيتي» came (28 December 2026). An arrangement without it is older:
 * the person never had the choice, so the card comes first in their home until they arrange it again; then their choice stays.
 */
export const KNOWS_GROWTH = "knows:growth";

/** What is saved for an arrangement made on the screen: its cards, and that the person saw «نرجستي وبيتي» among them. */
export const arrangedWidgets = (list: readonly WidgetId[]): string[] => [...list, KNOWS_GROWTH];

/**
 * The same, checked by the server. A page opened before the card came does not send the mark, so it is never added for it.
 * The habits chosen to build with (growth-pick.ts) are kept in the same place: arranging the cards never loses them.
 */
export const savedWidgets = (v: unknown, before: readonly string[] | null = null): string[] => [
  ...(Array.isArray(v) && v.includes(KNOWS_GROWTH) ? arrangedWidgets(parseWidgets(v)) : parseWidgets(v)),
  ...(before ?? []).filter(isPickMark),
];

/** The cards to show: the person's own arrangement (an emptied home stays empty), or the standard one (also when only a habit was chosen to build with). */
export function homeWidgets(saved: unknown): WidgetId[] {
  const list = parseWidgets(saved);
  if (Array.isArray(saved) && saved.length > 0 && saved.every(isPickMark)) return [...DEFAULT_WIDGETS];
  if (!Array.isArray(saved) || !list.length || list.includes("growth") || saved.includes(KNOWS_GROWTH)) return list;
  return ["growth", ...list];
}

/**
 * What was put in the hours of «نظام اليوم» and shows in the tasks or the priorities too is seen on the home as long as the day has it,
 * also when that card is not in the person's arrangement (the standard home has neither). The arrangement itself does not change.
 */
export function withTied(list: readonly WidgetId[], tied: { priority: boolean; task: boolean }): WidgetId[] {
  const next = [...list];
  const put = (id: WidgetId, after: WidgetId | null) => {
    if (next.includes(id)) return;
    const i = after && next.includes(after) ? next.indexOf(after) + 1 : next.indexOf("quick");
    next.splice(i < 0 ? next.length : i, 0, id);
  };
  if (tied.priority) put("priorities", null);
  if (tied.task) put("tasks", "priorities");
  return next;
}

/** One card moved up (-1) or down (+1). */
export function moveWidget(list: readonly WidgetId[], id: WidgetId, by: -1 | 1): WidgetId[] {
  const i = list.indexOf(id);
  const j = i + by;
  if (i < 0 || j < 0 || j >= list.length) return [...list];
  const next = [...list];
  [next[i], next[j]] = [next[j], next[i]];
  return next;
}

export const widgetDef = (id: WidgetId) => WIDGETS.find((w) => w.id === id)!;

/** «ملاحظاتي على أسبوعي» comes to the home on the week's first day (about the week that just ended) or its last. */
export type WeekNoteDay = "first" | "last";

/** Which week's note the home shows today (its first day), or null on the other days. */
export function weekNoteFor(today: ISODate, weekStart: number, day: WeekNoteDay): ISODate | null {
  const ws = startOfWeek(today, weekStart);
  if (day === "first") return today === ws ? addDays(ws, -7) : null;
  return today === addDays(ws, 6) ? ws : null;
}
