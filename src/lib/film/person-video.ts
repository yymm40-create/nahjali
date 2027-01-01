// «🎥 فيديو الشخص» in «ستوديو الأنمي» (the owner, 31 December 2026: «هذا الفيديو يناخذ كمرجع، تستوي منه صورة، لكن حتى
// الفيديو ينضاف مرجع»): a character made from a short video of a real person. Its good still frames become his pictures
// («صوره، نفس ملامحه»), and the video itself, a few seconds long, goes with his scenes as a reference video for WHO he is
// and nothing else. Pure: which videos go with a generation and why one does not, what they add to the price, and what
// the prompt says of them. The page says it before the person presses «ولّد», and the server does the same.

import { VIDEO_FILES, VIDEO_MODELS, videoCostUsd, type VideoModel, type VideoResolution } from "@config/film";
import { atOf, parseKey, peopleOf, PLAN_MAX_SECONDS, refsFor, type AnimeElement, type AnimeScene, type AnimeState } from "@config/film-anime-studio";

/**
 * The piece that is kept: from 3 seconds (PixVerse V7 takes none shorter) to 10, and 4 unless the person changes it — its
 * seconds are billed like the output's. 720 on the short side at 30 frames a second is inside every generator's limits.
 */
export const PERSON_VIDEO = { minSec: 3, maxSec: 10, defaultSec: 4, side: 720, fps: 30 } as const;
/** The longest video a piece is taken from (seconds): a phone clip, not a film. */
export const PERSON_SOURCE_MAX_SEC = 180;

/** A character's video as the page and the server know it. */
export interface PersonClip {
  id: string;
  seconds: number;
  /** «ينرسل مع التوليد» (missing: it goes) */
  off?: boolean;
  /** «خذ لبسه بعد»: his clothes are taken from it too */
  clothes?: boolean;
  /** the file has his voice, because he chose it */
  sound?: boolean;
}

/** One person, not a group of people, and never a face-light character. */
export const takesPersonVideo = (e: Pick<AnimeElement, "kind" | "people" | "faceLight">) => e.kind === "character" && !peopleOf(e) && !e.faceLight;

/**
 * Whether a generator takes it (null: it does). Seedance would take several videos, but its service refuses footage of a
 * real person (it did with real pictures: src/lib/jawad/server/jobs.ts), and a refused generation helps nobody.
 */
const OTHERS = "HappyWan أو Wan 3.0 أو PixVerse V7 أو MAGI-2.5";
export function personVideoBlock(model: VideoModel): string | null {
  const label = VIDEO_MODELS[model].label;
  if (!VIDEO_FILES[model]) return `${label} ما ياخذ فيديو مرجعي`;
  if (model.startsWith("seedance")) return `${label} ما يقبل فيديو شخص حقيقي`;
  return null;
}

/** A character whose video goes with a generation. */
export interface PersonGo extends PersonClip {
  /** the element, and its key as the scene calls it */
  e: AnimeElement;
  key: string;
}
export interface PersonVideos {
  go: PersonGo[];
  /** the seconds they add */
  seconds: number;
  /** the ones that stay home, each with why, in one plain line */
  stay: { name: string; why: "model" | "mode" | "free" | "picture" | "undrawn" | "room"; text: string }[];
}

/**
 * The people's videos of a generation (`s`: a scene, or a one-generation group of scenes) as it stands. `plan`: the seconds
 * of the plan video that goes before them (0: none). `drawn`: whether a key has its picture. `free`: the free film.
 */
export function personVideosFor(state: Pick<AnimeState, "elements">, s: Pick<AnimeScene, "model" | "mode" | "refs" | "elements">, clips: Record<string, PersonClip | undefined>, o: { plan: number; drawn: (key: string) => boolean; free?: boolean }): PersonVideos {
  const out: PersonVideos = { go: [], seconds: 0, stay: [] };
  const label = VIDEO_MODELS[s.model].label;
  const max = PLAN_MAX_SECONDS[s.model] ?? 0;
  // the pictures that go, in their order: his video goes beside his own picture, never without it
  const sent = (s.refs.length ? s.refs : s.elements).slice(0, refsFor(s.model));
  const seen = new Set<string>();
  for (const key of s.mode === "refs" ? [...sent, ...s.elements] : s.elements) {
    const id = parseKey(key)?.id;
    const e = state.elements.find((x) => x.id === id);
    const clip = id ? clips[id] : undefined;
    if (!e || !clip || clip.off || !takesPersonVideo(e) || seen.has(e.id)) continue;
    seen.add(e.id);
    const no = (why: PersonVideos["stay"][number]["why"], text: string) => out.stay.push({ name: e.name, why, text: `فيديو ${e.name} ما ينرسل هنا: ${text}` });
    const blocked = personVideoBlock(s.model);
    if (blocked) no("model", `${blocked}، فيتولد من شيته. تبيه ينرسل؟ اختر ${OTHERS}.`);
    else if (o.free) no("free", "مب من ضمن الفيلم المجاني، فيتولد من شيته.");
    else if (s.mode !== "refs") no("mode", "اختر «صور مرجعية» عشان ينرسل.");
    else if (!sent.includes(key)) no("picture", "حط صورته مع «الصور المرجعية» عشان ينرسل.");
    else if (!o.drawn(key)) no("undrawn", "ارسم شيته أول.");
    else if (out.go.length + (o.plan > 0 ? 1 : 0) >= VIDEO_FILES[s.model] || o.plan + out.seconds + clip.seconds > max + 0.05)
      no("room", `${label} ياخذ ${max} ث من الفيديوهات المرجعية${o.plan > 0 ? `، والتخطيط ماخذ ${Math.ceil(o.plan)} ث` : ""}. ${s.model === "happy-wan" ? "قصّر الفيديو أو المشهد." : `قصّر المشهد أو اختر HappyWan (لين ${PLAN_MAX_SECONDS["happy-wan"]} ث).`}`);
    else {
      out.go.push({ ...clip, e, key });
      out.seconds = Math.round((out.seconds + clip.seconds) * 10) / 10;
    }
  }
  return out;
}

