// «افتح المشروع جاهز» (the owner, 2 January 2027: «البروجكت حقنا كامل نازل الشخص بحيث يقدر بس ينسخ البرومت او بس يضيف
// صورته ويسوي»): the shots of «ملف التعليم» (/jawad-ai/creative/anime-top5) as whole projects of «ستوديو الأنمي» — the
// pictures, the settings and the exact prompt each was made with. Generated as they are, or with the person's own picture
// in the hero's place. Pure: src/lib/film/anime-ready.ts opens them.
import shots from "./film-anime-ready.json";
import { emptyAnimeState, normalizeBuilder, type AnimeElement, type AnimeState } from "./film-anime-studio";

export type ReadyId = keyof typeof shots;
export const READY_IDS = Object.keys(shots) as ReadyId[];
export const isReadyId = (v: unknown): v is ReadyId => typeof v === "string" && Object.hasOwn(shots, v);
export const readyPath = (id: ReadyId) => `/jawad-ai/anime/ready/${id}`;
/** The shot's own poster on the teaching page. */
export const readyPoster = (id: ReadyId) => `/jawad-ai/creative/anime-top5/${id}-poster.webp`;
export const readyShot = (id: ReadyId) => shots[id];

/** Every shot is led by its first character, in the sheet's first panel. */
const HERO = "CHR-01";

/** The hero's own clothes: whoever takes his place is drawn in them, not in the clothes of his photo. */
const COSTUME: Record<ReadyId, string> = {
  look: "long tattered deep-blue scarf, fitted dark charcoal jacket with a high collar, dark trousers and boots, the right arm wrapped from hand to shoulder in worn off-white bandages with crackling blue lightning between the wraps",
  basket: "loose faded grey sleeveless basketball jersey over a black compression tee, dark navy knee-length shorts, worn white high-top sneakers, plain black wristband on the right wrist",
  box: "faded dark-red sleeveless boxing tank top, dark-red trunks with worn white trim, cracked dark-red boxing gloves, taped wrists, boxing boots",
  cut: "long patched travel coat in faded ash grey with darker mismatched square patches and a frayed hem, muted charcoal sash, worn dark trousers, straw sandals, a plain sheathed sword at the hip",
  hand: "white handball jersey with bold red side stripes, red shorts, white knee-high socks, red-and-white indoor court shoes, red wristband on the throwing right hand",
  giant: "faded rust-brown sleeveless tunic with burn holes, charcoal work trousers rolled at the shins, worn leather apron scrap at the waist, cloth bands on the forearms, leather sandals, one oversized heavy handmade iron gauntlet on the right hand up to the elbow",
  fight: "deep-indigo samurai robe, right sleeve torn off, right arm wound in white cloth bands, blue-black lacquered plate on the left shoulder, light chest guard, grey-white waist sash with torn ends, slate-blue hakama, dark split-toe boots, one katana sheathed in a black scabbard at the left hip",
};

/** A shot as a new project of the studio: one episode, one scene with its prompt, its elements in the sheet's order. */
export function readyState(id: ReadyId): AnimeState {
  const shot = shots[id];
  const base = emptyAnimeState(shot.scene.summary);
  const builder = normalizeBuilder(shot.builder, base.builder);
  const keys = shot.elements.map((e) => e.id);
  const elements = shot.elements.map((e): AnimeElement => {
    const kind = e.kind as AnimeElement["kind"];
    return {
      id: e.id,
      kind,
      name: e.name,
      look: e.look,
      about: e.about,
      ...(kind === "character" ? { controls: { body: "", face: "", hair: "", outfit: e.id === HERO ? COSTUME[id] : "" } } : {}),
      versions: [{ v: 1, note: "" }],
    };
  });
  return {
    ...base,
    brief: { ...base.brief, ratio: "16:9", seconds: shot.seconds },
    extracted: true,
    // (one scene at a time: the one generation of a whole episode has a prompt of its own)
    episodes: [{ id: "EP1", title: shot.title, by: "scenes" }],
    scenes: [
      {
        id: "EP1-S1",
        episode: "EP1",
        title: shot.scene.title,
        summary: shot.scene.summary,
        dialogue: "",
        elements: keys,
        state_in: shot.scene.state_in,
        state_out: shot.scene.state_out,
        after: [],
        seconds: shot.seconds,
        model: "kling-4.5",
        mode: "refs",
        refs: keys,
        builder,
        sound: false,
        prompt: shot.prompt,
        promptModel: "kling-4.5",
        // the freeze shot's other version, kept beside the box: MAGI-2.5 takes the same pictures with its own words
        ...("magi" in shot ? { pastPrompts: [{ text: shot.magi, model: "magi-2.5" as const }] } : {}),
      },
    ],
    elements,
    builder,
    ready: { id, hero: HERO },
  };
}

