// «🎨 مراجع الستايل» (the owner, 28 December 2026, on the approved HappyWan video: «ولا تنسى تحط الستايل حقنا … خذ صورة من
// الحلقة عشان يفهم»): the look of a generation comes from pictures only, never from the grey plan video. The person's own
// finished frames go first, then a style master, then an emotion master, and only after them the characters' and places'
// sheets; the prompt says what each one is for by its number. Kept with the project, so they go with every generation of it:
// the film maker and the anime studio alike. Pure (the pages, the server and the tests).

import type { VideoModel } from "./film";

export const STYLE_REF_ROLES = [
  { id: "frame", icon: "🎞️", ar: "فريم من شغلك", hint: "صورة حقيقية من عمل سابق لك، أقوى مرجع للستايل", max: 4 },
  { id: "master", icon: "🎨", ar: "ماستر الستايل", hint: "صورة وحدة تجمع الخط والألوان والإضاءة", max: 1 },
  { id: "emotion", icon: "💥", ar: "ماستر المشاعر", hint: "رموز المشاعر وخلفياتها، مو الشخصيات", max: 1 },
] as const;
export type StyleRefRole = (typeof STYLE_REF_ROLES)[number]["id"];
export const styleRefRole = (v: unknown) => STYLE_REF_ROLES.find((r) => r.id === v) ?? null;

/** In the order they are sent: frames, the style master, the emotion master (each kind at most its number, the oldest first). */
export function orderStyleRefs<T extends { role: StyleRefRole }>(list: readonly T[]): T[] {
  return STYLE_REF_ROLES.flatMap((r) => list.filter((x) => x.role === r.id).slice(0, r.max));
}

/**
 * PixVerse V7 drew the emotion master's blank ball head into the film and split the screen with it (28 December 2026): it
 * never gets that picture.
 */
const TAKES = (role: StyleRefRole, model: VideoModel) => !(role === "emotion" && model === "pixverse-v7");

/** The ones that go when only `room` places are left: one frame and the masters before the other frames. */
export function pickStyleRefs<T extends { role: StyleRefRole }>(list: readonly T[], room: number, model: VideoModel): T[] {
  const all = orderStyleRefs(list).filter((x) => TAKES(x.role, model));
  const first = all.find((x) => x.role === "frame");
  const by = [...(first ? [first] : []), ...all.filter((x) => x.role !== "frame"), ...all.filter((x) => x.role === "frame" && x !== first)].slice(0, Math.max(0, room));
  return all.filter((x) => by.includes(x));
}

const tag = (n: number) => `<<<image_${n}>>>`;
const FULL_FRAME = "Every shot is one full-frame picture: never a split screen, panels or a collage.";

/** What each style picture is for, by its number (they are the first ones sent). `drawn`: an anime or cartoon work. */
export function styleRefsLine(roles: readonly StyleRefRole[], drawn = false): string {
  const of = (r: StyleRefRole) => roles.flatMap((x, i) => (x === r ? [tag(i + 1)] : []));
  const frames = of("frame"), master = of("master"), emotion = of("emotion");
  return [
    "STYLE comes ONLY from these pictures, above any style word below:",
    frames.length ? `${frames.join(", ")} = real finished frames of this work: copy their ${drawn ? "line, faces' drawing, colours, shading and painted backgrounds" : "rendering, colours, light and texture"}.` : "",
    master.length ? `${master.join(", ")} = the style master: ${frames.length ? "the same look" : `copy its ${drawn ? "line, colours, shading" : "rendering, colours, light"} and texture`}.` : "",
    emotion.length ? `${emotion.join(", ")} = the emotion master: only its emotion symbols and coloured backdrops, on this work's own faces; never its blank heads or its layout.` : "",
    `Take no person, place or composition from them. ${FULL_FRAME}`,
  ].filter(Boolean).join(" ");
}
/** The same in few bytes (PixVerse V7's 2,048-byte prompt). */
export function styleRefsShort(roles: readonly StyleRefRole[]): string {
  const said: Record<StyleRefRole, string> = { frame: "real frame", master: "style master", emotion: "emotion symbols only" };
  return `STYLE only from ${roles.map((r, i) => `${tag(i + 1)} (${said[r]})`).join(", ")}; no person or place from them. Full frame, never split screen.`;
}

/** Every picture number of a prompt moved up by `by`: the style pictures took the first places. */
export const shiftImages = (prompt: string, by: number) =>
  by ? prompt.replace(/(<<<\s*image_|@image\s?|\bimages? )(\d+)/gi, (_m, head: string, n: string) => `${head}${Number(n) + by}`) : prompt;

/** The prompt with its style pictures in front: numbers moved, their line on top; `used` 0 = no room for even the short line. */
export function withStyleRefs(prompt: string, roles: readonly StyleRefRole[], o: { room: number; size: (t: string) => number; drawn?: boolean }): { prompt: string; used: number } {
  if (!roles.length) return { prompt, used: 0 };
  const moved = shiftImages(prompt, roles.length);
  for (const line of [styleRefsLine(roles, o.drawn), styleRefsShort(roles)]) {
    const out = `${line}\n\n${moved}`;
    if (o.size(out) <= o.room) return { prompt: out, used: roles.length };
  }
  return { prompt, used: 0 };
}

/** Said on the page when some of them could not go with a generation. */
export const styleRefsWarning = (all: number, sent: number, label: string) =>
  sent < all ? `🎨 انرسل ${sent} من ${all} مراجع الستايل: ${label} ما وسعها كلها مع هذا التوليد.` : undefined;
