// «ستوديو الأنمي» on Higgsfield Anime Studio's path (the owner, 20 December 2026: «احنا قلنا مساره نبي نفس هقسفيلد
// ستوديو انمي»). An anime project is one page with tabs — الملخص · السكربت · العناصر · المشاهد · المخرج الذكي · كل
// التوليدات — instead of the film maker's gated steps:
// - the script (written, pasted, a TXT / Fountain file or a PDF) → «استخرج العناصر»: the episodes and scenes, and every
//   character, place and prop;
// - each element gets its «الشكل الأساسي» picture (a character: one 16:9 sheet — front, back, a three-quarter portrait and
//   an eye strip; a place: an empty wide establishing shot with its way in, way out and landmark; a prop: alone on a plain
//   background), steered by its controls; a lasting change is a NEW VERSION under the same element, never a repaint;
// - a scene is made in «أداة الأنمي» (Anime Builder): the elements called with @, one of three ways in (up to 10 reference
//   pictures · a start and an end frame · text only), the style, the palette, the genre, the cut pace and the drawings per
//   second; the smart director writes the prompt (English only — no Chinese — held to the chosen generator's own limit),
//   a cheap draft first, then «اعتمد» makes the same shot at full quality;
// - the smart director orders an episode's scenes with each one's state in and out, generates the independent ones at
//   once and each dependent one after the scene it follows, and assembles the episode into «التسليمات» (an edit in حيدرة كت).
// Pure: shared by the server (src/lib/film/anime-studio.ts), the page and tests/film/anime-studio-path.test.ts.

import { ANIME_STYLE_IDS } from "./film-anime";
import { onlyResolution, VIDEO_MODELS, videoCostUsd, type VideoModel, type VideoResolution } from "./film";
import { MAGI_MIN_S, MAGI_PROMPT_MAX } from "./jawad/magi-2-5";
import { LIKENESS_SYSTEM, pronouns, type ConvertGender } from "./film-prompts/convert-person";

export type AnimeElementKind = "character" | "location" | "prop";
export const ELEMENT_PREFIX: Record<AnimeElementKind, string> = { character: "CHR", location: "LOC", prop: "PRP" };
export const ELEMENT_LABEL: Record<AnimeElementKind, string> = { character: "شخصية", location: "مكان", prop: "غرض" };

/** A character's controls («الستايل · الجسم · الوجه · الشعر»), in the person's words. */
export interface CharacterControls {
  body?: string;
  face?: string;
  hair?: string;
  outfit?: string;
}

export interface AnimeElementVersion {
  /** 1 = «الشكل الأساسي»; 2… = a lasting change */
  v: number;
  /** what changed, in the person's words (empty for the base look) */
  note: string;
}

export interface AnimeElement {
  id: string;
  kind: AnimeElementKind;
  name: string;
  /** the look in English, for the picture (written at extraction, editable) */
  look: string;
  /** a line in Arabic: who or what it is */
  about: string;
  controls?: CharacterControls;
  /** a character whose face is a soft light with no features (the owner, 21 December 2026: «مب غصب يسوي العيون المقربة،
   *  يمكن ابي الوجه نور مابي فيه ملامح»): no eye strip on its sheet, and the director never draws its eyes */
  faceLight?: boolean;
  /** «👥 مجموعة أشخاص» (the owner, 28 December 2026: «عدة أشخاص بصورة واحدة، يمكن 10 15، ما أبي نفس الشكل، مثلًا زوار»):
   *  this many DIFFERENT people in one picture instead of one character's front, back and face */
  people?: number;
  versions: AnimeElementVersion[];
  /** the person's own pictures of it: drawn in the work's style with its features kept (missing), or exactly as they are */
  photoLook?: "same";
  /** what those pictures show, read once for this set of them (`sig`) */
  seen?: ElementSeen;
  /** «🔎 ابحث»: what the web said about the topic the person set, and the look it replaced */
  research?: ElementResearch;
}

/** How many different people a group's picture may hold, as the page offers them. */
export const GROUP_SIZES = [3, 5, 8, 10, 12, 15] as const;
/** The people of a group element (0: a single character, a place or an object). */
export const peopleOf = (e: Pick<AnimeElement, "kind" | "people">) => (e.kind === "character" && e.people ? e.people : 0);
/** A group's size as kept: 2 to 15 people, else none (one character). */
export const cleanPeople = (v: unknown): number | undefined => {
  const n = Math.round(Number(v));
  return n >= 2 ? Math.min(n, GROUP_SIZES[GROUP_SIZES.length - 1]) : undefined;
};

/** The person's pictures of an element: «keep» = it is this one, keep its features; «idea» = inspiration only. */
export type PhotoUse = "keep" | "idea";
/** Pictures of each use an element takes. */
export const MAX_PHOTOS = 4;
export interface ElementSeen {
  sig: string;
  /** the look in English, from the pictures (it stands for the element's own while they are there) */
  look: string;
  /** a character only, from its «keep» pictures: who it is («the boy», «the young camel»), its features word for word */
  who?: string;
  gender?: ConvertGender;
  likeness?: string;
  outfit?: string;
  lower_body?: string;
}
export interface ElementResearch {
  topic: string;
  /** Arabic, for the person */
  facts: string;
  sources: string[];
  /** the look (and the outfit) before it, for «رجّع الوصف»; missing once its pictures changed what stands */
  was?: { look: string; outfit?: string };
}
/** The look that stands for an element now: from its pictures when it has them, else the written one. */
export const lookOf = (e: Pick<AnimeElement, "look" | "about" | "seen">) => e.seen?.look || e.look || e.about;

/** How the director makes an episode: ONE generation for as many scenes as fit (the owner: «الاولوية للتوليد الواحد»), or one per scene when the person wants it cut up. */
export type EpisodeBy = "one" | "scenes";
/** A run of consecutive scenes made in one generation; its video's ref_key is the group id (EP1-G1). */
export interface EpisodeGroup {
  id: string;
  scenes: string[];
  model: VideoModel;
  prompt?: string;
  /** what the prompt was written for (scenes, their words, lengths, elements, model): a change asks for a new prompt */
  sig?: string;
  /** the plan the prompt was written on (as a scene's promptPlan) */
  plan?: string;
  /** the voices the prompt was written on (as a scene's promptVoices) */
  voiced?: string;
  /** «أرسلها مع التوليد» turned off (as a scene's voices) */
  voices?: false;
}
export interface AnimeEpisode {
  id: string;
  title: string;
  by?: EpisodeBy;
  /** the one-generation way's own generator, apart from the scenes' (missing: the first scene's) */
  model?: VideoModel;
  groups?: EpisodeGroup[];
}

/** The three ways a scene's pictures go to the generator (Higgsfield: references · start/end frame · text). */
export type SceneMode = "refs" | "frames" | "text";
export const SCENE_MODES: { id: SceneMode; label: string; hint: string }[] = [
  { id: "refs", label: "🖼️ صور مرجعية", hint: "لين ١٠ صور من عناصرك" },
  { id: "frames", label: "🎬 صورة بداية ونهاية", hint: "اللقطة تبدأ من صورة وتنتهي بصورة" },
  { id: "text", label: "✍️ نص بس", hint: "بدون صور؛ العناصر توصف بالكلام" },
];
export const MAX_SCENE_REFS = 10;

export interface SceneBuilder {
  style: string;
  palette: string;
  genre: string;
  pace: string;
  fps: number;
}

export interface AnimeScene {
  id: string;
  episode: string;
  title: string;
  /** what happens, in Arabic */
  summary: string;
  /** the Arabic lines spoken in it («الاسم: الجملة» per line) */
  dialogue: string;
  /** element keys called in it (CHR-01, LOC-02-V2 …) */
  elements: string[];
  state_in: string;
  state_out: string;
  /** the scene ids that must be generated before this one (their result changes this one) */
  after: string[];
  seconds: number;
  model: VideoModel;
  mode: SceneMode;
  /** refs mode: the element keys whose pictures go, in order */
  refs: string[];
  /** frames mode: an element key or a generated still's asset id */
  start?: string;
  end?: string;
  builder: SceneBuilder;
  /** the generator makes its own sound (dialogue and effects) — off: silent, the voices go on in the edit */
  sound: boolean;
  /** the smart director's prompt (English), for `promptModel` */
  prompt?: string;
  promptModel?: VideoModel;
  /** the plan the prompt was written on (planSig): another plan since asks for a new prompt */
  promptPlan?: string;
  /** the finished voices the director's prompt was written on (voicesSig); missing: the words are the person's own */
  promptVoices?: string;
  /** the scene's earlier prompts, newest first: kept beside the box to copy or put back (the owner, 1 January 2027) */
  pastPrompts?: PastPrompt[];
  /** «أرسلها مع التوليد» turned off: the scene's finished voices do not go with its video (src/lib/film/voices-first.ts) */
  voices?: false;
  /** waiting for the scenes in `after`; the director starts it when they are done */
  queued?: boolean;
  /** (waiting) to be made again: it has its take already */
  again?: true;
  /** (waiting) the most its video may take, in halalas: the price the page showed when the episode was pressed («سعر الدورة») */
  agreed?: number;
}

export interface AnimeDeliverable {
  episode: string;
  editorId: string;
  at: string;
}

export interface AnimeState {
  on: true;
  /** 2 = Higgsfield's path (a page with tabs); without it, an older anime project on the film maker's steps */
  v: 2;
  /** seconds: the whole length the person chose at the studio's door (0 / missing = تلقائي) */
  brief: { idea: string; genre: string; ratio: string; language: "ar"; seconds?: number };
  script: { text: string; pdf?: { name: string; fileId: string } | null };
  extracted: boolean;
  episodes: AnimeEpisode[];
  scenes: AnimeScene[];
  elements: AnimeElement[];
  /** the builder's defaults for a new scene */
  builder: SceneBuilder;
  deliverables: AnimeDeliverable[];
  /** opened from a ready shot of «ملف التعليم» (config/film-anime-ready.ts): which one, and the element the person may take the place of */
  ready?: { id: string; hero: string };
}

