// «ستوديو الأنمي» · «🎚️ مونتاج الصوت»: what an episode's sound is made of — the takes it plays, the lines said in each and where,
// and which voice belongs to which line. Pure: the server fills it, the page shows it.

import { episodeCut, GROUP_KEY, type AnimeState, type SceneTake } from "@config/film-anime-studio";
import { animeLines, type AnimeLine } from "./anime-lines";
import { bareLetters, likeness, matchLines, type Bit, type HeardWord } from "./sound-montage";

type Span = [number, number];

export interface TakeLine {
  key: string;
  /** its scene's part of the take (ms) */
  scene: Span;
  /** when the prompt has it said (ms), if it says */
  hint?: Span;
}
export interface EpisodeTake<T extends SceneTake> {
  take: T;
  name: string;
  scenes: { id: string; title: string; from: number; to: number }[];
  /** what the episode plays of it (ms) */
  plays: Span[];
  /** the lines said in it, in order (a scene made again since has its lines in both takes) */
  lines: TakeLine[];
  /** made with no sound at all: the voices are laid on it by hand */
  mute: boolean;
  /** its length as it was asked for (ms) */
  lengthMs: number;
}

const SHOT_TIME = /(?:^|[^\d.])(\d{1,3}(?:\.\d+)?)\s*(?:s|sec|seconds)?\s*(?:[-–—]|to)\s*(\d{1,3}(?:\.\d+)?)/iu;
const QUOTE = /«([^»\n]*)»|“([^”\n]*)”|"([^"\n]*)"/gu;

/** A place where a prompt quotes one of the lines. */
export interface Quoted {
  key: string;
  /** where its quote mark stands in the prompt */
  at: number;
  /** the row it is on, and the time of that row's shot (ms from the film's start), when it says one */
  row: number;
  shot?: Span;
}
/**
 * Every place a prompt quotes a line, in the prompt's order. Its words may differ a little (diacritics, a mark); the same
 * words said twice are the lines that say them, one after the other.
 */
export function quotesOf(prompt: string, lines: { key: string; text: string }[]): Quoted[] {
  const out: Quoted[] = [];
  const bare = lines.map((l) => ({ key: l.key, text: bareLetters(l.text), used: 0 }));
  let start = 0;
  prompt.split("\n").forEach((words, row) => {
    const time = SHOT_TIME.exec(words);
    const shot = time && ([Math.round(1000 * Number(time[1])), Math.round(1000 * Number(time[2]))] as Span);
    for (const m of words.matchAll(QUOTE)) {
      const said = bareLetters(m[1] ?? m[2] ?? m[3] ?? "");
      const near = bare.map((l) => ({ l, x: likeness(said, l.text) })).filter((p) => p.x >= 0.7);
      const top = Math.max(...near.map((p) => p.x));
      const it = near.filter((p) => p.x >= top - 0.02).sort((a, b) => a.l.used - b.l.used)[0]?.l;
      if (!it) continue;
      it.used++;
      out.push({ key: it.key, at: start + m.index, row, ...(shot && shot[1] > shot[0] && shot[1] <= 600_000 ? { shot } : {}) });
    }
    start += words.length + 1;
  });
  return out;
}

/** The shots of a prompt that say lines, each with the lines it says, in order. A line is where it is quoted first. */
export function shotsSaying(prompt: string, lines: { key: string; text: string }[]): { shot: Span; keys: string[] }[] {
  const rows = new Map<number, { shot: Span; keys: string[] }>();
  const placed = new Set<string>();
  for (const q of quotesOf(prompt, lines)) {
    if (!q.shot || placed.has(q.key)) continue;
    placed.add(q.key);
    const r = rows.get(q.row);
    if (r) r.keys.push(q.key);
    else rows.set(q.row, { shot: q.shot, keys: [q.key] });
  }
  return [...rows.values()];
}

/**
 * When a prompt has each line said (ms from the film's start): the shot whose row quotes its words. Rows with no time in
 * them say nothing; several lines in one shot share it in order.
 */
export function spokenAt(prompt: string, lines: { key: string; text: string }[]): Record<string, Span> {
  return Object.fromEntries(
    shotsSaying(prompt, lines).flatMap(({ shot: [a, b], keys }) => keys.map((k, i): [string, Span] => [k, [Math.round(a + ((b - a) * i) / keys.length), Math.round(a + ((b - a) * (i + 1)) / keys.length)]])),
  );
}

