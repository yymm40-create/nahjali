// «ستوديو الأنمي» · «🎚️ مونتاج الصوت»: the audio montage of a take, worked out from its waves — where each line of the script is
// said in it, where the new voice goes in that line's place, and what stays of the take's own sound round it (the owner's
// method for his anime series: read the waves, find each sentence's start and end, cut the voice at its pauses and put
// each part on the mouth's own start, keep the place's sound). Pure: numbers in, numbers out; the page and the server
// share it, so it imports nothing.

/** A sound's levels are read every 10 ms. */
export const HOP_MS = 10;
/** A pause of this long or more parts two phrases of a line. */
export const PHRASE_GAP_MS = 180;

const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
const sum = (xs: number[]) => xs.reduce((n, x) => n + x, 0);

/** The wave as numbers: the sound's level every 10 ms, in whole dB (−99 … 0). */
export function levelsOf(sound: Float32Array | Float32Array[], rate: number): number[] {
  const chans = Array.isArray(sound) ? sound : [sound];
  const n = chans[0]?.length ?? 0;
  const count = Math.ceil((n / rate) * (1000 / HOP_MS));
  const energy = new Float64Array(count + 2);
  for (let i = 0; i < count; i++) {
    const a = Math.round((i * rate * HOP_MS) / 1000);
    const b = Math.min(n, Math.round(((i + 1) * rate * HOP_MS) / 1000));
    let e = 0;
    for (let j = a; j < b; j++) {
      let x = 0;
      for (const c of chans) x += c[j];
      x /= chans.length;
      e += x * x;
    }
    energy[i + 1] = b > a ? e / (b - a) : 0;
  }
  // each value leans on its neighbours a little, so one quiet 10 ms inside a word is not a pause
  return Array.from({ length: count }, (_, i) => Math.round(clamp(10 * Math.log10((energy[i] + 2 * energy[i + 1] + energy[i + 2]) / 4 + 1e-12), -99, 0)));
}

const at = (sorted: number[], p: number) => (sorted.length ? sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * p))] : -99);

/** How loud the speech in a stretch is: its frames within 20 dB of the loudest, averaged by their energy. */
export function activeDb(levels: number[], fromMs = 0, toMs = Infinity): number {
  const part = levels.slice(Math.max(0, Math.floor(fromMs / HOP_MS)), Math.min(levels.length, Math.ceil(toMs / HOP_MS)));
  if (!part.length) return -99;
  const top = Math.max(...part);
  const on = part.filter((d) => d > top - 20);
  return Math.round(100 * Math.log10(sum(on.map((d) => 10 ** (d / 10))) / on.length)) / 10;
}

/** A stretch of sound between two silences (ms). */
export interface Bit {
  from: number;
  to: number;
  db: number;
}

/**
 * The stretches where something is said. On a take's speech with the ambience taken off, speech stands far over what is
 * left between it; a recorded voice (`clean`) is all speech but its silences.
 */
export function speechBits(levels: number[], o: { clean?: boolean; gapMs?: number; minMs?: number } = {}): Bit[] {
  const heard = levels.filter((d) => d > -90).sort((a, b) => a - b);
  if (!heard.length) return [];
  const loud = at(heard, 0.97);
  // (a take where nobody speaks: what is left on the speech's side is only its traces)
  if (!o.clean && loud < -46) return [];
  const limit = o.clean ? Math.max(loud - 34, -56) : Math.max(loud - 28, -50, Math.min(at(heard, 0.3) + 9, loud - 12));
  const bits: Bit[] = [];
  const gap = (o.gapMs ?? 50) / HOP_MS;
  let from = -1;
  let last = -1;
  const close = () => {
    if (from >= 0) bits.push({ from: from * HOP_MS, to: (last + 1) * HOP_MS, db: activeDb(levels, from * HOP_MS, (last + 1) * HOP_MS) });
    from = -1;
  };
  for (let i = 0; i < levels.length; i++) {
    if (levels[i] <= limit) continue;
    if (from >= 0 && i - last - 1 >= gap) close();
    if (from < 0) from = i;
    last = i;
  }
  close();
  return bits.filter((b) => b.to - b.from >= (o.minMs ?? 60));
}

// ───────────── the script's lines on the wave ─────────────