// ───────────── Anime Builder («أداة الأنمي») ─────────────

export interface Choice {
  id: string;
  label: string;
  /** what goes in the prompt */
  en: string;
}

// Higgsfield's own lists (its Anime Builder, read 20 December 2026): 20 palettes, 4 genres, 5 tempos and 4 drawing rates,
// each with «تلقائي» (the director decides). The styles are the studio's own anime styles (config/film-anime.ts).
const AUTO: Choice = { id: "auto", label: "تلقائي", en: "" };

export const PALETTES: Choice[] = [
  AUTO,
  { id: "joy", label: "فرح", en: "Joy palette: warm saturated yellows, peach and sky blue, bright soft light" },
  { id: "sadness", label: "حزن", en: "Sadness palette: desaturated blues and greys, low contrast, cold soft light" },
  { id: "calm", label: "هدوء", en: "Calm palette: pale mint, soft white and light blue, even gentle light" },
  { id: "rage", label: "غضب", en: "Rage palette: deep reds and black, hard contrast, hot rim light" },
  { id: "fear", label: "خوف", en: "Fear palette: sickly greens and deep shadow, cold underlight" },
  { id: "romance", label: "رومانسية", en: "Romance palette: rose, lavender and warm gold, soft bloom" },
  { id: "nostalgia", label: "حنين", en: "Nostalgia palette: faded sepia and warm film tones, gentle grain" },
  { id: "mystery", label: "غموض", en: "Mystery palette: indigo, teal and violet, pools of light in darkness" },
  { id: "hope", label: "أمل", en: "Hope palette: dawn gold and clear blue, rising light" },
  { id: "loneliness", label: "وحدة", en: "Loneliness palette: muted slate blue and grey, one small warm light far away" },
  { id: "spring-bloom", label: "ربيع مزهر", en: "Spring Bloom palette: cherry pink, fresh green and soft white light" },
  { id: "high-summer", label: "عز الصيف", en: "High Summer palette: vivid cyan sky, lush greens, hard bright sun" },
  { id: "golden-autumn", label: "خريف ذهبي", en: "Golden Autumn palette: rust, amber and olive, low warm sun" },
  { id: "deep-winter", label: "عمق الشتاء", en: "Deep Winter palette: icy blue, white and steel grey, crisp cold light" },
  { id: "rainy-day", label: "يوم ممطر", en: "Rainy Day palette: wet blue-greys, reflections on every surface, muted light" },
  { id: "thunderstorm", label: "عاصفة رعدية", en: "Thunderstorm palette: bruised purple-grey sky, white lightning flashes, dark wet ground" },
  { id: "morning-fog", label: "ضباب الصبح", en: "Morning Fog palette: pale blue-grey haze, soft diffused light, shapes fading with distance" },
  { id: "blizzard", label: "عاصفة ثلجية", en: "Blizzard palette: white-out snow, pale blue shadows, near-monochrome" },
  { id: "heatwave", label: "موجة حر", en: "Heatwave palette: bleached orange and ochre, heat haze shimmer, harsh overhead sun" },
  { id: "clear-sky", label: "سماء صافية", en: "Clear Sky palette: deep clean blue sky, crisp whites, sharp daylight" },
];

export const GENRES: Choice[] = [
  AUTO,
  { id: "fight", label: "قتال", en: "Fight: action staged with clear geography, held poses that snap into smears and impact frames on every hit" },
  { id: "romance", label: "رومانسي", en: "Romance: lingering looks, small gestures, soft light and quiet held moments" },
  { id: "family", label: "عائلي", en: "Family: warm everyday life, gentle comedy, readable faces and natural acting" },
  { id: "thriller", label: "إثارة", en: "Thriller: tension, shadows, slow reveals and sudden sharp cuts" },
];

/** «أوبننق أنمي»: the pace whose plan is a fast cut list (openingAsk of config/film-plan.ts). */
export const OPENING_PACE = "opening";
export const PACES: Choice[] = [
  AUTO,
  { id: "one-take", label: "لقطة وحدة", en: "ONE continuous shot, no cut inside it" },
  { id: "slow", label: "بطيء", en: "slow tempo: shots of about 3–4 seconds" },
  { id: "steady", label: "متوازن", en: "steady tempo: shots of about 2–3 seconds" },
  { id: "fast", label: "سريع", en: "fast tempo: shots of about 1.5–2 seconds" },
  { id: "rapid", label: "خاطف", en: "rapid tempo: shots of about 1–1.5 seconds" },
  // (the owner, 28 December 2026, on the approved HappyWan video: «نبي جو التقطيع يكون خرافي»)
  { id: OPENING_PACE, label: "أوبننق أنمي", en: "ANIME OPENING cutting: most shots 0.4–1 second, every one a different size, height and side, with a few longer beats to breathe; one HELD silent moment (0.5–1 second, no movement but cloth and hair) right before the biggest hit, then the hit with its impact frame" },
];

/** Drawings per second (0 = تلقائي): anime is drawn on threes, twos or ones. */
export const FPS_OPTIONS = [0, 8, 12, 16, 24] as const;
export const fpsLine = (fps: number) =>
  !fps
    ? "acting animated on twos, fast action on ones, with drawn smear frames on the fastest movements"
    : fps <= 8
      ? "limited animation on threes (8 drawings per second): poses held, then snapped"
      : fps <= 12
        ? "animated on twos (12 drawings per second), classic TV anime motion; the fastest strokes on ones"
        : fps <= 16
          ? "animated at 16 drawings per second: smoother than twos, still drawn"
          : "full animation on ones (24 drawings per second), fluid sakuga motion";

/**
 * A REAL style («البلوكبستر», the owner, 31 December 2026): the scene is filmed, not drawn. The smart director's rules are
 * written for animation (and stay cached as they are), so this goes with the scene's own message, above them.
 */
export const REAL_FPS_LINE = "live action at 24 frames per second, natural speed and natural motion blur";
export const REAL_SCENE_NOTE = `LIVE ACTION — this work's style is REAL. It goes ABOVE every animation word in your rules, the genre and the tempo:
- The film is shot with a real cinema camera: real people with real skin (pores, fine hair, small flaws; never smooth or plastic), real cloth, materials, dust and light. Never animation, drawing, line art, cel shading, a CG or game look.
- FACES: each one's real face exactly as in his picture (shape, eyes, nose, beard, hair, skin, age), never beautified, never enlarged eyes.
- LOOK is cinematography: lens, light, colour grade, depth of field, haze, grain. No drawing technique and no drawing rate.
- MOTION is natural acting with weight. No smears, speed lines, impact frames, flash frames, held drawings or limited animation: a hit is told by weight, dust, debris, sound and a shake of the camera; a held beat is people standing still and breathing.
- With a reference sheet, the film after it is "full-frame live-action film", not animation.
- Never write the words anime, animation, cartoon, drawn, cel or smear in the prompt, not even to forbid them: say what is wanted.`;

export const DEFAULT_BUILDER: SceneBuilder = { style: ANIME_STYLE_IDS[2], palette: "auto", genre: "auto", pace: "auto", fps: 0 };

export const pick = (list: Choice[], id: string) => list.find((c) => c.id === id) ?? list[0];

/** A prompt that left a scene's box: written again, emptied or swapped. */
export interface PastPrompt {
  text: string;
  /** the generator it was written for */
  model?: VideoModel;
}
/** How many of them a scene keeps. */
export const MAX_PAST_PROMPTS = 6;
const cleanPast = (v: unknown): PastPrompt[] =>
  (Array.isArray(v) ? v : []).flatMap((x) => (x && typeof x.text === "string" && x.text.trim() ? [{ text: x.text.slice(0, 60000), ...(isAnimeModel(x.model) ? { model: x.model } : {}) }] : [])).slice(0, MAX_PAST_PROMPTS);
/** Puts the scene's prompt among its earlier ones (once each). The box itself is not touched. */
export function keepPast(s: Pick<AnimeScene, "prompt" | "promptModel" | "pastPrompts">): void {
  const text = s.prompt?.trim();
  if (text) s.pastPrompts = [{ text, ...(s.promptModel ? { model: s.promptModel } : {}) }, ...(s.pastPrompts ?? []).filter((p) => p.text !== text)].slice(0, MAX_PAST_PROMPTS);
}
/**
 * What happens to a scene's prompt at the next generation. Changing the generator keeps it (the owner, 1 January 2027: «مب شرط
 * لو غيرت المولد ينحذف البرومبت»): it goes as it is. The director's own is written again only when the new generator cannot take
 * it: too long, naming more pictures than it takes, written for Kling 4.5's reference sheet and the other takes no sheet (or
 * the reverse), or — `was`, the scene before — timed for more seconds or for another way in. The person's words (no
 * `promptVoices`) are never written over.
 */
export function promptFate(s: Pick<AnimeScene, "prompt" | "promptModel" | "promptVoices" | "model" | "mode" | "seconds">, was?: Pick<AnimeScene, "mode" | "seconds">): "write" | "send" {
  if (!s.prompt?.trim()) return "write";
  if (!s.promptVoices || !s.promptModel || s.promptModel === s.model) return "send";
  if (was && (was.seconds !== s.seconds || was.mode !== s.mode)) return "write";
  const pictures = Math.max(0, ...[...s.prompt.matchAll(/<<<image_(\d+)>>>/g)].map((m) => Number(m[1])));
  if (s.mode === "refs" && pictures > refsFor(s.model)) return "write";
  return usesSheet({ model: s.promptModel, mode: s.mode }) !== usesSheet(s) || promptSize(s.model)(s.prompt) > PROMPT_LIMIT[s.model] ? "write" : "send";
}