// ───────────── «حط صورتك مكان البطل» ─────────────

type Swap = [from: string | RegExp, to: string];
const BY_PANEL = "face, hair, age and build exactly as in panel 1, ";
/** Where a shot's prompt tells the hero's own face, hair or age: another one in his place is told by his picture. */
const OWN_HERO: Partial<Record<ReadyId, Swap[]>> = {
  look: [
    ["about 17, wild white hair, ", BY_PANEL],
    ["white hair whipping across it", "his hair whipping across it"],
    [/\bBOY\b/g, "HERO"],
    [/\bboy\b/g, "hero"],
  ],
  basket: [
    ["narrow half-lidded dark brown eyes exactly as in the PANEL 1 eye strip, straight plain nose, thin closed mouth, strong jaw, skin tone exactly as PANEL 1, short messy black hair.", "eyes, nose, mouth, jaw, skin and hair exactly as in PANEL 1 and its eye strip."],
    ["tall, about 18, with a broad heavy build, long limbs and solid shoulders.", "face, hair, age and build exactly as in PANEL 1."],
    [/\byouth\b/g, "player"],
  ],
  box: [
    ["deep-set narrow dark-brown eyes with heavy tired lids exactly as in his eye strip, swollen bruised left brow, old scar across the nose bridge, broad flat nose, thin firm mouth, square jaw with grey stubble, weathered tanned skin, short cropped grey hair receding at the temples.", "eyes, nose, mouth, jaw, skin and hair exactly as in PANEL 1 and its eye strip, with a swollen bruised left brow."],
    ["late 50s, broad heavy build, thick weathered shoulders, slight belly.", "face, hair, age and build exactly as in PANEL 1."],
    // (the words of its MAGI-2.5 version)
    ["a tired old champion", "a tired champion"],
    ["late 50s, big and heavy, short grey hair, bruised left brow, ", "face, hair, age and build exactly as in his picture, bruised left brow, "],
  ],
  cut: [
    ["lean, grey hair tied low, ", BY_PANEL],
    ["grey strands across them: they open, pale steel, and", "his hair across them: they open, and"],
    [/\bOLD SWORDSMAN\b/g, "SWORDSMAN"],
    [/\bold swordsman\b/g, "swordsman"],
    [/\bold man\b/g, "swordsman"],
  ],
  giant: [
    ["a small blacksmith boy", "a lone blacksmith"],
    ["thin, wild brown hair tied back, ", BY_PANEL],
    [/\bBOY\b/g, "HERO"],
    [/\bboy\b/g, "hero"],
  ],
};

/** The shot's prompt for another hero, or null when there is nothing to change or the person wrote his own. */
export function ownHeroPrompt(id: ReadyId, prompt: string | undefined): string | null {
  const shot = shots[id];
  if (!prompt || (prompt !== shot.prompt && !("magi" in shot && prompt === shot.magi))) return null;
  const own = (OWN_HERO[id] ?? []).reduce((t, [from, to]) => t.replaceAll(from, to), prompt);
  return own === prompt ? null : own;
}
