// «الأصوات قبل التوليد» in «ستوديو الأنمي» (the owner, 29 December 2026: «الأفضل تنصنع الأصوات قبل وتنحط مع التوليد، لكن مب
// إجباري»): the scene's finished voices go with its video as reference sounds, so the characters speak with them and their
// lips follow. Never a gate: with no voices the generator speaks by itself, and they are laid on the video later. Pure:
// which lines go, in which files, and what the prompt says of them. The server makes the files (voice-track.ts), and the
// page says the same things before the person presses «ولّد».

import { VIDEO_MODELS, VOICE_FILES, VOICE_TRACK_LIMIT, type VideoModel } from "@config/film";
import type { AnimeScene, AnimeState } from "@config/film-anime-studio";
import { animeLines } from "./anime-lines";
import { quotesOf, shotsSaying } from "./sound-takes";

/** Silence goes a little over a generator's shortest sound (its own count may round down). */
export const PAD_OVER = 0.15;
/** How much longer than its shot a voice may be (its file begins and ends with a little silence, and a line may end over the cut). */
const OVERRUN_MS = 400;

/** A spoken line of a generation, with the length of its finished voice (ms) when it has one. */
export interface VoicedLine {
  key: string;
  speaker: string;
  line: string;
  ms?: number;
  /** in a generation of several scenes: its own scene's voices are turned off */
  off?: true;
}
const lengthOf = (lines: VoicedLine[]) => lines.reduce((n, l) => n + (l.ms ?? 0), 0);

/** The lines a generation says, its scenes' in order. A voice made before its words changed is not theirs any more. */
export function linesOf(elements: AnimeState["elements"], scenes: AnimeScene[], voices: Record<string, { ms: number; changed: boolean }>): VoicedLine[] {
  return animeLines({ elements, scenes }).map((l) => {
    const v = voices[l.key];
    const off = scenes.length > 1 && scenes.some((s) => s.id === l.genId && s.voices === false);
    return { key: l.key, speaker: l.speaker, line: l.line, ...(off ? { off: true as const } : v && !v.changed ? { ms: v.ms } : {}) };
  });
}

export interface VoicePack {
  /** a file for each line · one for each character, its lines in order · one for the whole dialogue */
  way: "each" | "speaker" | "all";
  files: VoicedLine[][];
}

/**
 * How finished voices go to a generator; null: it cannot take them. HappyWan gets a file for each line and says it on the
 * shot that names it (measured on a real 30-second clip, 29 December 2026: two shouts, each in its own voice at its own
 * time, the lips closing on every م and ب); the others get the dialogue as one sound, the way the film maker sends it.
 * `joins`: whether these voices can be one file (files of different kinds cannot).
 */
export function packVoices(model: VideoModel, lines: VoicedLine[], joins: (part: VoicedLine[]) => boolean = () => true): VoicePack | null {
  const { minSec, maxSec } = VOICE_TRACK_LIMIT[model];
  const each: VoicePack = { way: "each", files: lines.map((l) => [l]) };
  const speaker: VoicePack = { way: "speaker", files: [...new Set(lines.map((l) => l.speaker))].map((name) => lines.filter((l) => l.speaker === name)) };
  const all: VoicePack = { way: "all", files: [lines] };
  const seconds = (files: VoicedLine[][]) => files.reduce((n, f) => n + Math.max(lengthOf(f) / 1000, minSec + PAD_OVER), 0);
  return (model === "happy-wan" ? [each, speaker, all] : [all, each, speaker]).find(({ files }) => lines.length > 0 && files.length <= VOICE_FILES[model] && seconds(files) <= maxSec && files.every((f) => f.length < 2 || joins(f))) ?? null;
}

/** Why a generation takes no finished voices (null: it takes them). */
export function voiceBlock(s: Pick<AnimeScene, "model" | "mode" | "sound">): string | null {
  if (!VOICE_FILES[s.model]) return `${VIDEO_MODELS[s.model].label} ما ياخذ أصوات جاهزة: ركّبها على الفيديو بعد التوليد من «🎚️ مونتاج الصوت».`;
  if (s.mode === "frames") return "مع «صورة بداية ونهاية» ما تنرسل أصوات: ركّبها بعد التوليد من «🎚️ مونتاج الصوت»، أو اختر «صور مرجعية».";
  if (!s.sound) return "شغّل «صوت مدمج» في المشهد عشان تنرسل الأصوات معه.";
  return null;
}