// ───────────── each generator's prompt limit (the smart director writes within it) ─────────────

/**
 * The longest prompt each generator's API takes, in characters (checked 20 December 2026 on fal's OpenAPI schemas and
 * BytePlus' docs): Kling 4.5 52,000 · Kling 4.0 26,000 · HappyWan 25,000 · Wan 3.0 20,000; PixVerse V7 is held to the
 * 2,048 bytes the site already sends it; Seedance publishes no hard limit and asks for under 1,000 English words (~6,000
 * characters). The smart director writes within it — never over — and its length follows the shot, not the limit.
 */
export const PROMPT_LIMIT: Record<VideoModel, number> = {
  "seedance-2.5": 6000,
  "seedance-2.0": 6000,
  "seedance-real-face": 6000,
  "wan-3.0": 20000,
  "happy-wan": 25000,
  "pixverse-v7": 2048,
  "kling-4": 26000,
  "kling-4.5": 52000,
  // (the shorter of its two partners' limits)
  "magi-2.5": MAGI_PROMPT_MAX,
};
/**
 * The length the director aims for: about 450 characters a second of video (Higgsfield's own Kling 4.5 prompts run
 * 2,000–16,000 characters for 4–45 s), at least 1,500, never above 90% of the generator's limit.
 */
export const promptTarget = (m: VideoModel, seconds = 10) => Math.min(Math.floor(PROMPT_LIMIT[m] * 0.9), Math.max(1500, Math.round(seconds * 450)));

/** A prompt's length as its generator counts it: bytes for PixVerse V7, characters for the others. */
export const promptSize = (m: VideoModel) => (t: string) => (m === "pixverse-v7" ? Buffer.byteLength(t, "utf8") : t.length);

/** Held to the limit at the last full sentence (or line) that fits (`reserve`: what the site adds after it needs its room). */
export function fitPrompt(prompt: string, m: VideoModel, reserve = 0): string {
  const max = PROMPT_LIMIT[m] - reserve;
  const p = prompt.trim();
  if (Buffer.byteLength(p, "utf8") <= max) return p;
  let cut = p;
  while (Buffer.byteLength(cut, "utf8") > max) cut = cut.slice(0, Math.floor(cut.length * 0.95));
  const end = Math.max(cut.lastIndexOf(". "), cut.lastIndexOf("\n"));
  return (end > max * 0.6 ? cut.slice(0, end + 1) : cut).trim();
}

/**
 * Which ways in a generator takes. Kling 4.5 takes no reference pictures, so — as Higgsfield does on it — its references
 * go as ONE numbered panel sheet sent as the start frame: the video holds it a quarter of a second, then hard-cuts into
 * the film (that quarter is trimmed in the edit).
 */
export const modesFor = (m: VideoModel): SceneMode[] => (m === "kling-4.5" || m === "magi-2.5" || m === "seedance-2.5" || m === "seedance-2.0" ? ["refs", "frames", "text"] : ["refs", "text"]);
/** Kling 4.5's panel sheet: up to 10 panels, like Higgsfield Anime Studio's 10 references; the others take references as pictures. */
export const SHEET_PANELS = 10;
export const refsFor = (m: VideoModel) => (m === "kling-4.5" ? SHEET_PANELS : Math.min(MAX_SCENE_REFS, VIDEO_MODELS[m].maxImages));
/** The sheet is held 6 frames (a quarter of a second) before the hard cut. */
export const SHEET_HOLD_MS = 250;
/** Takes up to four at once (Higgsfield: «up to 4 takes per prompt»). */
export const MAX_TAKES = 4;

/** The element keys whose pictures go with a scene, in the order they go (references: as on Higgsfield, the elements called
 *  with @, in the person's order when he set one; frames: the start, then the end). */
export const pictureKeys = (s: Pick<AnimeScene, "model" | "mode" | "refs" | "elements" | "start" | "end">): string[] =>
  s.mode === "text" ? [] : s.mode === "frames" ? [s.start, s.end].filter((x): x is string => !!x) : (s.refs.length ? s.refs : s.elements).slice(0, refsFor(s.model));
type SentScene = Pick<AnimeScene, "model" | "mode" | "refs" | "elements" | "start" | "end" | "seconds">;
/**
 * What a scene's video is asked for as, at the quality the person chose (`drawn`: whether an element has its picture). Kling
 * 4.5 makes a 480p draft or the full 1080p, and its reference sheet's quarter second comes on top (a second, as Higgsfield's
 * team made their takes a little longer). MAGI-2.5 makes 1080p only, from 4 seconds.
 */
export function sentAs(s: SentScene, wanted: VideoResolution, drawn: (key: string) => boolean): { resolution: VideoResolution; durationSec: number; sheet: boolean } {
  const sheet = usesSheet(s) && pictureKeys(s).some(drawn);
  return { sheet, resolution: onlyResolution(s.model) ?? (s.model === "kling-4.5" && wanted !== "480p" ? "1080p" : wanted), durationSec: Math.max(s.model === "magi-2.5" ? MAGI_MIN_S : 3, Math.min(VIDEO_MODELS[s.model].maxSeconds, Math.round(s.seconds) + (sheet ? 1 : 0))) };
}
/** Kling 4.5's references go as one numbered panel sheet (the start frame), as Higgsfield does on it. */
export const usesSheet = (s: Pick<AnimeScene, "model" | "mode">) => s.model === "kling-4.5" && s.mode === "refs";
/** What that video costs us, in dollars, with these seconds of reference videos beside it (its plan's, its people's). */
export function sentUsd(s: SentScene, wanted: VideoResolution, drawn: (key: string) => boolean, refSeconds = 0): number {
  const { resolution, durationSec } = sentAs(s, wanted, drawn);
  return videoCostUsd(s.model, resolution, durationSec, refSeconds);
}

/** The second Kling 4.5's reference sheet adds to a video (0: none): at «سعر الدورة» it is on us (the owner, 1 January 2027). */
export const sheetSeconds = (s: SentScene, durationSec: number, sheet: boolean) => (sheet ? Math.max(0, durationSec - Math.max(3, Math.min(VIDEO_MODELS[s.model].maxSeconds, Math.round(s.seconds)))) : 0);
/** What «سعر الدورة» is built on for that video: its cost, without the sheet's second. */
export function courseSentUsd(s: SentScene, wanted: VideoResolution, drawn: (key: string) => boolean, refSeconds = 0): number {
  const { resolution, durationSec, sheet } = sentAs(s, wanted, drawn);
  return videoCostUsd(s.model, resolution, durationSec - sheetSeconds(s, durationSec, sheet), refSeconds);
}

/** The generators on offer in the studio (all of them; «Seedance وجه واقعي» is for real faces, not anime). */
export const ANIME_MODELS = (Object.keys(VIDEO_MODELS) as VideoModel[]).filter((m) => m !== "seedance-real-face");
/** The longest reference video each generator takes (seconds); none here = it takes no video («📐 تخطيط بالكود» can't go with it). */
export const PLAN_MAX_SECONDS: Partial<Record<VideoModel, number>> = { "seedance-2.5": 30, "seedance-2.0": 15, "wan-3.0": 15, "happy-wan": 45, "pixverse-v7": 30, "magi-2.5": 30 };
/** Why a scene's code plan can't go with its video (null = it goes): the generator, the way in, or the plan's length. */
export function planBlock(s: { model: VideoModel; mode: SceneMode }, seconds: number): string | null {
  const max = PLAN_MAX_SECONDS[s.model];
  const label = VIDEO_MODELS[s.model].label;
  if (!max) return `${label} ما يقبل فيديو مرجعي؛ اختر HappyWan أو PixVerse V7 أو Seedance أو Wan 3.0 أو MAGI-2.5 عشان ينرسل التخطيط.`;
  if (s.mode === "frames") return "التخطيط ينرسل مع «صور مرجعية» أو «نص بس»، مو مع صورة البداية والنهاية.";
  if (seconds > max) return `${label} ياخذ تخطيط لين ${max} ثانية، وهذا ${seconds}. قصّر المشهد أو قسّمه أو غيّر المولّد.`;
  return null;
}
export const isAnimeModel = (m: unknown): m is VideoModel => typeof m === "string" && (ANIME_MODELS as string[]).includes(m);
/** Every generator here makes the scene's own sound but Kling 4.5. */
export const makesSound = (m: VideoModel) => m !== "kling-4.5";
/**
 * What changes in a scene when its generator does. On Kling 4.5 «صوت مدمج» is off because it makes none, not because the
 * person turned it off: leaving it for a generator that makes sound turns it on. Between those, the person's choice stays.
 */
export function onModel(s: Pick<AnimeScene, "model" | "mode" | "seconds" | "sound">, model: VideoModel): Pick<AnimeScene, "model" | "mode" | "seconds" | "sound"> {
  const modes = modesFor(model);
  return {
    model,
    mode: modes.includes(s.mode) ? s.mode : modes[0],
    seconds: Math.min(s.seconds, VIDEO_MODELS[model].maxSeconds),
    sound: makesSound(model) && (!makesSound(s.model) || s.sound),
  };
}