const MARKS = /[\u0610-\u061A\u0640\u064B-\u065F\u0670\u06D6-\u06ED]/g;
/** A line's letters as they are compared: no diacritics, one shape for each letter's forms, no spaces or signs. */
export function bareLetters(text: string): string {
  return text
    .replace(/\[[^\]]*\]/g, " ")
    .replace(MARKS, "")
    .replace(/[أإآٱ]/g, "ا")
    .replace(/[ىئ]/g, "ي")
    .replace(/ؤ/g, "و")
    .replace(/ة/g, "ه")
    .replace(/ء/g, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, "");
}
/** How much there is to say in a line, counted in letters (a doubled letter is said twice, a digit is a word). */
export function letterCount(text: string): number {
  const bare = bareLetters(text);
  return Math.max(1, bare.length + 3 * (bare.match(/\p{N}/gu)?.length ?? 0) + (text.match(/\u0651/g)?.length ?? 0));
}
/** Places inside a line where one stops for a breath. */
const stops = (text: string) => (text.trim().replace(/[.!؟?…،؛,;:\s]+$/u, "").match(/(\.{2,}|[.!؟?…،؛,;:])+/gu) ?? []).length;

/** 0 (nothing in common) … 1 (the same letters). */
export function likeness(a: string, b: string): number {
  if (!a.length || !b.length) return 0;
  let row = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(row[j] + 1, next[j - 1] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return 1 - row[b.length] / Math.max(a.length, b.length);
}

export interface ScriptLine {
  key: string;
  text: string;
  /** its scene's part of the take (ms), when the take holds several scenes */
  scene?: [number, number];
  /** when the prompt has it said (ms): where it is laid first in a take with no voices to read */
  hint?: [number, number];
}
export interface HeardWord {
  w: string;
  /** ms in the take */
  s: number;
  e: number;
}
export interface FoundLine {
  key: string;
  from: number;
  to: number;
  /** its phrases, parted by its pauses */
  phrases: [number, number][];
  /** how loud it is said */
  db: number;
  /**
   * words: what is said there is this line; waves: the lengths and pauses fit it; hand: the person put it there; guess: a
   * take with no voices of its own, the line laid in its scene for the person to move onto the mouth
   */
  how: "words" | "waves" | "hand" | "guess";
  /** 0–1 */
  sure: number;
}

/** How fast these characters speak, to begin with (ms a letter); a take's own pace is measured after. */
const LETTER_MS = 90;

interface Piece extends Bit {
  /** the letters heard in it */
  said: string;
}

/**
 * The stretches cut again between the words heard in them, so two lines said with no pause between can part — and a cry, a
 * chant or a cheer that runs on before the first word or after the last one is parted from the line too.
 */
function piecesOf(bits: Bit[], words: HeardWord[]): Piece[] {
  if (!words.length) return bits.map((b) => ({ ...b, said: "" }));
  const out: Piece[] = [];
  for (const b of bits) {
    const its = words.filter((w) => {
      const m = (w.s + w.e) / 2;
      const inside = bits.some((x) => m >= x.from - 60 && m <= x.to + 60);
      return inside ? m >= b.from - 60 && m <= b.to + 60 : Math.min(w.e, b.to) - Math.max(w.s, b.from) > 0;
    });
    if (!its.length) {
      out.push({ ...b, said: "" });
      continue;
    }
    const last = its[its.length - 1];
    const starts = its[0].s - b.from > 700 ? its[0].s - 120 : b.from;
    const said = Math.max(last.e, last.s + bareLetters(last.w).length * LETTER_MS);
    const ends = b.to - said > 700 ? said + 250 : b.to;
    if (starts > b.from) out.push({ from: b.from, to: starts, db: b.db, said: "" });
    let from = starts;
    its.forEach((w, i) => {
      const next = its[i + 1];
      const cut = next ? clamp(Math.round((w.e + next.s) / 2), from + 40, ends) : ends;
      if (cut - from >= 40 || !next) out.push({ from, to: cut, db: b.db, said: bareLetters(w.w) });
      else if (out.length) out[out.length - 1].said += bareLetters(w.w);
      from = cut;
    });
    if (ends < b.to) out.push({ from: ends, to: b.to, db: b.db, said: "" });
  }
  return out.filter((p) => p.to > p.from);
}

const outside = (m: number, [a, b]: [number, number]) => Math.max(0, a - m, m - b) / 1000;

/**
 * Where each line is said. The lines keep their order; each takes the run of stretches that fits it best — by the words
 * heard there when there are any, by how long it takes to say, its pauses and its scene — and a stretch or a line with no
 * partner is left out rather than forced (a laugh; a line the generator dropped). `hand`: a line's place put by the person
 * (ms): it goes there and the others follow round it.
 */
export function matchLines(lines: ScriptLine[], bits: Bit[], words: HeardWord[] = [], hand: Record<string, number> = {}): FoundLine[] {
  if (!lines.length || !bits.length) return [];
  const first = matchAt(lines, bits, words, hand, LETTER_MS);
  if (first.length < 2) return first;
  // the take's own pace: measured on the lines found first (leaning on the usual one when they are few), then found again
  const letters = sum(first.map((f) => letterCount(lines.find((l) => l.key === f.key)!.text)));
  const spoke = sum(first.flatMap((f) => f.phrases.map(([a, b]) => b - a)));
  const pace = clamp((spoke + LETTER_MS * 20) / (letters + 20), 65, 140);
  return Math.abs(pace - LETTER_MS) < 6 ? first : matchAt(lines, bits, words, hand, pace);
}

function matchAt(lines: ScriptLine[], bits: Bit[], words: HeardWord[], hand: Record<string, number>, letterMs: number): FoundLine[] {
  const pieces = piecesOf(bits, words);
  const n = lines.length;
  const m = pieces.length;
  const spoken = words.length > 0;
  const want = lines.map((l) => ({ bare: bareLetters(l.text), ms: Math.max(220, letterCount(l.text) * letterMs), stops: stops(l.text), hand: hand[l.key] }));
  const faint = faintness(bits);
  const long = (p: Piece) => (p.to - p.from) / 1000;
  // leaving a stretch out: dear when words were heard in it, cheap for a laugh, a crumb or a trace
  const skipPiece = (p: Piece) => ((0.12 * Math.min(1, long(p) / 0.2) + 0.9 * long(p)) * (spoken && !p.said ? 0.35 : 1)) / (1 + 2 * faint(p.db));
  const skipLine = (i: number) => (want[i].hand !== undefined ? 200 : 2.6);
  // a line neither begins nor ends on a trace, nor on a sound nobody could make words of
  const edge = (p: Piece, worded: boolean) => 0.7 * Math.min(1, 2 * faint(p.db)) + (worded && !p.said ? 0.5 + 0.9 * long(p) : 0);
  const cost = Array.from({ length: n + 1 }, () => new Float64Array(m + 1).fill(Infinity));
  const came = Array.from({ length: n + 1 }, () => new Array<{ i: number; j: number; run?: boolean; text?: number } | null>(m + 1).fill(null));
  cost[0][0] = 0;
  const better = (i: number, j: number, c: number, from: { i: number; j: number; run?: boolean; text?: number }) => {
    if (c < cost[i][j]) {
      cost[i][j] = c;
      came[i][j] = from;
    }
  };
  for (let i = 0; i <= n; i++) {
    for (let j = 0; j <= m; j++) {
      const c = cost[i][j];
      if (c === Infinity) continue;
      if (j < m) better(i, j + 1, c + skipPiece(pieces[j]), { i, j });
      if (i >= n) continue;
      better(i + 1, j, c + skipLine(i), { i, j });
      if (j >= m) continue;
      const w = want[i];
      const line = lines[i];
      const from = pieces[j].from;
      // two lines with no silence between them: possible, seldom
      const before = j > 0 ? from - pieces[j - 1].to : Infinity;
      const joined = before < 120 ? 0.7 * (1 - before / 120) : 0;
      let active = 0;
      let said = "";
      let loudest = -99;
      const gaps: number[] = [];
      for (let k = j; k < m; k++) {
        const p = pieces[k];
        active += faint(p.db) > 1 ? 0 : p.to - p.from;
        said += p.said;
        loudest = Math.max(loudest, p.db);
        if (k > j) gaps.push((p.from - pieces[k - 1].to) / 1000);
        if (active > w.ms * 3.2 + 300 || p.to - from > w.ms * 3.5 + 1800 * (w.stops + 1)) break;
        if (!active || (w.hand !== undefined && (w.hand < from - 200 || w.hand > p.to + 200))) continue;
        const r = Math.log(active / w.ms);
        const text = said ? likeness(said, w.bare) : undefined;
        let x = joined + 1.5 * faint(loudest) + edge(pieces[j], text !== undefined) + (k > j ? edge(p, text !== undefined) : 0);
        // the words say which line it is; with none, the length and the pauses do (less surely where the others had words)
        x += text !== undefined ? 5 * (1 - text) + 0.8 * r * r : 2.2 * r * r + (spoken ? 1.2 : 0);
        [...gaps].sort((a, b) => b - a).forEach((g, at) => (x += at < w.stops ? 0.4 * Math.max(0, g - 1.1) : 1.4 * Math.max(0, g - 0.22)));
        const mid = (from + p.to) / 2;
        if (line.scene) x += Math.min(4, 1.2 * outside(mid, line.scene));
        better(i + 1, k + 1, c + x, { i, j, run: true, text });
      }
    }
  }
  const runs: { i: number; a: number; b: number; text?: number }[] = [];
  for (let i = n, j = m; i > 0 || j > 0; ) {
    const b = came[i][j];
    if (!b) break;
    if (b.run) runs.unshift({ i: b.i, a: b.j, b: j, text: b.text });
    i = b.i;
    j = b.j;
  }
  // a crumb right beside a line (the breath of its last letter) is the line's own
  const crumb = (k: number, by: number) => k >= 0 && k < m && by < 130 && long(pieces[k]) < 0.3 && faint(pieces[k].db) < 1 && !pieces[k].said;
  runs.forEach((run, at) => {
    while (run.b < (runs[at + 1]?.a ?? m) && crumb(run.b, pieces[run.b].from - pieces[run.b - 1].to)) run.b++;
    while (run.a > (runs[at - 1]?.b ?? 0) && crumb(run.a - 1, pieces[run.a].from - pieces[run.a - 1].to)) run.a--;
  });
  return runs.map(({ i, a, b, text }) => {
    const run = pieces.slice(a, b);
    const loud = run.filter((p) => faint(p.db) <= 1);
    const parts = loud.length ? loud : run;
    const phrases: [number, number][] = [];
    for (const p of parts) {
      const last = phrases.at(-1);
      if (last && p.from - last[1] < PHRASE_GAP_MS) last[1] = p.to;
      else phrases.push([p.from, p.to]);
    }
    const active = sum(parts.map((p) => p.to - p.from));
    const fits = Math.exp(-Math.abs(Math.log(active / want[i].ms)));
    const byHand = want[i].hand !== undefined;
    const byWords = (text ?? 0) >= 0.45;
    return {
      key: lines[i].key,
      from: phrases[0][0],
      to: phrases[phrases.length - 1][1],
      phrases,
      db: Math.round(10 * Math.max(...parts.map((p) => p.db))) / 10,
      how: byHand ? "hand" : byWords ? "words" : "waves",
      sure: byHand ? 1 : Math.round(100 * (byWords ? Math.max(text!, fits * 0.6) : fits * (spoken ? 0.5 : 0.9))) / 100,
    };
  });
}

/**
 * How far under the take's usual speech a stretch is: 0 for speech (a whisper is some 8 dB under), 1 and more for what the
 * separation left behind. The usual speech: half of what is heard is at least that loud (by its length, so traces do not count).
 */
function faintness(bits: Bit[]): (db: number) => number {
  const half = sum(bits.map((b) => b.to - b.from)) / 2;
  let heard = 0;
  const typical = [...bits].sort((a, b) => b.db - a.db).find((b) => (heard += b.to - b.from) >= half)?.db ?? 0;
  return (db) => clamp((typical - db - 9) / 6, 0, 3);
}

/** Voices in the take that are no line of the script: a laugh, a cry, a line said twice. They stay unless the person drops them. */
export function otherVoices(found: FoundLine[], bits: Bit[], words: HeardWord[] = []): (Bit & { said: string })[] {
  const faint = faintness(bits);
  const out: (Bit & { said: string })[] = [];
  for (const b of bits) {
    if (faint(b.db) > 1) continue;
    // what is left of the stretch beside the lines
    let left: [number, number][] = [[b.from, b.to]];
    for (const f of found) for (const [x, y] of f.phrases) left = left.flatMap(([a, z]) => (y <= a || x >= z ? [[a, z]] : ([[a, x], [y, z]] as [number, number][]).filter(([p, q]) => q > p)));
    for (const [from, to] of left) {
      if (to - from < 120) continue;
      const last = out.at(-1);
      if (last && from - last.to < 300) {
        last.to = to;
        last.db = Math.max(last.db, b.db);
      } else out.push({ from, to, db: b.db, said: "" });
    }
  }
  for (const o of out) o.said = words.filter((w) => (w.s + w.e) / 2 >= o.from - 60 && (w.s + w.e) / 2 <= o.to + 60).map((w) => w.w).join(" ");
  return out;
}

// ───────────── a new voice in the line's place ─────────────

/** A recorded voice's phrases (ms in its file), parted at its pauses. */
export const voiceBits = (levels: number[]): Bit[] => {
  const usual = activeDb(levels);
  // (a click of the lips or a breath beside the words is not a phrase to put on the mouth)
  return speechBits(levels, { clean: true, gapMs: 120, minMs: 50 }).filter((b) => b.db > usual - (b.to - b.from < 120 ? 14 : b.to - b.from < 350 ? 18 : 99));
};

export interface VoicePart {
  /** the part of the voice's file (ms) */
  from: number;
  to: number;
  /** where it starts in the take (ms) */
  at: number;
}
export interface VoiceFit {
  parts: VoicePart[];
  /** how long the voice still speaks after the mouth has stopped (ms) */
  over: number;
}

type Span = [number, number];
/** The same spans with the closest ones joined until `most` are left. */
function fewer(spans: Span[], most: number): Span[] {
  const out = spans.map(([a, b]): Span => [a, b]);
  while (out.length > most) {
    let k = 1;
    for (let i = 2; i < out.length; i++) if (out[i][0] - out[i - 1][1] < out[k][0] - out[k - 1][1]) k = i;
    out[k - 1][1] = out[k][1];
    out.splice(k, 1);
  }
  return out;
}
const spanLength = (spans: Span[]) => sum(spans.map(([a, b]) => b - a));

/** The parts of a voice never touch (ms), and each keeps a little of the silence round it so no letter is clipped. */
const PART_GAP = 40;
const PART_LEAD = 15;
const PART_TAIL = 60;
/** a pause of the voice is never made shorter than this (ms) */
const PAUSE_MIN = 90;

/** Phrases said one after the other from `at`: their own pauses, made shorter (never less than 90 ms) when they do not fit in `room`. */
function lay(v: Span[], at: number, room: number): Span[] {
  const pauses = v.slice(1).map((x, i) => x[0] - v[i][1]);
  let long = v[v.length - 1][1] - v[0][0] - room;
  const spare = sum(pauses.map((p) => Math.max(0, p - PAUSE_MIN)));
  const cut = long > 0 && spare > 0 ? Math.min(1, long / spare) : 0;
  long = at;
  return v.map(([a, b], i): Span => {
    if (i) long += pauses[i - 1] - cut * Math.max(0, pauses[i - 1] - PAUSE_MIN);
    const from = long;
    long += b - a;
    return [from, long];
  });
}

/**
 * A line's new voice laid on the mouth: the voice is cut at its own pauses and each part starts where the mouth starts
 * that part, never stretched; a voice longer than the mouth has its pauses shortened first. Of all the ways to pair the
 * pauses, the one where voice and mouth move together the most — and where each has said about the same share of the line
 * at every cut (they say the same words). `speed`: the voice played a little faster, only when the person asks.
 */
export function fitVoice(mouth: Span[], voice: Bit[], speed = 1): VoiceFit {
  if (!mouth.length || !voice.length) return { parts: [], over: 0 };
  const m = fewer(mouth, 7);
  // the voice in the take's time
  const v = fewer(voice.map((b): Span => [b.from / speed, b.to / speed]), 7);
  const mAll = spanLength(m);
  const vAll = spanLength(v);
  const share = (spans: Span[], n: number, all: number) => spanLength(spans.slice(0, n)) / all;
  let best: { score: number; laid: Span[] } | null = null;
  const place = (p: number, q: number, laid: Span[], cost: number) => {
    if (p === m.length) {
      let both = 0;
      for (const [a, b] of m) for (const [x, y] of laid) both += Math.max(0, Math.min(b, y) - Math.max(a, x));
      // a voice heard before the mouth opens again shows more than one that ends after it
      const early = sum(
        laid.map(([x]) => {
          if (m.some(([a, b]) => x >= a - 30 && x < b)) return 0;
          const opens = m.find(([a]) => a > x)?.[0];
          return opens !== undefined && opens - x < 400 ? opens - x : 0;
        }),
      );
      const score = mAll + vAll - 2 * both + cost + 1.5 * early;
      if (!best || score < best.score) best = { score, laid };
      return;
    }
    const free = laid.length ? laid[laid.length - 1][1] + PART_GAP : 0;
    const at = Math.max(m[p][0], free);
    for (let p2 = p + 1; p2 <= m.length; p2++) {
      for (let q2 = q + 1; q2 <= v.length; q2++) {
        if ((p2 === m.length) !== (q2 === v.length)) continue;
        const off = p2 === m.length ? 0 : Math.max(0, Math.abs(share(m, p2, mAll) - share(v, q2, vAll)) - 0.1);
        place(p2, q2, [...laid, ...lay(v.slice(q, q2), at, Math.max(0, m[p2 - 1][1] - at))], cost + 60 + 3 * off * mAll);
      }
    }
  };
  place(0, 0, [], 0);
  const laid = best!.laid;
  // phrases still at their own pause from each other are one part of the file
  const parts: { q: number; q2: number }[] = [];
  laid.forEach((x, i) => {
    const last = parts.at(-1);
    if (last && Math.abs(x[0] - laid[i - 1][1] - (v[i][0] - v[i - 1][1])) < 2) last.q2 = i + 1;
    else parts.push({ q: i, q2: i + 1 });
  });
  return {
    parts: parts.map((g, i): VoicePart => {
      const [a, b] = [v[g.q][0], v[g.q2 - 1][1]];
      const start = laid[g.q][0];
      const end = laid[g.q2 - 1][1];
      const ends = i ? laid[parts[i - 1].q2 - 1][1] : -Infinity;
      const next = i + 1 < parts.length ? laid[parts[i + 1].q][0] : Infinity;
      const lead = Math.max(0, Math.min(PART_LEAD, g.q ? (a - v[g.q - 1][1]) / 2 : a, start, (start - ends) / 2));
      const tail = Math.max(0, Math.min(PART_TAIL, g.q2 < v.length ? (v[g.q2][0] - b) / 2 : Infinity, (next - end) / 2));
      return { from: Math.round((a - lead) * speed), to: Math.round((b + tail) * speed), at: Math.round(start - lead) };
    }),
    over: Math.max(0, Math.round(laid[laid.length - 1][1] - m[m.length - 1][1])),
  };
}

/** How long a part lasts in the take (ms). */
export const partLength = (p: Pick<VoicePart, "from" | "to">, speed = 1) => Math.round((p.to - p.from) / speed);

/** Speech sits at −19.5 dB in the owner's episodes. */
const SPEECH_DB = -19.5;
/**
 * A take's own balance: the level its usual speech is set to, and what its ambience is lowered by so the two keep the
 * balance the generator gave them (never raised). `usual`: how loud the take's lines are, the middle one of them.
 */
export function takeBalance(usual: number): { speech: number; ambience: number } {
  const speech = clamp(SPEECH_DB + 0.5 * (usual - SPEECH_DB), -20.5, -17);
  return { speech, ambience: Math.round(10 * clamp(speech - usual, -6, 0)) / 10 };
}
/** What a line's new voice is multiplied by: at the take's speech level, a whisper under it and a cry over it as they were said. */
export function voiceGain(o: { line: number; usual: number; speech: number; voiceDb: number; voicePeak: number }): number {
  const target = clamp(o.speech + 0.6 * (o.line - o.usual), o.speech - 4, o.speech + 3.5);
  return Math.round(1000 * clamp(10 ** ((target - o.voiceDb) / 20), 0.05, Math.min(2, o.voicePeak > 0 ? 0.95 / o.voicePeak : 2))) / 1000;
}
export const middle = (xs: number[]) => at([...xs].sort((a, b) => a - b), 0.5);

/** Stretches in order, the ones that touch or lie over each other made one. */
export function joined(spans: Span[]): Span[] {
  const out: Span[] = [];
  for (const [a, b] of [...spans].sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

/** The takes' moments whose speech goes (ms): each a little wider than the words, and joined when they nearly touch. */
export function quietSpans(spans: Span[], length: number): Span[] {
  const out: Span[] = [];
  for (const [a, b] of spans.map(([x, y]): Span => [Math.max(0, x - 60), Math.min(length, y + 130)]).filter(([x, y]) => y > x).sort((x, y) => x[0] - y[0])) {
    const last = out.at(-1);
    if (last && a - last[1] < 300) last[1] = Math.max(last[1], b);
    else out.push([a, b]);
  }
  return out;
}

const FADE_MS = 40;
/**
 * The take's ambience with no dialogue: its own sound exactly, and inside `spans` the same moment with the speech taken
 * off (`bed`), passing from one to the other in 40 ms. `cuts`: moments the person wants nothing of (a word the
 * separation left in the ambience): the place's own quiet, taken from elsewhere in the take, fills them.
 */
export function ambienceOf(own: Float32Array[], bed: Float32Array[], rate: number, spans: Span[], cuts: Span[] = [], gain = 1): Float32Array[] {
  const n = own[0]?.length ?? 0;
  const mix = (into: Float32Array[], over: (c: number, i: number) => number, list: Span[]) => {
    const f = Math.max(1, Math.round((FADE_MS * rate) / 1000));
    for (const [from, to] of list) {
      const a = Math.max(0, Math.round((from * rate) / 1000));
      const b = Math.min(n, Math.round((to * rate) / 1000));
      for (let i = a; i < b; i++) {
        // (no fade at the take's own first and last moment)
        const g = Math.min(1, a === 0 ? 1 : (i - a) / f, b >= n - 1 ? 1 : (b - 1 - i) / f);
        for (let c = 0; c < into.length; c++) into[c][i] = into[c][i] * (1 - g) + over(c, i) * g;
      }
    }
  };
  const out = own.map((d) => d.slice());
  mix(out, (c, i) => bed[Math.min(c, bed.length - 1)][i] ?? 0, spans);
  if (cuts.length) {
    const quiet = quietLoop(out, rate, [...cuts]);
    mix(out, (c, i) => (quiet ? quiet[c][i % quiet[c].length] : 0), cuts);
  }
  if (gain !== 1) for (const d of out) for (let i = 0; i < n; i++) d[i] *= gain;
  return out;
}

/** The calmest stretch of a sound away from `not` (0.3–1.5 s), its end folded into its beginning so it can go round. */
function quietLoop(sound: Float32Array[], rate: number, not: Span[]): Float32Array[] | null {
  const lv = levelsOf(sound, rate);
  const busy = new Uint8Array(lv.length);
  for (const [a, b] of not) busy.fill(1, Math.max(0, Math.floor(a / HOP_MS) - 5), Math.max(0, Math.ceil(b / HOP_MS) + 5));
  let best: { i: number; w: number; score: number } | null = null;
  for (const w of [150, 100, 60, 30]) {
    for (let i = 0; i + w <= lv.length; i += 3) {
      let s = 0;
      let top = -99;
      let ok = true;
      for (let k = i; k < i + w; k++) {
        if (busy[k] || lv[k] <= -90) {
          ok = false;
          break;
        }
        s += lv[k];
        if (lv[k] > top) top = lv[k];
      }
      if (!ok) continue;
      // calm and even; a longer stretch is worth 3 dB (its turning round is heard less)
      const score = s / w + 0.5 * (top - s / w) - (w >= 100 ? 3 : 0);
      if (!best || score < best.score) best = { i, w, score };
    }
  }
  if (!best) return null;
  const a = Math.round((best.i * HOP_MS * rate) / 1000);
  const len = Math.round((best.w * HOP_MS * rate) / 1000);
  const f = Math.round(0.08 * rate);
  return sound.map((d) => {
    const x = d.slice(a, a + len);
    const out = x.slice(0, len - f);
    for (let i = 0; i < f; i++) {
      const k = i / f;
      out[i] = x[i] * Math.sqrt(k) + x[len - f + i] * Math.sqrt(1 - k);
    }
    return out;
  });
}

// ───────────── a take's whole montage ─────────────

/** What the person changed by hand in a take's montage. */
export interface MontagePlan {
  /** a line's place put by hand: a moment inside it (ms in the take) */
  hand?: Record<string, number>;
  /** a voice moved a little from where it was put (ms, − earlier) */
  nudge?: Record<string, number>;
  /** a voice played a little faster (1–1.2) */
  speed?: Record<string, number>;
  /** a line whose new voice is not used: the take's own voice stays */
  own?: string[];
  /** other voices to take out (each by a moment inside it) */
  drop?: number[];
  /** moments to take everything out of */
  cuts?: Span[];
  /** the place's echo on the new voices */
  room?: Room;
}
export const ROOMS = {
  none: { label: "بدون صدى", effect: null, mix: 0 },
  light: { label: "صدى خفيف", effect: "reverb", mix: 0.08 },
  hall: { label: "قاعة", effect: "reverb", mix: 0.18 },
  stadium: { label: "ملعب", effect: "stadium", mix: 0.14 },
  cave: { label: "كهف", effect: "cave", mix: 0.2 },
} as const;
export type Room = keyof typeof ROOMS;

/** A line's new voice as it was read once: how long, how loud, its phrases. */
export interface NewVoice {
  bits: Bit[];
  db: number;
  peak: number;
}
export interface VoicePlace extends VoicePart {
  key: string;
  gain: number;
  speed: number;
}
export interface Montage {
  found: FoundLine[];
  /** lines with a new voice whose place was not found: the person shows it on the wave */
  lost: string[];
  others: (Bit & { said: string })[];
  /** the new voices' parts in the take, in order */
  voices: VoicePlace[];
  /** lines whose voice is longer than the mouth (ms) */
  over: Record<string, number>;
  /** the moments whose speech goes */
  quiet: Span[];
  cuts: Span[];
  /** what the ambience is multiplied by */
  ambience: number;
}

/** The pause between two lines laid one after the other in a take with no voices of its own, and before a shot's line (ms). */
const GUESS_GAP = 450;
const SHOT_IN = 200;

/**
 * A take's montage from what was read of it: where its lines are, its new voices on them, and what of its own sound
 * stays. A line with no new voice keeps the take's own; other voices stay unless the person drops them.
 */
export function montageOf(o: { lengthMs: number; levels: number[]; words: HeardWord[]; lines: ScriptLine[]; voices: Record<string, NewVoice>; plan?: MontagePlan }): Montage {
  const plan = o.plan ?? {};
  const bits = speechBits(o.levels);
  const heard = matchLines(o.lines, bits, o.words, plan.hand);
  const others = otherVoices(heard, bits, o.words);
  const usual = heard.length ? middle(heard.map((f) => f.db)) : SPEECH_DB;
  const balance = takeBalance(usual);
  const uses = (key: string) => !!o.voices[key]?.bits.length && !plan.own?.includes(key);
  const speedOf = (key: string) => clamp(plan.speed?.[key] ?? 1, 1, 1.25);
  const lengthOf = (key: string) => ((v) => (v[v.length - 1].to - v[0].from) / speedOf(key))(o.voices[key].bits);

  // lines the waves do not show: where the person put them, or (a take nobody speaks in) on their shots, one after the other
  const lost: string[] = [];
  const laid: FoundLine[] = [];
  let free = 0;
  for (const l of o.lines) {
    if (heard.some((f) => f.key === l.key) || !uses(l.key)) continue;
    const long = lengthOf(l.key);
    const hand = plan.hand?.[l.key];
    if (hand === undefined && bits.length) {
      lost.push(l.key);
      continue;
    }
    const from = Math.round(clamp(hand ?? Math.max(free, l.hint ? l.hint[0] + SHOT_IN : (l.scene?.[0] ?? 0) + GUESS_GAP), 0, Math.max(0, o.lengthMs - 100)));
    free = from + long + GUESS_GAP;
    laid.push({ key: l.key, from, to: Math.round(from + long), phrases: [[from, Math.round(from + long)]], db: usual, how: hand === undefined ? "guess" : "hand", sure: hand === undefined ? 0 : 1 });
  }

  const voices: VoicePlace[] = [];
  const over: Record<string, number> = {};
  const gone: Span[] = [];
  const put = (f: FoundLine) => {
    const v = o.voices[f.key];
    const speed = speedOf(f.key);
    const fit = fitVoice(f.phrases, v.bits, speed);
    const gain = voiceGain({ line: f.db, usual, speech: balance.speech, voiceDb: v.db, voicePeak: v.peak });
    for (const p of fit.parts) voices.push({ ...p, at: Math.round(clamp(p.at + (plan.nudge?.[f.key] ?? 0), 0, Math.max(0, o.lengthMs - 50))), key: f.key, gain, speed });
    if (fit.over > 0) over[f.key] = fit.over;
  };
  for (const f of heard) {
    if (!uses(f.key)) continue;
    put(f);
    gone.push(...f.phrases);
  }
  for (const f of laid) put(f);
  for (const t of plan.drop ?? []) {
    const x = others.find((b) => t >= b.from - 100 && t <= b.to + 100);
    if (x) gone.push([x.from, x.to]);
  }
  const cuts = joined((plan.cuts ?? []).map(([a, b]): Span => [clamp(a, 0, o.lengthMs), clamp(b, 0, o.lengthMs)]).filter(([a, b]) => b - a >= 60));
  return {
    found: [...heard, ...laid].sort((a, b) => a.from - b.from),
    lost,
    others,
    voices: voices.sort((a, b) => a.at - b.at),
    over,
    quiet: quietSpans(gone, o.lengthMs),
    cuts,
    // a take left as it is keeps its loudness too
    ambience: voices.length && heard.length ? Math.round(1000 * 10 ** (balance.ambience / 20)) / 1000 : 1,
  };
}

/** What the person saved for a take, made safe (keys are the scenes' lines; everything within the take). */
export function readPlan(v: unknown): MontagePlan {
  const o = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const numbers = (x: unknown, a: number, b: number) =>
    Object.fromEntries(
      Object.entries(x && typeof x === "object" && !Array.isArray(x) ? (x as Record<string, unknown>) : {})
        .filter(([k, n]) => k.length <= 40 && typeof n === "number" && Number.isFinite(n))
        .slice(0, 200)
        .map(([k, n]) => [k, Math.round(1000 * clamp(n as number, a, b)) / 1000]),
    );
  const list = (x: unknown) => (Array.isArray(x) ? x.slice(0, 200) : []);
  const time = (n: unknown): n is number => typeof n === "number" && Number.isFinite(n) && n >= 0 && n < 3600_000;
  const plan: MontagePlan = {
    hand: numbers(o.hand, 0, 3600_000),
    nudge: numbers(o.nudge, -5000, 5000),
    speed: numbers(o.speed, 1, 1.25),
    own: list(o.own).filter((k): k is string => typeof k === "string" && k.length <= 40),
    drop: list(o.drop).filter(time).map(Math.round),
    cuts: joined(list(o.cuts).filter((c): c is Span => Array.isArray(c) && c.length === 2 && time(c[0]) && time(c[1]) && c[1] > c[0]).map(([a, b]): Span => [Math.round(a), Math.round(b)])),
    room: typeof o.room === "string" && o.room in ROOMS ? (o.room as Room) : "light",
  };
  return Object.fromEntries(Object.entries(plan).filter(([k, x]) => k === "room" || (Array.isArray(x) ? x.length : Object.keys(x as object).length))) as MontagePlan;
}

/** Levels kept as one short string (one character each) and read back. */
export const packLevels = (levels: number[]) => levels.map((d) => String.fromCharCode(48 + clamp(Math.round(-d), 0, 99))).join("");
export const unpackLevels = (s: unknown): number[] => (typeof s === "string" ? Array.from(s, (c) => 48 - c.charCodeAt(0)) : []);