export interface GenVoices {
  /** what goes with the generation (null: nothing, and the generator speaks by itself) */
  pack: VoicePack | null;
  /** the lines with no finished voice */
  missing: VoicedLine[];
  /** why nothing goes; `long`: the person has voices for it and they do not fit, so it stops before anything is paid */
  why?: "blocked" | "none" | "off" | "some" | "long";
  text?: string;
  /** the scene that is too short for what is said in it, and the length that holds it */
  longer?: { scene: string; seconds: number };
}

const short = (scene: string) => scene.split("-").pop()!;
const secs = (ms: number) => (Math.round(ms / 100) / 10).toFixed(1).replace(/\.0$/, "");
const jumal = (n: number) => (n === 1 ? "جملة" : n === 2 ? "جملتين" : `${n} ${n < 11 ? "جمل" : "جملة"}`);

/**
 * What goes with a generation as it stands (`s`: a scene, or a one-generation group of `scenes`): the page says it, and the
 * server does it.
 */
export function voicesFor(s: Pick<AnimeScene, "model" | "mode" | "sound" | "voices">, scenes: Pick<AnimeScene, "id" | "seconds">[], lines: VoicedLine[]): GenVoices {
  const ready = lines.filter((l) => l.ms);
  const missing = lines.filter((l) => !l.ms);
  const no = (why: GenVoices["why"], more: Pick<GenVoices, "text" | "longer"> = {}): GenVoices => ({ pack: null, missing, why, ...more });
  const label = VIDEO_MODELS[s.model].label;
  const blocked = voiceBlock(s);
  if (blocked && lines.length) return no("blocked", { text: blocked });
  if (!ready.length) return no("none");
  if (s.voices === false) return no("off");
  // (one sound for the whole dialogue holds the whole of it; HappyWan says a line with no file by itself)
  if (missing.length && s.model !== "happy-wan") {
    const off = [...new Set(missing.filter((l) => l.off).map((l) => short(l.key.split(":")[0])))];
    return no("some", { text: `${label} ياخذ الحوار كله مع بعض: ${off.length ? `أصوات ${off.join("، ")} مطفية من مشهدها` : `باقي ${jumal(missing.length)} بدون صوت`}، فما ينرسل شي.` });
  }
  const or = "أو شيل علامة «أرسلها مع التوليد»";
  for (const x of scenes) {
    const ms = lengthOf(ready.filter((l) => l.key.startsWith(`${x.id}:`)));
    if (ms <= x.seconds * 1000) continue;
    const seconds = Math.ceil(ms / 1000 + 0.5);
    const fits = seconds <= VIDEO_MODELS[s.model].maxSeconds;
    return no("long", { text: `كلام ${short(x.id)} طوله ${secs(ms)} ث والمشهد ${x.seconds} ث: ${fits ? `خله ${seconds} ث` : "قسّم حواره على مشهدين"}، ${or}.`, ...(fits ? { longer: { scene: x.id, seconds } } : {}) });
  }
  const pack = packVoices(s.model, ready);
  return pack ? { pack, missing } : no("long", { text: `${label} ياخذ ${VOICE_TRACK_LIMIT[s.model].maxSec} ث من الأصوات الجاهزة، وأصوات الحوار هنا ${secs(lengthOf(ready))} ث: قسّم الحوار على مشهدين${s.model === "happy-wan" ? "" : ` أو اختر HappyWan (لين ${VOICE_TRACK_LIMIT["happy-wan"].maxSec} ث)`}، ${or}.` });
}

// ───────────── the prompt ─────────────

const tag = (n: number) => `<<<audio_${n + 1}>>>`;
const sec = (ms: number) => `${(Math.round(ms / 100) / 10).toFixed(1)} s`;
const quoted = (lines: VoicedLine[]) => lines.map((l) => ({ key: l.key, text: l.line }));

/**
 * The prompt with the voices named in it: right before each quoted line the sound that says it (HappyWan's own way, and
 * the one measured), and one block that says what they are. The words are never quoted a second time: a line written twice
 * may be said twice. In a tight `room` (PixVerse V7) the block alone, in short. `lines`: all the generation's lines.
 */