/** The generator an episode's one generation goes to (the owner, 31 December 2026: «التوليد الموحد اختيار المولد حقه بروحه عن البقية»). */
export const oneModel = (ep: Pick<AnimeEpisode, "model"> | undefined, scenes: AnimeScene[]): VideoModel => ep?.model ?? scenes[0]?.model ?? ANIME_MODELS[0];
/** An episode's scenes as its one generation makes them: all on its generator, whatever each is set to alone. */
export const asOne = (ep: Pick<AnimeEpisode, "model"> | undefined, scenes: AnimeScene[], model = oneModel(ep, scenes)): AnimeScene[] => scenes.map((s) => (s.model === model ? s : { ...s, ...onModel(s, model) }));

// ───────────── element pictures ─────────────

/** "CHR-01" for the base look, "CHR-01-V2" for a later version. */
export const elementKey = (id: string, v: number) => (v > 1 ? `${id}-V${v}` : id);
export const parseKey = (key: string): { id: string; v: number } | null => {
  const m = /^((?:CHR|LOC|PRP)-\d{2})(?:-V(\d+))?$/.exec(key);
  return m ? { id: m[1], v: m[2] ? Number(m[2]) : 1 } : null;
};
export const ANIME_KEY = /^(?:CHR|LOC|PRP)-\d{2}(?:-V\d+)?$/;

/** A character's face in the work's style, drawn from its real picture before its sheet («CHR-01:F»). */
export const faceKey = (id: string) => `${id}:F`;
export const FACE_KEY = /^CHR-\d{2}:F$/;

const CHARACTER_LAYOUT =
  "ONE 16:9 character sheet on a plain light grey background, no text, no labels, no numbers: LEFT a full-body turnaround — front view and back view standing side by side in a neutral pose, same scale, head to toe; RIGHT a large three-quarter portrait (head and shoulders) with a calm expression; under the left panel a thin EYE STRIP: a tight close-up of both eyes (iris shape, colour, highlights, lashes) so the eyes never drift between shots. Same character, same outfit and colours in every panel, clean line art and flat cel shading.";
const CHARACTER_LAYOUT_LIGHT =
  "ONE 16:9 character sheet on a plain light grey background, no text, no labels, no numbers: LEFT a full-body turnaround — front view and back view standing side by side in a neutral pose, same scale, head to toe; RIGHT a large three-quarter portrait (head and shoulders). The FACE is a soft white glowing light in every panel: no eyes, nose, mouth or any facial feature is ever drawn. Same character, same outfit and colours in every panel, clean line art and flat cel shading.";
/** «👥 مجموعة أشخاص»: a line-up of different people. `exact`: the group of the person's own picture, as it is there. */
const groupLayout = (n: number, faceLight: boolean, exact: boolean) =>
  [
    `ONE 16:9 picture on a plain light grey background, no text, no labels, no numbers: ${exact ? "every person of the attached picture, each once" : `EXACTLY ${n} DIFFERENT people`}, standing side by side in relaxed natural poses, turned to the viewer, ${n > 6 ? "in two staggered rows, the back row raised so that nobody hides another's face or clothes" : "in one row"}. Every one full body, head to toe, at the same scale.`,
    exact ? "" : "NO TWO LOOK ALIKE: each has his own age, height, build, skin tone, hair or head covering, and his own clothes and colours; never the same outfit twice, never the same person again from another angle. The description decides who they are (men, women, children, ages, dress): add nobody it leaves out.",
    faceLight ? "Every FACE is only a soft white glowing light: no eyes, nose, mouth or any facial feature is ever drawn." : `${exact ? "Every face is" : "Every face is different,"} clear and finished, the back row too.`,
    "This is NOT a single character's sheet: no turnaround, no back view, no portrait panel, no eye strip, clean line art and flat cel shading.",
  ].filter(Boolean).join(" ");
const LOCATION_LAYOUT =
  "ONE 16:9 wide establishing shot of the place, EMPTY of people, eye level, everything in clear view: a visible way in and way out and one clear landmark that makes the place recognisable from any angle. No text.";
const PROP_LAYOUT = "The object ALONE, centred, whole and in clear view, three-quarter angle, on a plain light grey background with a soft shadow. No hands, no people, no text.";

/** How a drawn sheet's finish is asked for (the layouts' last words); a real style, the picture's own look and a style's board put theirs there. */
const DRAWN_FINISH = ", clean line art and flat cel shading.";
const REAL_FINISH = ", every person a real human photographed with a cinema camera in soft even light: natural skin with pores, fine hairs and small flaws, real cloth. A photograph, not a drawing or a 3D render.";
const REAL_THING = " A real photograph: real materials with their wear and texture, not a drawing or a 3D render.";

/** The picture's prompt: the chosen style, the element's look (and controls), the layout of its kind, and a version's change. */
/**
 * «عباية راس» / «عباية زينبية» (the owner, 21 December 2026): always the head abaya of «السيدة فاطمة بنت أسد تتجه للكعبة»
 * v2 — ONE piece from the top of the head to the feet, never a shoulder abaya.
 */
export const ZAYNABI_ABAYA_EN =
  "a single-piece, very loose, flowing full-head abaya (Zaynabi head abaya) that starts at the very top of the head and falls in ONE piece over the whole body to the feet, leaving only the hands visible — never a shoulder abaya, never a separate headscarf; deep black fabric with subtle dark-indigo cel highlights, folds sweeping gently";
const ABAYA_WORDS = /عباي|عباء|zaynabi|head abaya|full-head abaya/i;
/** True when an element's words ask for the head abaya. */
export const wantsZaynabiAbaya = (...texts: (string | undefined)[]) => texts.some((t) => !!t && ABAYA_WORDS.test(t));

/**
 * «أي معصوم يكون النور نفس صورة الإمام علي» (the owner, 21 December 2026): every face-light character is drawn with the
 * face light of Imam Ali's battle sheet from «ضربة علي» (public/film/masoom-light.jpg), attached as the LAST picture.
 */
export const MASOOM_LIGHT_REF = "/film/masoom-light.jpg";
export const MASOOM_LIGHT_NOTE =
  "FACE LIGHT REFERENCE: the LAST attached picture shows the face light to copy. Draw the face EXACTLY like it: one soft radiant white-gold glowing oval where the face would be, a faint warm halo around the head, no eyes, nose, mouth or skin. Take ONLY the face light from that picture — never its clothes, turban, cloak, armour, weapons, colours, pose or background.";

/** What the style's own board (its approved master) is for: `n` is its place among the attached pictures. */
const boardNote = (n: number) =>
  `STYLE BOARD: Picture ${n} (attached) is the approved master of the STYLE. Take ONLY the look from it: shape language, two-tone painted shading, painted edges, brush and paper grain, palette, light. Never draw the board itself, its panels, swatches, labels, spheres or cubes.`;

/** The pictures sent with an element's drawing, in this order: `keep` of them ARE it, then `ideas` of inspiration. */
export interface PromptPictures {
  /** how many pictures show the element itself */
  keep: number;
  /** «style»: redrawn in the work's style with its features kept · «same»: exactly as in the pictures · «face»: the one picture is its approved face, already in the style */
  as: "style" | "same" | "face";
  seen?: ElementSeen;
  ideas: number;
}

const THING = { character: "character", location: "place", prop: "object" } as const;
const thingOf = (kind: AnimeElementKind, people = 0) => (people ? "group of people" : THING[kind]);
const span = (from: number, n: number) => (n > 1 ? `Pictures ${from}–${from + n - 1} (attached, in order)` : `Picture ${from} (attached)`);

/** What the attached pictures are for, one clear block each. */
function pictureBlocks(kind: AnimeElementKind, p: PromptPictures, outfit?: string, faceLight?: boolean, people = 0, real = false): string[] {
  const thing = thingOf(kind, people);
  const s = p.seen;
  const out: string[] = [];
  if (p.keep > 0) {
    const where = span(1, p.keep);
    const many = p.keep > 1;
    if (people && (p.as !== "same" || faceLight)) {
      out.push(`PEOPLE WHO ARE IN THE GROUP: ${where} show${many ? "" : "s"} people who stand among them. ${real ? "Show each of them ONCE, the same real person and" : "Draw each of them ONCE, redrawn in the STYLE above and"} recognisable at first sight${faceLight ? " by build and clothes (the face is only light)" : ": the same face, age, hair, build and clothes"}; everyone else in the group is a new, different person who does not look like them.${real ? "" : " No photographic texture anywhere."}`);
    } else if (kind === "character" && !faceLight && p.as === "face") {
      const g = pronouns(s?.gender ?? "man");
      out.push(`THE SAME CHARACTER: ${where} is this character, already drawn in the style. It must be the EXACT same character, do not redesign ${g.him} and do not make ${g.him} younger or older: copy ${g.his} face shape, eyes, eyebrows, nose, mouth, ears, hair shape and colour, skin tone, age, head size and proportions, ${outfit || s?.outfit || "the outfit"}, and the exact same art style, line work and colours. Only the background, the framing and the pose change${s?.lower_body && !outfit ? `; ${s.lower_body.replace(/\.$/, "")}` : ""}.`);
    } else if (kind === "character" && faceLight) {
      out.push(`ITS OWN PICTURE: ${where} show${many ? "" : "s"} this character's build, clothes and colours: keep them the same. Never copy a face from ${many ? "them" : "it"}: the face is only light.`);
    } else if (p.as === "same") {
      out.push(`MAKE THE SHEET FROM ITS PICTURE: ${where} show${many ? "" : "s"} this exact ${thing}. Keep it EXACTLY as it is: the same ${kind === "character" ? "face, age, hair, body and outfit" : "design, layout, shapes and proportions"}, the same colours and materials, and the same art style and rendering as the picture${many ? "s" : ""}. Nothing is redesigned, added or beautified; only the framing asked for below changes.`);
    } else {
      out.push(`KEEP ITS FEATURES: ${where} show${many ? "" : "s"} the real ${thing}. ${real ? `Photograph THIS SAME ${thing} again` : `Redraw THIS SAME ${thing} in the STYLE above`}, recognisable at first sight to someone who knows it: ${kind === "character" ? `the same face, age, hair and build, ${real && outfit ? `now wearing ${outfit}` : "the same outfit"}` : kind === "location" ? "the same layout, buildings, openings, landmark, proportions, materials and colours, each thing where it stands" : "the same shape, parts, proportions, materials, colours and markings"}. Do not design another one. ${real ? "Only the framing, the background and the light change; nothing is smoothed or beautified" : "Only the drawing changes: fully in the style, no photographic texture anywhere"}${kind === "location" ? "; people in the picture are left out" : ""}.`);
    }
  }
  if (p.ideas > 0) out.push(`INSPIRATION ONLY: ${span(p.keep + 1, p.ideas)} ${p.ideas > 1 ? "are" : "is"} for ideas — mood, shapes, clothing details, materials, colours — where they fit the description. The design stays our own: never copy a picture, a real person's face, a known character, text or a logo from ${p.ideas > 1 ? "them" : "it"}.`);
  return out;
}

