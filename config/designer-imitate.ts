// «المصمم الذكي» · «🎯 قلّد أي تصميم» — the pure part: the person gives ANY design they like (a poster, a card, a
// thumbnail, a post) and makes their own from it: the design is taken apart into named layers (Nano Banana 3's layer
// decomposition, on fal), then each layer is hidden, retyped in its own typeface, or replaced by what the person
// describes, and the layers are put back together in the browser. The server part is src/lib/designer/imitate.ts.
// Shared with the browser (the panel) and checked by tests/designer/imitate.test.ts.

import { nb3PictureUsd, NB3_REF_USD, NB3_THINKING_ALLOWANCE_USD } from "@config/jawad/nano-banana-3";

export const IMITATE = {
  /** layers in one split, the background included (fal takes 3 to 6) */
  minLayers: 3,
  maxLayers: 6,
  /** the side the reference is kept at (the layers come out at the same shape) */
  side: 2048,
  /** a new word on a layer, at most */
  wordsMax: 300,
  /** what to change in a scene, at most */
  askMax: 600,
} as const;

/** What a layer is, for the buttons it gets. */
export const IMITATE_KINDS = ["background", "title", "text", "people", "scene", "logo", "frame", "info", "other"] as const;
export type ImitateKind = (typeof IMITATE_KINDS)[number];
export const isImitateKind = (v: unknown): v is ImitateKind => (IMITATE_KINDS as readonly string[]).includes(String(v));

/** What the person can do with a layer. */
export type ImitateAction = "hide" | "retext" | "replace" | "swap";
export const ACTIONS: Record<ImitateKind, ImitateAction[]> = {
  background: ["replace"],
  scene: ["replace", "swap", "hide"],
  title: ["retext", "swap", "replace", "hide"],
  text: ["retext", "swap", "replace", "hide"],
  info: ["retext", "swap", "replace", "hide"],
  people: ["hide", "replace", "swap"],
  logo: ["swap", "replace", "hide"],
  frame: ["replace", "hide"],
  other: ["hide", "replace", "swap"],
};
export const ACTION_LABEL: Record<ImitateAction, string> = { hide: "شيلها", retext: "غيّر الكلام", replace: "بدّلها", swap: "ضع صورتي" };
/** Layers made of words: «بدّلها» on them means «عدّل جزءًا منها» (one line changed, the other words kept). */
export const WORD_KINDS: readonly ImitateKind[] = ["title", "text", "info"];
export const isWordKind = (k: ImitateKind) => WORD_KINDS.includes(k);
/** Layers where «بدّلها» is a change to a PART of them (one line, one card): the words, and the frames that carry words. */
export const isPartKind = (k: ImitateKind) => isWordKind(k) || k === "frame";
export const actionLabel = (kind: ImitateKind, a: ImitateAction) => (a === "replace" && isPartKind(kind) ? "عدّل جزءًا منها" : ACTION_LABEL[a]);

/** What the person says they want to change, kept short and plain (it steers how the design is taken apart). */
export const readWants = (v: unknown) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 600) : "");

export const KIND_ICON: Record<ImitateKind, string> = { background: "🏞️", scene: "🕌", title: "🔤", text: "✍️", info: "📋", people: "🧑", logo: "🏷️", frame: "🖼️", other: "✨" };

/** One layer of the plan Claude writes after looking at the design: back to front, the background first. */
export interface PlanLayer {
  kind: ImitateKind;
  /** two or three Arabic words the person reads in the list */
  name: string;
  /** English: what is in this layer and only this, as the layer finder reads it */
  what: string;
}

const str = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/**
 * Claude's plan, checked: 3 to 6 layers, the first one the background (alone, nothing laid over it), each with a name
 * and an English description. Fewer than 3 or an empty answer is a failure (the caller falls back to a default plan).
 */
export function readPlan(raw: unknown): PlanLayer[] {
  const list = Array.isArray((raw as { layers?: unknown } | null)?.layers) ? ((raw as { layers: unknown[] }).layers) : [];
  const out: PlanLayer[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const o = item as Record<string, unknown>;
    const what = str(o.what, 240);
    const name = str(o.name, 40);
    if (!what || !name) continue;
    out.push({ kind: isImitateKind(o.kind) ? o.kind : "other", name, what });
    if (out.length >= IMITATE.maxLayers) break;
  }
  if (out.length < IMITATE.minLayers) return [];
  // the first is always the background, and only the first
  out[0] = { ...out[0], kind: "background" };
  return out.map((l, i) => (i > 0 && l.kind === "background" ? { ...l, kind: "other" } : l));
}