/** The episode's takes in the order they first play, each once. */
export function takesOf<T extends SceneTake>(state: AnimeState, episode: string, videos: T[]): EpisodeTake<T>[] {
  const scenes = state.scenes.filter((s) => s.episode === episode);
  const pieces = episodeCut(scenes, videos);
  const lines = animeLines(state);
  return [...new Set(pieces.map((p) => p.take))].map((take) => {
    const head = Number(take.meta?.sheetMs ?? 0) || 0;
    const held = GROUP_KEY.test(take.ref_key) && Array.isArray(take.meta?.scenes) ? (take.meta.scenes as string[]) : [take.ref_key];
    const asMade = Array.isArray(take.meta?.sceneSec) ? (take.meta.sceneSec as unknown[]).map(Number) : [];
    let at = head;
    const its = held.map((id, i) => {
      const s = state.scenes.find((x) => x.id === id);
      const from = at;
      at += Math.round(1000 * (asMade[i] || s?.seconds || 0));
      return { id, title: s?.title ?? id, from, to: at };
    });
    const lengthMs = Math.max(at, Math.round(1000 * Number(take.meta?.durationSec ?? 0)) || 0);
    its[its.length - 1].to = lengthMs;
    const said = its.flatMap((s) => lines.filter((l) => l.genId === s.id).map((l) => ({ l, scene: [s.from, s.to] as Span })));
    const group = state.episodes.flatMap((e) => e.groups ?? []).find((g) => g.id === take.ref_key);
    const prompt = (group ? group.prompt : state.scenes.find((s) => s.id === take.ref_key)?.prompt) ?? "";
    const when = spokenAt(prompt, said.map(({ l }) => ({ key: l.key, text: l.line })));
    return {
      take,
      name: its.map((s) => s.title).join(" · "),
      scenes: its,
      plays: pieces.filter((p) => p.take === take).map((p): Span => [head + Math.round(1000 * p.from), head + Math.round(1000 * (p.from + p.secs.reduce((n, x) => n + x, 0)))]),
      lines: said.map(({ l, scene }): TakeLine => ({ key: l.key, scene, ...(when[l.key] ? { hint: [head + when[l.key][0], head + when[l.key][1]] } : {}) })),
      mute: take.meta?.generateAudio === false || take.meta?.model === "kling-4.5",
      lengthMs,
    };
  });
}

/** Whether the episode plays a moment of the take. */
export const playsAt = (plays: Span[], ms: number) => plays.some(([a, b]) => ms >= a - 50 && ms <= b + 50);

/** A line's voice as it is kept (its film_assets row). */
export interface VoiceRow {
  id: string;
  ref_key: string;
  storage_path: string | null;
  status: string;
  created_at: string;
  meta: Record<string, unknown> | null;
}
const words = (speaker: unknown, text: unknown) => `${String(speaker ?? "").trim()}\n${bareLetters(String(text ?? ""))}`;

/**
 * Each line's voice: the newest one made of its words — its own, or the same words of the same speaker in another place
 * (the script was cut into scenes again) — else the newest one of its place, said before the words changed (`changed`).
 */
export function voicesOf<R extends VoiceRow>(lines: AnimeLine[], rows: R[]): Record<string, { row: R; changed: boolean }> {
  const good = rows.filter((r) => r.storage_path && r.status !== "rejected" && r.status !== "failed" && r.ref_key.startsWith("line:")).sort((a, b) => a.created_at.localeCompare(b.created_at));
  const latest = (list: R[]) => list.at(-1);
  const out: Record<string, { row: R; changed: boolean }> = {};
  for (const l of lines) {
    const want = words(l.speaker, l.line);
    const its = good.filter((r) => r.ref_key === `line:${l.key}`);
    const same = latest(its.filter((r) => bareLetters(String(r.meta?.text ?? "")) === bareLetters(l.line))) ?? latest(good.filter((r) => words(r.meta?.speaker, r.meta?.text) === want));
    const old = latest(its);
    if (same) out[l.key] = { row: same, changed: false };
    else if (old) out[l.key] = { row: old, changed: true };
  }
  return out;
}

// ───────────── «ارفع أصواتك مرة وحدة» ─────────────

