// «ستوديو الأنمي»: the spoken lines of a scene, read from its dialogue («الاسم: الجملة» a line). Pure: the page, the voices
// (src/lib/film/voices.ts) and the audio montage (src/lib/film/anime-sound.ts) read them the same way.

import type { AnimeScene, AnimeState } from "@config/film-anime-studio";

export interface DialogueLine {
  speaker: string;
  line: string;
  /** how it is said, when the script notes it beside the name: «محمود (يهمس): …» */
  feeling?: string;
  /** which row of the text it is */
  at: number;
}

/** A name is short and holds no sentence's marks: «قال، ثم التفت: …» makes no speaker. */
const SPEAKER = /^([^:：«»"“”.!؟?،]{1,60}?)\s*[:：]\s*(\S.*)$/u;
const NOTE = /[（(\[]\s*([^()（）\[\]]{1,60})\s*[)）\]]/gu;
/** what a script puts before a line: a dash, a bullet, its time */
const LEAD = /^\s*(?:[-–—•*]\s*)?(?:[[(]?\d{1,2}:\d{2}(?:[:.]\d+)?(?:\s*[-–]\s*\d{1,2}:\d{2}(?:[:.]\d+)?)?[\])]?\s*)?(?:[-–—•*]\s*)?/u;
export const NARRATOR = "الراوي";

const tidy = (name: string) => name.replace(NOTE, " ").replace(/\*/g, "").replace(/\s+/g, " ").trim();

/**
 * The lines of a scene's dialogue, in order. A row with no name belongs to the speaker before it, and before anyone spoke to
 * the narrator; a row that is only a character's name (`names`: a screenplay's way) says who speaks next.
 */
export function dialogueLines(dialogue: string, names: string[] = []): DialogueLine[] {
  const out: DialogueLine[] = [];
  const known = new Set(names.map(tidy));
  let next = "";
  dialogue.split(/\r?\n/).forEach((raw, at) => {
    const text = raw.replace(LEAD, "").trim();
    if (!text) return;
    if (known.has(tidy(text))) {
      next = tidy(text);
      return;
    }
    const m = SPEAKER.exec(text);
    const named = m && tidy(m[1]).split(" ").length <= 5 && /\p{L}/u.test(tidy(m[1])) ? m : null;
    let said = (named ? named[2] : text).trim();
    const notes = named ? [...named[1].matchAll(NOTE)].map((x) => x[1].trim()) : [];
    // the note may stand before the words too: «محمود: (يهمس) تعال»
    const first = /^[（(\[]\s*([^()（）\[\]]{1,60})\s*[)）\]]\s*/u.exec(said);
    if (first) {
      notes.push(first[1].trim());
      said = said.slice(first[0].length);
    }
    const line = said.replace(/^[«"“]\s*/u, "").replace(/\s*[»"”]$/u, "").trim();
    if (!/[\p{L}\p{N}]/u.test(line)) return;
    const speaker = (named && tidy(named[1])) || next || out.at(-1)?.speaker || NARRATOR;
    next = "";
    out.push({ speaker: speaker.slice(0, 80), line: line.slice(0, 1000), ...(notes.length ? { feeling: notes.join("، ").slice(0, 60) } : {}), at });
  });
  return out;
}

/** The dialogue with its `index`-th line's words changed (the name and its note stay); null when there is no such line. */
export function withLine(dialogue: string, index: number, words: string, names: string[] = []): string | null {
  const it = dialogueLines(dialogue, names)[index];
  if (!it) return null;
  const rows = dialogue.split(/\r?\n/);
  const at = rows[it.at].lastIndexOf(it.line);
  if (at < 0) return null;
  rows[it.at] = rows[it.at].slice(0, at) + words + rows[it.at].slice(at + it.line.length);
  return rows.join("\n");
}

/** A line's key: its scene and its number in it. */
export const LINE_KEY = /^(EP\d+-SC[0-9A-Z]+):(\d{1,3})$/;
export const lineKey = (scene: string, index: number) => `${scene}:${index}`;
export const characterNames = (state: Pick<AnimeState, "elements">) => state.elements.filter((e) => e.kind === "character").map((e) => e.name);

export interface AnimeLine {
  key: string;
  /** its scene */
  genId: string;
  genName: string;
  index: number;
  speaker: string;
  line: string;
  feeling?: string;
}
/** Every spoken line of the work, in its order. */
export const animeLines = (state: Pick<AnimeState, "scenes" | "elements">): AnimeLine[] => {
  const names = characterNames(state);
  return state.scenes.flatMap((s: Pick<AnimeScene, "id" | "title" | "dialogue">) =>
    dialogueLines(s.dialogue, names).map((d, index) => ({ key: lineKey(s.id, index), genId: s.id, genName: s.title, index, speaker: d.speaker, line: d.line, ...(d.feeling ? { feeling: d.feeling } : {}) })),
  );
};

/** The colours the speakers wear on the wave and on «حيدرة كت»'s tracks (each one of its TRACK_COLORS), by who speaks first. */
export const SPEAKER_COLORS = ["#3b82f6", "#f97316", "#10b981", "#d946ef", "#eab308", "#06b6d4", "#ef4444", "#8b5cf6", "#84cc16", "#ec4899"];
export function speakerColors(lines: Pick<AnimeLine, "speaker">[]): Record<string, string> {
  return Object.fromEntries([...new Set(lines.map((l) => l.speaker))].map((name, i) => [name, SPEAKER_COLORS[i % SPEAKER_COLORS.length]]));
}