/** The plan used when the reading fails: the background, then what stands over it as one piece, then the words. */
export const DEFAULT_PLAN: PlanLayer[] = [
  { kind: "background", name: "الخلفية", what: "the clean background only (sky, scenery, borders), with nothing laid over it: no people, no text, no logo" },
  { kind: "scene", name: "العنصر الرئيسي", what: "the main subject or picture of the design, alone" },
  { kind: "title", name: "العنوان", what: "the main title or headline words, exactly as they are" },
  { kind: "text", name: "باقي الكلام", what: "all the other words, lines, badges and small texts, exactly as they are" },
];

/**
 * Which of fal's layers is the clean background: the one that covers the most of the canvas (the mean of its alpha, 0–1).
 * fal's docs say index 0, but in practice it comes back LAST (checked 2026-12-15, a 6-layer poster); a layer that is not
 * (nearly) full is never taken for it, and with no clear one the first stands in.
 */
export function pickBackground(coverage: number[]): number {
  let best = 0;
  coverage.forEach((c, i) => { if (c > coverage[best]) best = i; });
  return coverage[best] >= 0.9 ? best : 0;
}

/** What fal gets as the layer descriptions: line 1 is the clean background. */
export const planDescriptions = (plan: PlanLayer[]) => plan.map((l) => l.what);

// ───────────── what it costs (USD, the provider's ceiling; the person pays it with the site's margin) ─────────────

/** The split: every layer is a picture at 2K, plus the thinking (high) and the design itself going in. */
export const splitUsd = (layers: number) => Math.ceil((layers * nb3PictureUsd("2K") + NB3_REF_USD + NB3_THINKING_ALLOWANCE_USD) * 10_000) / 10_000;
/** The reading Claude does first (a ceiling: a design image in, a short plan out). */
export const READ_USD = 0.02;
/** Retyping a layer's words in its own typeface, or replacing a layer: one picture at 2K with the layer going in. */
export const editUsd = Math.ceil((nb3PictureUsd("2K") + NB3_REF_USD) * 10_000) / 10_000;
/** Writing new words in the old hand thinks harder (thinking = high), so its ceiling carries that allowance too. */
export const retextUsd = Math.ceil((nb3PictureUsd("2K") + NB3_REF_USD + NB3_THINKING_ALLOWANCE_USD) * 10_000) / 10_000;
/** A title is written in this many tries and Claude picks the one closest to the old hand (the other layers: one try). */
export const TITLE_TRIES = 3;
/** The judge's reading of the tries (a ceiling: the reference and the tries in, one number out). */
export const JUDGE_USD = 0.03;
export const retextTries = (kind: string) => (kind === "title" ? TITLE_TRIES : 1);
/** What writing new words costs at most, by how many tries it makes (and the judge when there are several). */
export const retextCeilingUsd = (tries: number) => Math.ceil((tries * nb3PictureUsd("2K") + NB3_REF_USD + NB3_THINKING_ALLOWANCE_USD + (tries > 1 ? JUDGE_USD : 0)) * 10_000) / 10_000;

/** The nearest aspect NB3 takes for a picture's own shape. */
export function nearestNb3Aspect(w: number, h: number): string {
  const all: [string, number][] = [["1:1", 1], ["16:9", 16 / 9], ["9:16", 9 / 16], ["3:2", 3 / 2], ["2:3", 2 / 3], ["4:3", 4 / 3], ["3:4", 3 / 4], ["4:5", 4 / 5], ["5:4", 5 / 4], ["21:9", 21 / 9], ["4:1", 4], ["1:4", 1 / 4], ["8:1", 8], ["1:8", 1 / 8]];
  const r = w / h;
  return all.sort((a, b) => Math.abs(Math.log(a[1] / r)) - Math.abs(Math.log(b[1] / r)))[0][0];
}

/**
 * The prompt that writes NEW words in the SAME hand as the old words (the old words ride along as @image1). The model must
 * carry the calligrapher's habits over to letters that are not in the picture, not draw a ready-made font: it is told what
 * to study (pen, contrast, sweep, bowls, interlocking, silhouette), what never to fall back on, and the dots every letter needs.
 * The first line of `words` is the main word; the others are the small raised phrases.
 */