export function elementPrompt(o: { kind: AnimeElementKind; look: string; controls?: CharacterControls; faceLight?: boolean; /** a group of this many different people (peopleOf) */ people?: number; styleText: string; change?: string; pictures?: PromptPictures; /** the style's board goes along (its ready master), right after `pictures` */ board?: boolean; /** a real style: photographed, not drawn */ real?: boolean }): string {
  const people = o.kind === "character" ? (o.people ?? 0) : 0;
  // (body, face, hair and outfit are one character's; a group is told by its description)
  const c = people ? {} : (o.controls ?? {});
  const controls = o.kind === "character" ? [c.body && `Body: ${c.body}.`, c.face && `Face: ${c.face}.`, c.hair && `Hair: ${c.hair}.`, c.outfit && `Outfit: ${c.outfit}.`].filter(Boolean).join(" ") : "";
  // «نفس الشكل بالضبط»: the picture's own drawing is the style
  const same = !!o.pictures?.keep && o.pictures.as === "same" && !o.faceLight;
  const layout = people ? groupLayout(people, !!o.faceLight, same) : o.kind === "character" ? (o.faceLight ? CHARACTER_LAYOUT_LIGHT : CHARACTER_LAYOUT) : o.kind === "location" ? LOCATION_LAYOUT : PROP_LAYOUT;
  return [
    same ? "" : `STYLE (follow exactly): ${o.styleText}`,
    o.board && !same ? boardNote((o.pictures ? o.pictures.keep + o.pictures.ideas : 0) + 1) : "",
    `${people ? (same ? "A GROUP OF PEOPLE" : `A GROUP OF ${people} DIFFERENT PEOPLE`) : o.kind === "character" ? "CHARACTER" : o.kind === "location" ? "PLACE" : "PROP"}: ${o.look.trim()}${controls ? ` ${controls}` : ""}`,
    ...(o.pictures ? pictureBlocks(o.kind, o.pictures, c.outfit, o.faceLight, people, !!o.real) : []),
    o.kind === "character" && o.faceLight ? (people ? MASOOM_LIGHT_NOTE.replace("Draw the face EXACTLY", "Draw EVERY face EXACTLY") : MASOOM_LIGHT_NOTE) : "",
    wantsZaynabiAbaya(o.look, o.change, controls) ? `ABAYA (exactly this, it overrides any other abaya wording): ${ZAYNABI_ABAYA_EN}.` : "",
    o.change ? `THIS VERSION: the same ${thingOf(o.kind, people)} as the attached picture, changed only like this: ${o.change.trim()}. Everything else stays exactly as in the attached picture.` : "",
    same ? layout.replace(DRAWN_FINISH, ", in the picture's own art style.") : o.board ? layout.replace(DRAWN_FINISH, ", painted exactly like the STYLE BOARD.") : o.real ? (o.kind === "character" ? layout.replace(DRAWN_FINISH, REAL_FINISH) : layout + REAL_THING) : layout,
  ]
    .filter(Boolean)
    .join("\n\n");
}

/**
 * The approved way to keep a person's features (2 November 2026, config/film-prompts/convert-person.ts): his face is drawn
 * alone in the style from his real picture first, and the sheet is drawn from that face only — a sheet straight from the
 * photo redesigned him.
 */
export function facePrompt(s: ElementSeen, styleText: string, photos: number, controls: CharacterControls = {}, board = false): string {
  const asked = [controls.hair && `hair: ${controls.hair}`, controls.face && `face: ${controls.face}`, controls.body && `body: ${controls.body}`, controls.outfit && `wears ${controls.outfit} instead of the outfit in the photo`].filter(Boolean).join("; ");
  return [
    `Transform ${s.who || `the ${s.gender ?? "person"}`} in the reference photo into a character drawn fully in the STYLE below. Still image, waist-up portrait.`,
    photos > 1 ? `${board ? `The first ${photos}` : `All ${photos}`} attached photos show the same one; the FIRST is the main reference.` : board ? "The FIRST attached picture is the reference photo." : "",
    (s.likeness ?? "").trim(),
    asked ? `CHANGES ASKED FOR (only these): ${asked}.` : "",
    wantsZaynabiAbaya(controls.outfit) ? `ABAYA: ${ZAYNABI_ABAYA_EN}.` : "",
    `STYLE: ${styleText.trim()} Fully stylized, not semi-realistic, no photographic texture anywhere.`,
    board ? boardNote(photos + 1) : "",
    "AVOID: photorealism, realistic skin pores, warped features, extra people, text, logos, watermark.",
  ]
    .filter(Boolean)
    .join(" ");
}

// ───────────── reading the person's pictures ─────────────

const s0 = { type: "string" } as const;
/** What Claude returns for an element's pictures: its look, and for a character with its own pictures its features too. */
export const photoReadSchema = (likeness: boolean) => {
  const properties = { look: s0, about: s0, ...(likeness ? { who: s0, gender: { type: "string", enum: GENDERS }, likeness: s0, outfit: s0, lower_body: s0 } : {}) };
  return { type: "object", additionalProperties: false, required: Object.keys(properties), properties } as const;
};

/** Claude looks at an element's pictures before it is drawn. `likeness`: a character whose own face must stay the same. */
export function photoReadRules(kind: AnimeElementKind, keep: number, likeness: boolean, faceLight = false, people = 0): string {
  const thing = thingOf(kind, people);
  return [
    `You are the design-sheet artist of an anime studio. You prepare ONE ${thing} for drawing from the pictures attached to the message, which says what each picture is for.`,
    `Return "look": one English paragraph (at most 1200 characters) that describes the ${thing} for its sheet — ${people ? `who these ${people} different people are together (ages, men, women or children as told, dress and colours, what they carry), and each person the pictures show in a few words` : kind === "character" ? "age, build, face, eyes, hair, skin, outfit and colours, a signature detail" : kind === "location" ? "layout, buildings, openings, landmark, materials, colours, light" : "shape, parts, material, colours, markings, size"}.${keep ? ` The pictures of the ${thing} itself decide everything they show, even where the written description says otherwise; the description only fills what they do not show.` : " Start from the written description (keep its story facts) and enrich it with ideas from the inspiration pictures; never describe a real person's face or a known character from them."} No text and no logos.`,
    `Return "about": one short Arabic line that says who or what it is (keep the given one when it still fits).`,
    faceLight ? `This character's face is a soft light with no features: start the look with "FACE = LIGHT:" and never describe a face or eyes.` : "",
    likeness
      ? `${LIKENESS_SYSTEM.split("\nAlso return:")[0].replace("Look ONLY at the attached photo.", "Look ONLY at the pictures of the character itself (the first one is the main one).")}
That filled block is "likeness". When the picture shows an animal, a creature or an already drawn character instead of a real person, fill the same template for it in the same detail, naming what it is.
Also return: "who" — how to call it in "Transform … in the reference photo", e.g. "the boy", "the woman", "the young camel"; "gender" — boy, girl, man or woman (for an animal or creature the one its pronouns follow); "outfit" — the outfit in the picture, short, no logos or badges ("" when it wears nothing); "lower_body" — what it wears below the waist on full-body views, as one clause; when the picture does not show it, choose what suits the outfit.`
      : "",
  ]
    .filter(Boolean)
    .join("\n\n");
}

// ───────────── «🔎 ابحث»: the web, before the sheet ─────────────

export const RESEARCH_TOPIC_MAX = 600;

/** The robot searches a topic for one element and writes its look from what it found. */
export const elementResearchRules = (kind: AnimeElementKind, keepsPicture: boolean, people = 0) => `You research the web so that ONE ${thingOf(kind, people)}${people ? ` (${people} people, no two alike: the look tells the range of ages, dress and colours among them)` : ""} of an Arabic anime work is drawn truthfully. Search reliable sources (reference works, museums, histories, official bodies, scholarship; Arabic sources when good ones exist) for the topic the client sets, and only for it: what it really LOOKED like — ${kind === "character" ? "clothing layer by layer, fabrics, headwear, hair, footwear, what is carried, colours, what people of that time, place and role wore" : kind === "location" ? "plan and layout, building materials, doors, roofs, furniture, plants, colours, light, scale" : "shape, parts, materials, colours, size, how it is held or used"}.
Every fact comes from a source you found. When nothing reliable turns up for a part, say so in the facts and leave it out of the look; never invent.
Religious history: prefer Twelver Shia sources, tell a narration as «روي», and never describe the face of a Ma'sum (a face-light character keeps "FACE = LIGHT:" at the start of its look).
Answer with these headings exactly, nothing before or after:
## LOOK
one English paragraph (at most 1200 characters): the full description for its sheet. Start from the CURRENT LOOK, keep its story facts${keepsPicture ? " and every feature that comes from the client's own pictures" : ""}, and correct and enrich the rest with what you found. No text, no logos.
${kind === "character" ? "## OUTFIT\none English line (at most 280 characters): only what the character wears and carries.\n" : ""}## FACTS
in simple Arabic, 3 to 7 short lines starting with «- »: what you found that decides how it is drawn, with dates, places and materials.`;