/** A file the person brought: what was heard in it, and its wave's stretches. */
export interface VoiceFile {
  id: string;
  name: string;
  lengthMs: number;
  bits: Bit[];
  /** null: it could not be heard */
  words: HeardWord[] | null;
}
/** What was heard in files played one after the other as one: a file's own words (`part`: where it was), on its own clock. */
export const heardIn = (words: HeardWord[], [from, to]: Span): HeardWord[] =>
  words.filter((w) => (w.s + w.e) / 2 > from - 400 && (w.s + w.e) / 2 < to + 400).map((w) => ({ w: w.w, s: Math.max(0, w.s - from), e: Math.max(0, w.e - from) }));

export interface FiledVoice {
  file: string;
  /** the line it is; null: the person says which */
  key: string | null;
  /** only this part of the file (one file with several lines) */
  part?: Span;
  /** by its words, by words close to the line's (a short line misheard: to be checked), by its name, or by its turn among the files */
  by: "words" | "near" | "name" | "order" | "none";
  said: string;
}

/** How alike a file's words and a line must be to be taken for it, and to be taken for it without a doubt. */
const NEAR = 0.6;
const SURE = 0.75;

/**
 * Which line each brought file is: by the words heard in it; a long file with several lines is cut into them; a file that
 * was not heard goes by its name, else by its turn among the files (ElevenLabs names them by their time).
 */
export function fileVoices(files: VoiceFile[], lines: AnimeLine[]): FiledVoice[] {
  const taken = new Set<string>();
  const out = new Map<string, FiledVoice[]>();
  const saidOf = (f: VoiceFile) => (f.words ?? []).map((w) => w.w).join(" ");
  // the best pairs first, so one line's words are never given to two files while another line waits
  const pairs = files
    .flatMap((f) => lines.map((l) => ({ f, l, x: likeness(bareLetters(saidOf(f)), bareLetters(l.line)) })))
    .filter((p) => p.x >= NEAR)
    .sort((a, b) => b.x - a.x);
  for (const { f, l, x } of pairs) {
    if (out.has(f.id) || taken.has(l.key)) continue;
    taken.add(l.key);
    out.set(f.id, [{ file: f.id, key: l.key, by: x >= SURE ? "words" : "near", said: saidOf(f) }]);
  }
  for (const f of files) {
    if (out.has(f.id) || !f.words?.length) continue;
    // several takes of one line: the line has its file, this one waits for the person
    if (lines.some((l) => likeness(bareLetters(saidOf(f)), bareLetters(l.line)) >= NEAR)) continue;
    const found = matchLines(lines.map((l) => ({ key: l.key, text: l.line })), f.bits, f.words).filter((x) => x.how === "words" && x.sure >= NEAR);
    if (!found.length) continue;
    found.sort((a, b) => a.from - b.from);
    out.set(
      f.id,
      found.map((x, i): FiledVoice => {
        const from = Math.max(i ? Math.round((found[i - 1].to + x.from) / 2) : 0, x.from - 120);
        const to = Math.min(i + 1 < found.length ? Math.round((x.to + found[i + 1].from) / 2) : f.lengthMs, x.to + 200);
        taken.add(x.key);
        return { file: f.id, key: x.key, part: [from, to], by: x.sure >= SURE ? "words" : "near", said: f.words!.filter((w) => (w.s + w.e) / 2 >= from && (w.s + w.e) / 2 <= to).map((w) => w.w).join(" ") };
      }),
    );
  }
  // not heard: its name says a line's words, or its place in the order does
  const left = files.filter((f) => !out.has(f.id) && !f.words?.length);
  for (const f of left) {
    const name = bareLetters(f.name.replace(/\.[a-z0-9]+$/i, "").replace(/[_-]+/g, " "));
    const best = lines.filter((l) => !taken.has(l.key)).map((l) => ({ l, x: likeness(name, bareLetters(l.line)) })).sort((a, b) => b.x - a.x)[0];
    if (!best || best.x < NEAR) continue;
    taken.add(best.l.key);
    out.set(f.id, [{ file: f.id, key: best.l.key, by: "name", said: "" }]);
  }
  const waiting = lines.filter((l) => !taken.has(l.key));
  left.filter((f) => !out.has(f.id)).sort((a, b) => a.name.localeCompare(b.name, "en", { numeric: true })).forEach((f, i) => out.set(f.id, [{ file: f.id, key: waiting[i]?.key ?? null, by: waiting[i] ? "order" : "none", said: "" }]));
  return files.flatMap((f) => out.get(f.id) ?? [{ file: f.id, key: null, by: "none" as const, said: saidOf(f) }]);
}