export function withVoices(prompt: string, lines: VoicedLine[], pack: VoicePack, o: { room: number; size: (t: string) => number }): string {
  const fileOf = (key: string) => pack.files.findIndex((f) => f.some((l) => l.key === key));
  const who = (l: VoicedLine) => {
    const name = `@${l.speaker.trim().replace(/\s+/g, "_")}`;
    return prompt.includes(name) ? name : l.speaker;
  };
  const places = quotesOf(prompt, quoted(lines));
  let named = prompt;
  if (pack.way !== "all")
    for (const q of [...places].reverse()) {
      const n = fileOf(q.key);
      if (n < 0) continue;
      const before = named.slice(0, q.at);
      const row = /(?:^|\n|[|(])\s*$/u.test(before);
      named = `${row ? before : `${before.replace(/[\s:]+$/u, "")} `}with the voice of ${tag(n)}: ${named.slice(q.at)}`;
    }

  const sent = pack.files.flat();
  const said = new Set(places.map((q) => q.key));
  const unquoted = sent.filter((l) => !said.has(l.key));
  const files = pack.files.map((f, i) => `${tag(i)} ${who(f[0])} (${f.length > 1 ? `${f.length} lines, ` : ""}${sec(lengthOf(f))})`).join(", ");
  const what =
    pack.way === "each"
      ? `the quoted lines are already recorded and go with this video, one reference sound each: ${files}. On the shot where a line is quoted its character says exactly that recording`
      : pack.way === "speaker"
        ? `the quoted lines are already recorded and go with this video, one reference sound for each character, its lines one after another in the order they are quoted: ${files}. On the shot where a line is quoted its character says exactly its recording`
        : `the whole dialogue is already recorded and goes with this video as ${tag(0)} (${sec(lengthOf(sent))}): the quoted lines one after another, in their order (${sent.map(who).join(", ")}). On the shot where a line is quoted its character says exactly its part of it`;
  const full = [
    `VOICES: ${what}: its words, its voice and its pace, once, the lips in sync with every syllable, while every other mouth stays closed. The silence at the end of a recording is not part of the line.`,
    unquoted.length ? `Said too, though not quoted above: ${unquoted.map((l) => `${who(l)} with the voice of ${tag(fileOf(l.key))}: «${l.line}»`).join(" · ")}.` : "",
    sent.length < lines.length ? "A quoted line with no recording is spoken normally, in the voice of that character's recording when there is one." : "",
    "Nothing else is said: no other voice, no narrator, no subtitles.",
  ].filter(Boolean).join(" ");
  const short = `VOICES: ${pack.way === "all" ? `${tag(0)} = the quoted lines in order` : `${pack.files.map((f, i) => `${tag(i)} ${who(f[0])}`).join(", ")} = the quoted lines`}, already recorded: say them exactly so, once, lips in sync; no other voice or words, no subtitles.`;
  const ways = [`${named}\n\n${full}`, `${named}\n\n${short}`, `${prompt}\n\n${short}`];
  return ways.find((t) => o.size(t) <= o.room) ?? ways[2];
}

/** The lines whose voices are longer than the shot a prompt says them in (several in one shot are counted together). */
export function tightLines(prompt: string, lines: VoicedLine[]): VoicedLine[] {
  return shotsSaying(prompt, quoted(lines)).flatMap(({ shot: [a, b], keys }) => {
    const its = lines.filter((l) => l.ms && keys.includes(l.key));
    return lengthOf(its) > b - a + OVERRUN_MS ? its : [];
  });
}

/** What the director's prompt knew of the voices when it was written: their lengths («none»: there were none). */
export function voicesSig(lines: VoicedLine[]): string {
  const text = lines.flatMap((l) => (l.ms ? [`${l.key}=${Math.round(l.ms / 100)}`] : [])).join();
  if (!text) return "none";
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 0x01000193) >>> 0;
  return h.toString(36);
}

/**
 * The director's prompt was written before these voices, and one of them is longer than its shot: he writes it again on
 * their lengths. `knew`: the voices it was written on (missing: the person's own words, which stay).
 */
export const outgrown = (prompt: string | undefined, knew: string | undefined, lines: VoicedLine[]) => !!prompt && !!knew && knew !== voicesSig(lines) && tightLines(prompt, lines).length > 0;

/** What the director is told of the voices, for the plan and for the prompt: how long each line takes. `go`: they go with the video, not on it after. */
export function voicesBrief(lines: VoicedLine[], go: boolean): string {
  const ready = lines.filter((l) => l.ms);
  if (!ready.length) return "";
  return `RECORDED VOICES (these lines are already spoken, in the characters' own voices, and ${go ? "go with the video" : "are laid on the video when it is made"}). The shot that says a line lasts at least the seconds of its voice, and two lines never overlap; quote each line once, on its own shot:\n${ready.map((l) => `- ${l.speaker}: «${l.line}» — ${sec(l.ms!)}`).join("\n")}`;
}