/** What they add to the generation, in dollars (a reference video's seconds cost what the output's do). */
export const personVideosUsd = (model: VideoModel, resolution: VideoResolution, seconds: number) => videoCostUsd(model, resolution, 0, seconds);

// ───────────── the prompt ─────────────

const nameIn = (e: AnimeElement, key: string) => atOf(e, parseKey(key)?.v ?? 1);

export interface PersonNote {
  /** what goes, in the order of the request's videos */
  go: Pick<PersonGo, "e" | "key" | "clothes" | "sound">[];
  /** the first one's number among the reference videos (2 beside a plan) */
  from: number;
  /** his picture's number in the request (0: not found) */
  picture: (key: string) => number;
  /** his voice is used: the generation makes sound, and no recorded voice goes with it */
  voice: boolean;
  /** the work's style is a real one («البلوكبستر»): he is filmed, not drawn */
  real?: boolean;
}

const list = (parts: string[]) => parts.filter(Boolean).join(", ");

/** What each video is for: this person's identity, and nothing else of it. */
export function personNote({ go, from, picture, voice, real }: PersonNote): string {
  if (!go.length) return "";
  return go
    .map(({ e, key, clothes, sound }, i) => {
      const n = picture(key);
      const speaks = voice && sound;
      return [
        `\n\nREAL PERSON: <<<video_${from + i}>>> is a phone video of the real person ${real ? `who is ${nameIn(e, key)}` : `${nameIn(e, key)} is drawn from`}${n ? ` (the ${real ? "" : "drawn "}sheet: <<<image_${n}>>>)` : ""}.`,
        `Take ONLY who they are: the face from every side, the head and hair, the build and height, how they move, stand, turn and smile${clothes ? ", and what they wear" : ""}${speaks ? `, and their voice: ${nameIn(e, key)} speaks with it, saying only this text's lines` : ""}.`,
        `Take NOTHING else of it: ${list(["not its place or background", "light or colours", "camera, framing or cuts", "what happens in it", clothes ? "" : "their clothes", speaks ? "words said in it" : "its sound"]).replace(/, ([^,]*)$/, " or $1")}.`,
        `It is not a plan of any shot. ${nameIn(e, key)} is ${real ? "filmed in this film's own look, with the clothes and the light of its scenes, as on the sheet" : "drawn in this film's own style, as on the sheet: never photographic"}.`,
      ].join(" ");
    })
    .join("");
}

/** The same for a prompt with little room (PixVerse V7 holds the whole prompt to 2,048 bytes). */
export const personNoteShort = ({ go, from, picture, voice, real }: PersonNote) =>
  go.map(({ e, key, clothes, sound }, i) => {
    const n = picture(key);
    const speaks = voice && sound;
    return `\n\n<<<video_${from + i}>>> = the REAL PERSON of ${n ? `<<<image_${n}>>>` : nameIn(e, key)}: take ONLY face, build, way of moving${clothes ? ", clothes" : ""}${speaks ? ", voice" : ""}, ${real ? "filmed" : "drawn"} in this style. Nothing of its place, light, camera${clothes ? "" : ", clothes"} or action; not a shot plan.`;
  }).join("");

/** A prompt with the people's videos named after it (`over`: how much too long it is even with the shortest note). */
export function withPersonNote(prompt: string, note: PersonNote, o: { room: number; size: (t: string) => number }): { prompt: string; over: number } {
  if (!note.go.length) return { prompt, over: 0 };
  const full = prompt + personNote(note);
  if (o.size(full) <= o.room) return { prompt: full, over: 0 };
  const short = prompt + personNoteShort(note);
  return { prompt: short, over: Math.max(0, o.size(short) - o.room) };
}

/** What the director is told when they go: the site names them itself, and the prompt leaves them their room. */
export const personBrief = (go: PersonGo[]) =>
  go.length
    ? `REAL PEOPLE'S VIDEOS: a short video of the real person behind ${go.map((g) => nameIn(g.e, g.key)).join(", ")} goes with this prompt for who they are, and the site names and explains it itself. Never number, name or describe it.`
    : "";