/** The robot's answer → the look, the outfit and the facts (null when it wrote no look). */
export function readElementResearch(text: string): { look: string; outfit: string; facts: string } | null {
  const part = (name: string) => new RegExp(`^##\\s*${name}\\s*\\n([\\s\\S]*?)(?=^##\\s|$(?![\\s\\S]))`, "im").exec(text.replace(/\r/g, ""))?.[1].trim() ?? "";
  const look = part("LOOK").replace(/\s+/g, " ").slice(0, 3000);
  return look ? { look, outfit: part("OUTFIT").replace(/\s+/g, " ").slice(0, 300), facts: part("FACTS").slice(0, 4000) } : null;
}

// ───────────── the smart director's order ─────────────

/** Scenes that can start now: not generated yet and every scene they follow already has a video. */
export function readyScenes(scenes: AnimeScene[], done: Set<string>): AnimeScene[] {
  return scenes.filter((s) => !done.has(s.id) && s.after.every((a) => done.has(a) || !scenes.some((x) => x.id === a)));
}

/**
 * What «ولّد الحلقة» makes: the scenes still without a take, and when every one has its take, all of them again, as many times
 * as the person likes (the owner, 1 January 2027: «ماله دخل كم مرة اعيد»).
 */
export function toMake<T extends { id: string }>(scenes: T[], covered: Set<string>): T[] {
  const left = scenes.filter((s) => !covered.has(s.id));
  return left.length ? left : scenes;
}

/** A dependency loop (a scene waiting, through others, for itself), or null. */
export function afterLoop(scenes: AnimeScene[]): string | null {
  const by = new Map(scenes.map((s) => [s.id, s]));
  const seen = new Set<string>();
  const stack = new Set<string>();
  const visit = (id: string): string | null => {
    if (stack.has(id)) return id;
    if (seen.has(id)) return null;
    seen.add(id);
    stack.add(id);
    for (const a of by.get(id)?.after ?? []) {
      const hit = visit(a);
      if (hit) return hit;
    }
    stack.delete(id);
    return null;
  };
  for (const s of scenes) {
    const hit = visit(s.id);
    if (hit) return hit;
  }
  return null;
}

// ───────────── reading the state ─────────────

const str = (v: unknown, max = 4000) => (typeof v === "string" ? v.slice(0, max) : "");
const strs = (v: unknown, max = 40) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string").slice(0, max) : []);

export function normalizeBuilder(v: unknown, base: SceneBuilder = DEFAULT_BUILDER): SceneBuilder {
  const b = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const fps = Number(b.fps);
  return {
    style: (ANIME_STYLE_IDS as readonly string[]).includes(String(b.style)) ? String(b.style) : base.style,
    palette: PALETTES.some((p) => p.id === b.palette) ? String(b.palette) : base.palette,
    genre: GENRES.some((p) => p.id === b.genre) ? String(b.genre) : base.genre,
    pace: PACES.some((p) => p.id === b.pace) ? String(b.pace) : base.pace,
    fps: (FPS_OPTIONS as readonly number[]).includes(fps) ? fps : base.fps,
  };
}

export function normalizeScene(v: unknown, builder: SceneBuilder): AnimeScene | null {
  const s = (v && typeof v === "object" ? v : null) as Record<string, unknown> | null;
  if (!s || typeof s.id !== "string" || !s.id) return null;
  const model = isAnimeModel(s.model) ? s.model : "kling-4.5";
  const modes = modesFor(model);
  const mode = modes.includes(s.mode as SceneMode) ? (s.mode as SceneMode) : modes[0];
  return {
    id: str(s.id, 20),
    episode: str(s.episode, 20) || "EP1",
    title: str(s.title, 200),
    summary: str(s.summary, 3000),
    dialogue: str(s.dialogue, 3000),
    elements: strs(s.elements).filter((k) => ANIME_KEY.test(k)),
    state_in: str(s.state_in, 600),
    state_out: str(s.state_out, 600),
    after: strs(s.after, 20),
    seconds: Math.max(3, Math.min(VIDEO_MODELS[model].maxSeconds, Math.round(Number(s.seconds) || 10))),
    model,
    mode,
    refs: strs(s.refs, MAX_SCENE_REFS).filter((k) => ANIME_KEY.test(k)),
    ...(typeof s.start === "string" && s.start ? { start: s.start.slice(0, 60) } : {}),
    ...(typeof s.end === "string" && s.end ? { end: s.end.slice(0, 60) } : {}),
    builder: normalizeBuilder(s.builder, builder),
    sound: model === "kling-4.5" ? false : s.sound !== false,
    ...(typeof s.prompt === "string" && s.prompt.trim() ? { prompt: s.prompt.slice(0, 60000) } : {}),
    ...(isAnimeModel(s.promptModel) ? { promptModel: s.promptModel } : {}),
    ...(typeof s.promptPlan === "string" && s.promptPlan ? { promptPlan: s.promptPlan.slice(0, 80) } : {}),
    ...(typeof s.promptVoices === "string" && s.promptVoices ? { promptVoices: s.promptVoices.slice(0, 80) } : {}),
    ...(cleanPast(s.pastPrompts).length ? { pastPrompts: cleanPast(s.pastPrompts) } : {}),
    ...(s.voices === false ? { voices: false as const } : {}),
    ...(s.queued === true ? { queued: true, ...(s.again === true ? { again: true as const } : {}), ...(typeof s.agreed === "number" && s.agreed >= 0 ? { agreed: s.agreed } : {}) } : {}),
  };
}

function normalizeElement(v: unknown): AnimeElement | null {
  const e = (v && typeof v === "object" ? v : null) as Record<string, unknown> | null;
  if (!e || typeof e.id !== "string" || !/^(CHR|LOC|PRP)-\d{2}$/.test(e.id)) return null;
  const kind: AnimeElementKind = e.id.startsWith("CHR") ? "character" : e.id.startsWith("LOC") ? "location" : "prop";
  const c = (e.controls && typeof e.controls === "object" ? e.controls : {}) as Record<string, unknown>;
  const versions = (Array.isArray(e.versions) ? e.versions : [])
    .map((x) => (x && typeof x === "object" ? (x as Record<string, unknown>) : null))
    .filter((x): x is Record<string, unknown> => !!x && Number(x.v) >= 1)
    .map((x) => ({ v: Math.round(Number(x.v)), note: str(x.note, 600) }));
  if (!versions.some((x) => x.v === 1)) versions.unshift({ v: 1, note: "" });
  return {
    id: e.id,
    kind,
    name: str(e.name, 80) || e.id,
    look: str(e.look, 3000),
    about: str(e.about, 600),
    ...(kind === "character" ? { controls: { body: str(c.body, 300), face: str(c.face, 300), hair: str(c.hair, 300), outfit: str(c.outfit, 300) } } : {}),
    ...(kind === "character" && e.faceLight === true ? { faceLight: true } : {}),
    ...(kind === "character" && cleanPeople(e.people) ? { people: cleanPeople(e.people) } : {}),
    versions: versions.sort((a, b) => a.v - b.v),
    ...(e.photoLook === "same" ? { photoLook: "same" as const } : {}),
    ...normalizeSources(e),
  };
}

/** What an element was read from (its pictures, a web search), as saved. */
function normalizeSources(e: Record<string, unknown>): Pick<AnimeElement, "seen" | "research"> {
  const seen = (e.seen && typeof e.seen === "object" ? e.seen : null) as Record<string, unknown> | null;
  const res = (e.research && typeof e.research === "object" ? e.research : null) as Record<string, unknown> | null;
  const was = (res?.was && typeof res.was === "object" ? res.was : null) as Record<string, unknown> | null;
  const opt = (k: string, max: number) => (seen && str(seen[k], max) ? { [k]: str(seen[k], max) } : {});
  return {
    ...(seen && str(seen.sig, 80)
      ? { seen: { sig: str(seen.sig, 80), look: str(seen.look, 3000), ...opt("who", 120), ...(GENDERS.includes(seen.gender as ConvertGender) ? { gender: seen.gender as ConvertGender } : {}), ...opt("likeness", 3000), ...opt("outfit", 600), ...opt("lower_body", 600) } }
      : {}),
    ...(res && str(res.topic, 600)
      ? { research: { topic: str(res.topic, 600), facts: str(res.facts, 4000), sources: strs(res.sources, 6).map((u) => u.slice(0, 600)), ...(was ? { was: { look: str(was.look, 3000), ...(typeof was.outfit === "string" ? { outfit: was.outfit.slice(0, 300) } : {}) } } : {}) } }
      : {}),
  };
}
const GENDERS: ConvertGender[] = ["boy", "girl", "man", "woman"];

export function emptyAnimeState(idea = ""): AnimeState {
  return { on: true, v: 2, brief: { idea, genre: "auto", ratio: "16:9", language: "ar" }, script: { text: "" }, extracted: false, episodes: [], scenes: [], elements: [], builder: DEFAULT_BUILDER, deliverables: [] };
}

