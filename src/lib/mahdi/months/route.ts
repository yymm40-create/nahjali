// «الأشهر الثلاثة» in the address: its pages and the views kept in the link. Pure.

export { withParams } from "../health/route";

export const MONTHS = "/mahdi/months";
export const RAJAB = `${MONTHS}/rajab`;

export const MONTHS_VIEWS = [
  { href: RAJAB, label: "الآن" },
  { href: `${RAJAB}/calendar`, label: "الشهر" },
  { href: `${RAJAB}/deeds`, label: "الأعمال" },
  { href: `${RAJAB}/plan`, label: "خطتي" },
  { href: `${RAJAB}/majalis`, label: "المجالس" },
] as const;

/** The view a page belongs to (null on the reader, the counter and the guide). */
export const monthsViewOf = (path: string) => MONTHS_VIEWS.find((v) => v.href === path) ?? null;

export const readHref = (id: string) => `${RAJAB}/read/${encodeURIComponent(id)}`;
export const countHref = (id: string) => `${RAJAB}/count/${encodeURIComponent(id)}`;
export const guideHref = (id: string) => `${RAJAB}/guide/${encodeURIComponent(id)}`;

/** A day of the month from the link (1..max), else null. */
export function parseDay(raw: string | null | undefined, max: number): number | null {
  if (!raw || !/^\d{1,2}$/.test(raw)) return null;
  const n = Number(raw);
  return n >= 1 && n <= max ? n : null;
}

/** An item id from the link (the shape of the content's ids), else null. */
export const parseItemId = (raw: string | null | undefined) => (raw && /^[a-z0-9-]{1,80}$/.test(raw) ? raw : null);

/** A YouTube video id. */
export const isVideoId = (raw: unknown): raw is string => typeof raw === "string" && /^[\w-]{11}$/.test(raw);
