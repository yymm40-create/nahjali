// «الأشهر الثلاثة» · typed access to the month's content. SERVER / pure use only: it imports the whole JSON (hundreds of
// KB), so client screens get what they need from a server page (one item for the reader, the light index for lists).
// Religious text is never changed here: the items are returned exactly as the file holds them.

import RAJAB from "@config/mahdi/months/rajab.json";
import GUIDES from "@config/mahdi/months/rajab-guides.json";
import { daysOf, fastDaysIn, itemsOnIn, lightIndex, occasionsIn, type Content, type Guide, type IndexItem, type Item } from "./catalog";
import { CURRENT, type Adjust, type DayTime, type Season } from "./season";

export const CONTENT = RAJAB as unknown as Content;
export const ITEMS: readonly Item[] = [...CONTENT.items].sort((a, b) => a.order - b.order);
export const GUIDE_LIST: readonly Guide[] = (GUIDES as unknown as { guides: Guide[] }).guides ?? [];

const BY_ID = new Map(ITEMS.map((i) => [i.id, i]));
export const byId = (id: string): Item | null => BY_ID.get(id) ?? null;
export const guideOf = (id: string): Guide | null => GUIDE_LIST.find((g) => g.itemId === id) ?? null;

export const generalItems = () => ITEMS.filter((i) => i.scope === "general");
export const itemsOn = (day: number, time: DayTime, s: Season = CURRENT, adjust: Adjust = 0) => itemsOnIn(ITEMS, day, time, s, adjust);
export const occasionsOfMonth = (s: Season = CURRENT, adjust: Adjust = 0) => occasionsIn(ITEMS, s, adjust);
export const fastDays = (s: Season = CURRENT, adjust: Adjust = 0) => fastDaysIn(ITEMS, s, adjust);
export const datesOf = (i: Item, s: Season = CURRENT, adjust: Adjust = 0) => daysOf(i, s, adjust);
/** The texts this item points to (only those in the file). */
export const refsOf = (i: Item): Item[] => i.refs.map((r) => BY_ID.get(r)).filter((x): x is Item => !!x);

/** The light index for lists (no long texts). */
export const INDEX: IndexItem[] = lightIndex(ITEMS, GUIDE_LIST);