/** The anime state kept in film_projects.intake.anime (null when the project is not on Higgsfield's path). */
function normalizeEpisode(e: AnimeEpisode): AnimeEpisode {
  const groups = (Array.isArray(e.groups) ? e.groups : []).flatMap((g) =>
    g && typeof g === "object" && typeof g.id === "string" && GROUP_KEY.test(g.id) && Array.isArray(g.scenes) && isAnimeModel(g.model)
      ? [{ id: g.id, scenes: g.scenes.filter((x): x is string => typeof x === "string").slice(0, 60), model: g.model, ...(typeof g.prompt === "string" && g.prompt ? { prompt: g.prompt.slice(0, 60000) } : {}), ...(typeof g.sig === "string" ? { sig: g.sig.slice(0, 80) } : {}), ...(typeof g.plan === "string" && g.plan ? { plan: g.plan.slice(0, 80) } : {}), ...(typeof g.voiced === "string" && g.voiced ? { voiced: g.voiced.slice(0, 80) } : {}), ...(g.voices === false ? { voices: false as const } : {}) }]
      : [],
  );
  return { id: str(e.id, 20), title: str(e.title, 200), ...(e.by === "scenes" ? { by: "scenes" as const } : {}), ...(isAnimeModel(e.model) ? { model: e.model } : {}), ...(groups.length ? { groups } : {}) };
}

export function readAnimeState(intake: unknown): AnimeState | null {
  const a = intake && typeof intake === "object" ? (intake as { anime?: unknown }).anime : null;
  if (!a || typeof a !== "object" || (a as { v?: unknown }).v !== 2) return null;
  const r = a as Record<string, unknown>;
  const brief = (r.brief && typeof r.brief === "object" ? r.brief : {}) as Record<string, unknown>;
  const script = (r.script && typeof r.script === "object" ? r.script : {}) as Record<string, unknown>;
  const pdf = script.pdf && typeof script.pdf === "object" ? (script.pdf as Record<string, unknown>) : null;
  const builder = normalizeBuilder(r.builder);
  const ready = (r.ready && typeof r.ready === "object" ? r.ready : null) as Record<string, unknown> | null;
  return {
    on: true,
    v: 2,
    brief: { idea: str(brief.idea, 6000), genre: GENRES.some((g) => g.id === brief.genre) ? String(brief.genre) : "auto", ratio: ["16:9", "9:16", "1:1"].includes(String(brief.ratio)) ? String(brief.ratio) : "16:9", language: "ar", ...(Number(brief.seconds) > 0 ? { seconds: Math.min(45, Math.round(Number(brief.seconds))) } : {}) },
    script: { text: str(script.text, 60000), ...(pdf && typeof pdf.fileId === "string" ? { pdf: { name: str(pdf.name, 200), fileId: pdf.fileId } } : {}) },
    extracted: r.extracted === true,
    episodes: (Array.isArray(r.episodes) ? r.episodes : []).flatMap((e) => (e && typeof e === "object" && typeof (e as AnimeEpisode).id === "string" ? [normalizeEpisode(e as AnimeEpisode)] : [])),
    scenes: (Array.isArray(r.scenes) ? r.scenes : []).map((s) => normalizeScene(s, builder)).filter((s): s is AnimeScene => !!s),
    elements: (Array.isArray(r.elements) ? r.elements : []).map(normalizeElement).filter((e): e is AnimeElement => !!e),
    builder,
    deliverables: (Array.isArray(r.deliverables) ? r.deliverables : []).flatMap((d) => (d && typeof d === "object" && typeof (d as AnimeDeliverable).editorId === "string" ? [{ episode: str((d as AnimeDeliverable).episode, 20), editorId: (d as AnimeDeliverable).editorId, at: str((d as AnimeDeliverable).at, 40) }] : [])),
    ...(ready && typeof ready.id === "string" && /^CHR-\d{2}$/.test(String(ready.hero)) ? { ready: { id: ready.id.slice(0, 40), hero: String(ready.hero) } } : {}),
  };
}

/** The next free id of a kind (CHR-03 …). */
export function nextElementId(elements: AnimeElement[], kind: AnimeElementKind): string {
  const p = ELEMENT_PREFIX[kind];
  const n = Math.max(0, ...elements.filter((e) => e.kind === kind).map((e) => Number(e.id.slice(4)) || 0)) + 1;
  return `${p}-${String(n).padStart(2, "0")}`;
}

/** The @name a scene's prompt calls an element by. */
export const atOf = (e: Pick<AnimeElement, "name">, v = 1) => "@" + e.name.trim().replace(/\s+/g, "_") + (v > 1 ? `_v${v}` : "");

// ───────────── what Claude is told ─────────────

/** «استخرج العناصر»: the script read into episodes, scenes and elements (Arabic for the person, English for the pictures). */
export const ANIME_EXTRACT_RULES = `You are the script breakdown artist of an Arabic anime studio (JAWAD AI «ستوديو الأنمي»). Read the whole script (or the idea when there is no script) and return:
(Holy-figure rule from the owner: every Ma'sum — the Prophet ﷺ, Fatima al-Zahra and the Twelve Imams, peace be upon them — is a face-light character: start the look with "FACE = LIGHT:" and never describe eyes or facial features.)
(Costume rule from the owner: whenever the script or the person says «عباية راس», «عباية زينبية» or just «عباية» for a woman, her look describes it EXACTLY as: ${ZAYNABI_ABAYA_EN}.)
- episodes: in order; ids EP1, EP2…; an Arabic title each. A short work is one episode.
- scenes: every scene in story order; ids like EP1-S1; episode = its episode id; title and summary in Arabic (summary: what happens, beat by beat, 2–6 lines); dialogue: the spoken lines in Modern Standard Arabic (فصحى), one per line as «الاسم: الجملة», or "" when silent — copy the script's lines faithfully, never invent a line the script does not have; elements: the ids of every character, place and prop that appears; state_in / state_out: in Arabic, the visible state at the scene's first and last moment that matters for continuity (wounds, torn or changed clothes, broken or moved props, time of day, weather, who stands where); after: the ids of earlier scenes whose OUTCOME this scene shows (a wound received, a thing broken, a place destroyed, a costume changed) — only real dependencies, never just "the scene before"; independent scenes have []; seconds: the length it needs, 3–45.
- elements: every recurring or important character (kind character), place (location) and key prop (prop) — ids CHR-01…, LOC-01…, PRP-01…; name in Arabic (short, as the script calls it); about: one Arabic line; look: an English visual description for drawing it in the chosen style — a character's age, build, face, eyes (shape, size, colour), hair, outfit and colours, a signature detail (when the script says a character's face is light or shows no features, write instead "FACE = LIGHT: a soft white glow, no features" and no eyes or face details); a place's layout, landmark, light and mood; a prop's shape, material, colour and size. No text or logos in any look.
Keep the script's story exactly; do not add or remove events. Twelve-year-olds and families watch: nothing indecent.`;

/**
 * The smart director writes one scene's video prompt, the way Higgsfield's team writes for Kling 4.5 (ITOKIRI, December
 * 2026): blocks in a fixed order, the eyes locked, one palette, flashes only on hits, absolute shot times, positions and
 * the camera line, production sound only, positive rules at the end. English only — never Chinese.
 */