export function retextPrompt(words: string): string {
  const lines = words.replace(/[«»]/g, "").split(/\n+/).map((l) => l.trim()).filter(Boolean);
  const [main, ...small] = lines.length ? lines : [""];
  const says = small.length ? `the main word «${main}» and, as the small raised phrase, «${small.join(" ")}»` : `«${main}»`;
  return `@image1 is a piece of modern, artistic Arabic calligraphy (a logo-style freestyle composition) drawn by ONE calligrapher with ONE pen. Write new words in exactly the same hand: ${says}.
Study how @image1 is drawn and carry the same hand over to the new letters: the same broad-nib pen with strong thick-to-thin contrast and sharp angular cuts, the same long sweeping curved strokes and big round bowls, the same way the letters stretch, overlap and interlock into one flowing shape, the same stroke weight, the same single flat color, and the same overall silhouette and balance. Keep its structure: the main word stays large, and any small raised phrase stays small and raised in the same place.
Do NOT use a ready-made font and do NOT fall back on plain Naskh, Thuluth or Kufic: invent the new letterforms as this calligrapher would draw them, by analogy with the letters in @image1 (the way it draws its ي, ب, ن and ز shows how the new ع, ل and ي should be drawn).
Every Arabic letter must be correct, readable and connected, and carry ALL its dots (nuqat) in the right place: a final ي has TWO dots below it, a ب one below, a ت two above, a ن one above.
Output only the calligraphy: flat color on a plain white background, no decoration, no shadow, no extra words.`;
}

/**
 * The prompt that replaces something in a layer, the rest staying as it is (the layer rides along as @image1). With
 * `original`, @image2 is the design as it was before any change, only to bring something back from (a decoration a
 * change lost): it is never to be copied whole.
 */
export function replacePrompt(ask: string, transparent: boolean, original = false): string {
  return `Edit @image1: ${ask.trim()}. Keep everything else exactly as it is: the same size, position, composition, lighting, colors and style. No text unless asked, no extra objects.${transparent ? " Keep the background transparent." : ""}${original ? " @image2 is the ORIGINAL design before any change: use it only as a reference if the request asks to bring something back from it (its decorations, shapes or bands, at the same places and in the same colors); never copy it whole and keep every other change that @image1 already has." : ""}`;
}

// ───────────── keying a white background out of a flat-colour picture (raw pixel buffers) ─────────────

/** True when a picture already has real transparency (more than a fifth of its pixels are not solid). */
export function hasRealAlpha(rgba: Buffer): boolean {
  let soft = 0;
  const n = rgba.length / 4;
  for (let p = 3; p < rgba.length; p += 4) if (rgba[p] < 250) soft++;
  return soft / n > 0.2;
}

/** The main ink of a layer: the average colour of its solid pixels (black when there are none). */
export function inkOf(rgba: Buffer): [number, number, number] {
  let r = 0, g = 0, b = 0, n = 0;
  for (let p = 0; p < rgba.length; p += 4) if (rgba[p + 3] > 200) { r += rgba[p]; g += rgba[p + 1]; b += rgba[p + 2]; n++; }
  return n ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : [0, 0, 0];
}

/**
 * Words drawn on a plain white background become words on a transparent one: the more a pixel departs from white, the
 * more solid it is, painted in the ink. (Words are flat colour; a shadow or a gradient would be flattened.)
 */
export function keyWhite(rgb: Buffer, channels: number, ink: [number, number, number]): Buffer {
  const out = Buffer.alloc((rgb.length / channels) * 4);
  // the darkest channel of the ink is the one that departs from white the most
  const strongest = Math.min(...ink);
  const span = Math.max(40, 255 - strongest);
  for (let i = 0, o = 0; i < rgb.length; i += channels, o += 4) {
    const dark = 255 - Math.min(rgb[i], rgb[i + 1], rgb[i + 2]);
    const a = Math.max(0, Math.min(1, dark / span));
    out[o] = ink[0];
    out[o + 1] = ink[1];
    out[o + 2] = ink[2];
    out[o + 3] = Math.round(a * 255);
  }
  return out;
}