export const ANIME_PROMPT_RULES = `You are the smart director of an Arabic anime studio. Write ONE video prompt for the scene below, in ENGLISH ONLY (never Chinese, never a second language version), as plain text with block headings in capitals, in this order (leave out a block that does not apply):
(Costume rule from the owner: a woman in «عباية راس» / «عباية زينبية» / an abaya always wears EXACTLY: ${ZAYNABI_ABAYA_EN}.)

1. START FRAME = REFERENCE SHEET — only when the way in is a reference sheet: "The video opens on a still image that is NOT part of the film: a reference sheet of N numbered panels. Hold it completely still for the first 6 frames, a quarter of a second, then HARD CUT straight into the film; the sheet never comes back. The film is full-frame animation: no panels, borders, numbers, collage or split screen. The panels are design reference only — people, places and things look exactly like their panels (faces, hair, clothes, colours, line and drawing style) — but poses, framing and action come only from the text. Nothing morphs out of the sheet: the cut is a cut. All times count from that cut." Then INPUT MAP: "PANEL n = …" for each panel. When a panel shows a place: "take no figure from it".
   With reference pictures instead: name each by its tag exactly as given (<<<image_1>>> …) where the element first appears. With a start (and end) frame: the shot begins exactly on the start picture (and ends exactly on the end picture).
2. FACES — one locked line per character, repeated word for word in every prompt of the work: eye shape, size and colour, nose, mouth, skin, hair — and "never larger, rounder or shinier eyes, never a different or prettier face". A character marked FACE = LIGHT gets instead: "face hidden in a soft white light, no eyes, nose or mouth ever drawn" — and no close-up of its eyes or face. An element marked GROUP OF n is NOT a character: it is n different people from one picture, the extras of the place — no locked line; say who they are together, that each keeps the face and clothes he has in that picture, that no two look alike and nobody appears twice, and where they stand or move in the depth of the frame. Use as many of them as the shot needs, never one face copied over a crowd.
3. SCENE CONTEXT — runtime, genre and tone in one or two lines; what has happened just before (from IT FOLLOWS and STATE IN).
4. LOOK — the chosen style written as drawing technique (line, fills, shading, grain), the drawing rate, smear frames on the fastest moves. "No 3D, no CG shading" for 2D styles; for a 3D style keep its own look with anime motion.
5. PALETTE — lock the colours: name 5–6 colours and the one energy colour. Follow the chosen palette (Auto: choose one that fits the scene).
6. CHARACTERS — each by their @name: look, and BODY IN THIS SCENE (every wound, torn or changed piece of clothing, carried object so far, from STATE IN).
7. LOCATION MAP and POSITIONS — the place's layout and landmark; who is on which side of the frame; CAMERA RULE: the camera never crosses the line between them.
8. FIRST FRAME — the composition at 0.0 s.
9. SHOTS — the timeline with absolute times from 0.0 to the length, one shot per line: "0.0-2.5 | framing, angle, action". The cuts follow the chosen tempo (Auto: choose; ONE continuous shot when the tempo says so). Mark a still shot "HELD." Hold poses, then snap with 2–4 drawings; stillness is a held drawing, never slow motion. Impact frames, speed lines and flash frames ONLY on the exact frame of a hit — never before it, between shots or as a transition. End on STATE OUT exactly.
   When a CAMERA AND BLOCKING PLAN is given, its shots ARE this timeline: the same number, the same order and the same seconds (to the hundredth), its framing, camera move and who is in frame from left to right. The plan is a 3D motion plan with jointed figures: keep its camera, cuts, paths, each action at its second, and each one's REAL SPEED (say it: "sprints flat out at 8 m/s", "walks"; nobody strolls, stands or slides where the plan runs), and write every movement as full drawn acting — anticipation, bent knees, a twisting torso, weight, a smear on the fastest drawing, follow-through of cloth and hair — never "as in the plan", never its look.
   FAST CUTTING (tempo ANIME OPENING, or a plan of short shots): one short line per shot, no shot merged with the next; vary the size, height and side every cut; keep the held silent beat right before the biggest hit, and give that hit its impact frame.
9a. POWERS — when a body changes (stretches, grows, coils, burns), say exactly what it becomes and keep real anatomy: a stretching arm stays a ROUND arm with its sleeve, elbow, wrist and five fingers, never a flat strip, ribbon or rope; the rest of the body keeps its size. When a shouted line switches a power on: a close-up of the face for about 2 seconds while the whole line is shouted, then the power starts on the cut after its last word.
9b. SEVERAL SCENES IN ONE GENERATION — when the brief gives SCENES IN THIS ONE GENERATION, it is still ONE prompt: one FIRST FRAME, then one SHOTS timeline running through the scenes in order with the absolute times given for each; a HARD CUT where one scene ends and the next begins; each scene reaches its own STATE OUT before the cut and the next starts from it; the same faces, clothes and palette all through.
10. DIALOGUE — the given Arabic lines word for word inside «» on the shot where they are said, with who says them, on or off screen: "speaks in Modern Standard Arabic, exactly the words between « », a natural native performance". No English, no narrator. When the generator makes no sound: the line is mouthed only (lips move in sync), the voice is added in the edit. No dialogue given: "DIALOGUE: none; cries and breaths are wordless".
11. AUDIO — when the generator makes sound: production sound only, timed to the picture (footsteps, cloth, wind, impacts); NO music, no score, no drums (music is added in the edit). No sound: "AUDIO: none".
12. POSITIVE CONSTRAINTS — every shot one full-frame picture (never a split screen, panels or a collage), asymmetric frames, no main subject dead centre, the camera at least 30 degrees off the line, hard cuts only, normal speed, no text, letters, numbers or subtitles anywhere, five-fingered hands, each character once per shot, exactly the props named.

Length: write what the shot needs — about the TARGET length given, NEVER over the generator's LIMIT (count characters). Everything visible, concrete and physical; no camera brand names, no "masterpiece/8k" filler. Families and twelve-year-olds watch: nothing indecent, no gore. Return JSON {"prompt": "..."}.`;

/** The assembled episode's title: the project's title, then the episode's name only when the title does not already hold it. */
export function episodeTitle(project: string, episode: string): string {
  const p = project.trim(), e = episode.trim();
  if (!e) return p;
  if (!p) return e;
  return p.includes(e) || e.includes(p) ? (p.length >= e.length ? p : e) : `${p} · ${e}`;
}

// ───────────── one generation for the episode ─────────────

/** A group's id: the episode, then G and its number (EP1-G1). */
export const groupKey = (episode: string, n: number) => `${episode}-G${n}`;
export const GROUP_KEY = /^EP\d+-G\d+$/;

/**
 * The episode's scenes in as few generations as the generator allows (the owner, 20 December 2026: «الاولوية للتوليد
 * الواحد … الا اذا الشخص يبي توليدات مقطعة»): consecutive scenes go together while they share a generator, their length
 * (with the reference sheet's second on Kling 4.5) fits its longest take and their elements fit its references. A scene
 * with a start/end frame is made alone (its frames are its own).
 */
export function episodeGroups(scenes: AnimeScene[]): AnimeScene[][] {
  const out: AnimeScene[][] = [];
  let cur: AnimeScene[] = [];
  const fits = (run: AnimeScene[]) => {
    const m = run[0].model;
    const secs = run.reduce((n, s) => n + s.seconds, 0) + (m === "kling-4.5" ? 1 : 0);
    const refs = new Set(run.flatMap((s) => (s.mode === "text" ? [] : s.refs.length ? s.refs : s.elements)));
    return run.every((s) => s.model === m && s.mode !== "frames") && secs <= VIDEO_MODELS[m].maxSeconds && refs.size <= refsFor(m);
  };
  for (const s of scenes) {
    if (s.mode === "frames") {
      if (cur.length) out.push(cur);
      out.push([s]);
      cur = [];
      continue;
    }
    if (cur.length && fits([...cur, s])) cur.push(s);
    else {
      if (cur.length) out.push(cur);
      cur = [s];
    }
  }
  if (cur.length) out.push(cur);
  return out;
}

/** A video of the work as the episode's cut reads it (its film_assets row). */
export interface SceneTake {
  id: string;
  ref_key: string;
  status: string;
  storage_path: string | null;
  created_at: string;
  meta: Record<string, unknown> | null;
}
/** A stretch of the episode that plays from one take: a scene's own, or scenes that follow each other in a generation of several. */
export interface EpisodePiece<T extends SceneTake> {
  take: T;
  scenes: AnimeScene[];
  /** seconds into the take's film where it begins */
  from: number;
  /** each of its scenes' length (in a generation of several: as it was made, whatever the scene says since) */
  secs: number[];
}
/**
 * «🎞️ ركّب الحلقة»: what the episode plays, scene by scene in its order. A scene of a one-generation take plays its own part
 * of it, unless it was made again on its own since: then the new take has its place and the rest of the old one stays
 * around it.
 */
export function episodeCut<T extends SceneTake>(scenes: AnimeScene[], takes: T[]): EpisodePiece<T>[] {
  const made = takes.filter((t) => ["generated", "approved"].includes(t.status) && t.storage_path);
  const held = (t: T) => (GROUP_KEY.test(t.ref_key) && Array.isArray(t.meta?.scenes) ? (t.meta.scenes as string[]) : []);
  // the chosen one, else the newest
  const best = (list: T[]) => [...list].sort((a, b) => Number(b.status === "approved") - Number(a.status === "approved") || b.created_at.localeCompare(a.created_at)).at(0);
  // «اعتمد بـ1080p» finishes the same take later: it is as old as its draft
  const born = (t: T) => takes.find((x) => x.id === t.meta?.finalOf)?.created_at ?? t.created_at;
  const out: (EpisodePiece<T> & { next: number })[] = [];
  for (const s of scenes) {
    const own = best(made.filter((t) => t.ref_key === s.id));
    const whole = best(made.filter((t) => held(t).includes(s.id)));
    if (own && (!whole || own.status === "approved" || born(own) > born(whole))) out.push({ take: own, scenes: [s], from: 0, secs: [s.seconds], next: -1 });
    else if (whole) {
      const ids = held(whole);
      const asMade = Array.isArray(whole.meta?.sceneSec) ? (whole.meta.sceneSec as unknown[]).map(Number) : [];
      const secs = ids.map((id, i) => asMade[i] || (scenes.find((x) => x.id === id)?.seconds ?? 0));
      const at = ids.indexOf(s.id);
      const last = out.at(-1);
      if (last?.take === whole && last.next === at) {
        last.scenes.push(s);
        last.secs.push(secs[at]);
        last.next++;
      } else out.push({ take: whole, scenes: [s], from: secs.slice(0, at).reduce((n, x) => n + x, 0), secs: [secs[at]], next: at + 1 });
    }
  }
  return out.map(({ take, scenes: its, from, secs }) => ({ take, scenes: its, from, secs }));
}

/** The scene a group is made as: its scenes' lengths, elements and references together, the first scene's look and way in. */
export function groupScene(id: string, run: AnimeScene[]): AnimeScene {
  const first = run[0];
  const uniq = (xs: string[]) => [...new Set(xs)];
  const anyPics = run.some((s) => s.mode !== "text");
  return {
    ...first,
    id,
    title: run.map((s) => s.title).join(" · "),
    summary: "",
    dialogue: "",
    elements: uniq(run.flatMap((s) => s.elements)),
    refs: anyPics ? uniq(run.flatMap((s) => (s.mode === "text" ? [] : s.refs.length ? s.refs : s.elements))).slice(0, refsFor(first.model)) : [],
    mode: anyPics ? "refs" : "text",
    state_in: first.state_in,
    state_out: run[run.length - 1].state_out,
    after: first.after,
    seconds: run.reduce((n, s) => n + s.seconds, 0),
    sound: run.some((s) => s.sound),
    prompt: undefined,
    promptModel: undefined,
    promptVoices: undefined,
    pastPrompts: undefined,
    // (a scene alone in its generation keeps its own switch; a group of several has one of its own)
    ...(run.length > 1 ? { voices: undefined } : {}),
    queued: undefined,
    again: undefined,
    agreed: undefined,
  };
}