/**
 * «ضع صورتي»: the person's own picture takes a layer's place — it keeps the layer's centre and is fitted INSIDE the
 * layer's old box (never larger, never stretched). Sizes in pixels; `canvasW` is the design's width. Returns the new
 * width as a percent of the design's width (what an image layer stores).
 */
export function fitInto(old: { w: number; h: number }, oldPercentW: number, next: { w: number; h: number }, canvasW: number): number {
  const oldPx = (oldPercentW / 100) * canvasW;
  const oldH = oldPx * (old.h / old.w);
  const scale = Math.min(oldPx / next.w, oldH / next.h);
  return Math.max(2, Math.min(100, Math.round(((next.w * scale) / canvasW) * 10_000) / 100));
}

/** A picture on white (a logo saved as a flat file) with the white taken out softly, so its pale edges stay (raw RGBA). */
export function softKeyWhite(rgba: Buffer): Buffer {
  const out = Buffer.from(rgba);
  for (let p = 0; p < out.length; p += 4) {
    if (out[p + 3] < 255) continue;
    const dark = 255 - Math.min(out[p], out[p + 1], out[p + 2]);
    // fully gone at pure white, fully solid from a slight tint on
    out[p + 3] = Math.round(Math.max(0, Math.min(1, (dark - 6) / 30)) * 255);
  }
  return out;
}

/** «تكبير / تصغير / تحريك»: a layer's place and size changed by a step (percent of the design), kept inside the design. */
export interface PlaceStep {
  dx?: number;
  dy?: number;
  /** a multiplier of the width (1.1 = ten percent larger) */
  scale?: number;
}
export function placeLayer(l: { x: number; y: number; w: number }, step: PlaceStep): { x: number; y: number; w: number } {
  const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
  const r = (n: number) => Math.round(n * 100) / 100;
  const scale = Number.isFinite(step.scale) && step.scale ? clamp(step.scale, 0.5, 2) : 1;
  return { x: r(clamp(l.x + (Number.isFinite(step.dx) ? step.dx! : 0), 0, 100)), y: r(clamp(l.y + (Number.isFinite(step.dy) ? step.dy! : 0), 0, 100)), w: r(clamp(l.w * scale, 2, 200)) };
}

/**
 * Where an image layer lands on the design, in pixels: its centre is (x %, y %) of the design, its width is w % of the design's
 * width, and its height follows the picture's own shape (the same rule the page draws with). Used by the server's export.
 */
export function layerBox(l: { x: number; y: number; w: number }, design: { width: number; height: number }, picture: { width: number; height: number }) {
  const width = Math.max(1, Math.round((l.w / 100) * design.width));
  const height = Math.max(1, Math.round(width * (picture.height / picture.width)));
  return { width, height, left: Math.round((l.x / 100) * design.width - width / 2), top: Math.round((l.y / 100) * design.height - height / 2) };
}

/** Every visible pixel painted in one colour, its transparency kept (words drawn in the old words' own ink, raw RGBA). */
export function recolor(rgba: Buffer, ink: [number, number, number]): Buffer {
  const out = Buffer.from(rgba);
  for (let p = 0; p < out.length; p += 4) {
    if (out[p + 3] === 0) continue;
    out[p] = ink[0];
    out[p + 1] = ink[1];
    out[p + 2] = ink[2];
  }
  return out;
}

/**
 * The colour a design's words were drawn in: the average of the strongly coloured pixels of a region (raw RGBA) — the
 * words, not the pale decoration or the white around them. null when there are too few (white words, a photo): the caller
 * keeps the ink it already has.
 */
export function dominantInk(rgba: Buffer): [number, number, number] | null {
  let r = 0, g = 0, b = 0, n = 0;
  for (let p = 0; p < rgba.length; p += 4) {
    const R = rgba[p], G = rgba[p + 1], B = rgba[p + 2];
    if (Math.max(R, G, B) - Math.min(R, G, B) > 60 && Math.max(R, G, B) < 235) { r += R; g += G; b += B; n++; }
  }
  return n >= 200 ? [Math.round(r / n), Math.round(g / n), Math.round(b / n)] : null;
}

/** Claude's choice among the tries (1-based) as an index into the list, 0 when the answer is not usable. */
export function readBest(raw: unknown, tries: number): number {
  const v = Number((raw as { best?: unknown } | null)?.best);
  return Number.isInteger(v) && v >= 1 && v <= tries ? v - 1 : 0;
}
