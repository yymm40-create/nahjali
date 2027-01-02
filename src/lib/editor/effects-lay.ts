// «مؤثرات حيدرة» on the timeline: each sound a clip of its own on the track «مؤثرات حيدرة», its blow on the instant it
// belongs to. The video clip and its sound are never changed. Times are found through the clip's own source, so a clip
// trimmed, moved or given another speed while the sounds were being made still gets them in their right places. Pure.

import { FX, FX_TRACK_NAME, type FxMoment } from "@config/jawad/haidara-effects";
import { onItsMoment } from "@/lib/jawad/effects/moments";
import { clipEnd, clipLength, DEFAULT_TRANSFORM, findClip, LIMITS, newId, type Clip, type Timeline, type Track } from "./model";
import { rampSource, rampTimeline } from "./ramp";

/** What a library file made here says about itself: whose clip it is for, and where its sound begins and lands (ms). */
export interface FxMark {
  clip: string;
  kind: FxMoment["kind"];
  in: number;
  blow: number;
}
/** A made sound ready to be laid: its moment in the video clip's own file (ms). */
export interface MadeEffect {
  assetId: string;
  src: number;
  /** a place's sound: until this instant of the file */
  srcUntil?: number;
  volume: number;
  lengthMs: number;
  mark: FxMark;
}

export const FX_TRACKS = "hfx";
export const isFxTrack = (t: Pick<Track, "id">) => t.id.startsWith(FX_TRACKS);
/** Tracks of effects at most; past them a sound gives way to the next one. */
const ROWS = 6;
/** A sound may ring this long after its clip ends (ms). */
const RING_MS = 300;

/** The instant `at` (ms from the start of the clip as it is now) in the clip's own file. */
export const sourceOf = (clip: Clip, at: number) => rampSource(clip, clip.start + at);

/** The piece that plays this instant of the file now: the clip itself, or a part it was split into. */
function pieceAt(t: Timeline, clipId: string, assetId: string | null, src: number): Clip | null {
  const holds = (c: Clip) => !c.off && src >= c.in - 1 && src < c.out;
  const f = findClip(t, clipId);
  if (f && holds(f.clip)) return f.clip;
  const track = f?.track;
  return track?.clips.find((c) => c.assetId === assetId && holds(c)) ?? null;
}

const soundClip = (o: Pick<Clip, "assetId" | "start" | "in" | "out" | "volume"> & Partial<Clip>): Clip => ({
  id: newId("c"), seq: null, speed: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, keys: [], crop: null, blend: "normal", key: null, color: null, grades: [],
  transition: null, fadeIn: 0, fadeOut: 40, shape: "rect", words: [], bg: null, own: false, sound: null, anim: null, fx: [], fix: null, ...o,
});

/** Puts `c` on the first effects track with room; past the last one it is cut where the next sound begins. */
function put(t: Timeline, c: Clip): boolean {
  const ours = () => t.tracks.filter((x) => x.kind === "audio" && isFxTrack(x) && !x.locked);
  const fits = (x: Track) => x.clips.every((o) => clipEnd(o) <= c.start || o.start >= clipEnd(c));
  let track = ours().find(fits);
  if (!track && ours().length < ROWS && t.tracks.length < LIMITS.tracks) {
    const n = t.tracks.filter(isFxTrack).length + 1;
    track = { id: newId(`${FX_TRACKS}-`), kind: "audio", name: n === 1 ? FX_TRACK_NAME : `${FX_TRACK_NAME} ${n}`, muted: false, hidden: false, locked: false, duck: false, clips: [] };
    t.tracks.push(track);
  }
  if (!track) {
    track = ours().find((x) => x.clips.every((o) => clipEnd(o) <= c.start || o.start > c.start + LIMITS.minClipMs));
    if (!track) return false;
    const next = Math.min(...track.clips.filter((o) => o.start > c.start).map((o) => o.start));
    c.out = Math.min(c.out, c.in + (next - c.start));
  }
  track.clips = [...track.clips, c].sort((a, b) => a.start - b.start);
  return true;
}

/**
 * The timeline with the sounds of `clipId` on it. `replace`: the files laid for this clip before (their clips leave
 * first, so pressing again never doubles a sound). `laid`: how many moments got theirs.
 */
export function layEffects(from: Timeline, clipId: string, assetId: string | null, made: MadeEffect[], replace: Set<string>): { timeline: Timeline; laid: number } {
  const t = structuredClone(from);
  // (only those over the clip as it is now: a part split from it keeps its own)
  const own = findClip(t, clipId)?.clip;
  const over = (c: Clip) => !!own && c.start < clipEnd(own) && clipEnd(c) > own.start;
  for (const x of t.tracks) if (isFxTrack(x) && !x.locked) x.clips = x.clips.filter((c) => !c.assetId || !replace.has(c.assetId) || !over(c));
  let laid = 0;
  for (const m of [...made].sort((a, b) => a.src - b.src)) {
    const piece = pieceAt(t, clipId, assetId, m.src);
    if (!piece) continue;
    const end = clipEnd(piece);
    const at = Math.round(rampTimeline(piece, m.src));
    if (m.mark.kind === "place") {
      const until = Math.round(Math.min(end, m.srcUntil === undefined || m.srcUntil >= piece.out ? end : rampTimeline(piece, m.srcUntil)));
      let some = false;
      // (made to go round: laid again after itself as long as the place is seen)
      for (let s = at; until - s >= LIMITS.minClipMs; s += m.lengthMs) {
        const last = s + m.lengthMs >= until;
        some = put(t, soundClip({ assetId: m.assetId, start: s, in: 0, out: Math.min(m.lengthMs, until - s), volume: m.volume, fadeIn: s === at ? 250 : 0, fadeOut: last ? 300 : 0 })) || some;
      }
      if (some) laid++;
      continue;
    }
    const on = onItsMoment({ at, kind: m.mark.kind }, m.mark);
    const out = Math.min(m.lengthMs, on.in + (end + RING_MS - on.start));
    if (out - on.in < LIMITS.minClipMs) continue;
    if (put(t, soundClip({ assetId: m.assetId, start: on.start, in: on.in, out, volume: m.volume, fadeOut: out < m.lengthMs ? 120 : 40 }))) laid++;
  }
  t.tracks = t.tracks.filter((x) => !isFxTrack(x) || x.clips.length || from.tracks.some((o) => o.id === x.id && !o.clips.length));
  return { timeline: t, laid };
}

/** One effect made again: every clip of the old file plays the new one, its blow on the same instant, as loud as it was set. */
export function swapEffect(from: Timeline, old: { assetId: string; mark: FxMark }, now: { assetId: string; mark: FxMark; lengthMs: number }): { timeline: Timeline; swapped: number } {
  const t = structuredClone(from);
  let swapped = 0;
  for (const track of t.tracks) {
    if (track.locked) continue;
    track.clips.forEach((c, i) => {
      if (c.assetId !== old.assetId) return;
      swapped++;
      c.assetId = now.assetId;
      if (now.mark.kind === "place") return void (c.out = Math.min(c.out, now.lengthMs));
      const speed = c.speed || 1;
      const hit = now.mark.kind === "hit";
      const contact = hit ? c.start + (old.mark.blow - c.in) / speed : c.start;
      const lead = hit ? (now.mark.blow - now.mark.in) / speed : 0;
      const floor = i ? clipEnd(track.clips[i - 1]) : 0;
      const start = Math.round(Math.max(floor, contact - lead));
      c.in = Math.round(now.mark.in + Math.max(0, start - (contact - lead)) * speed);
      c.start = start;
      const next = track.clips[i + 1]?.start ?? Infinity;
      c.out = Math.max(c.in + LIMITS.minClipMs, Math.round(Math.min(now.lengthMs, c.in + (next - start) * speed)));
    });
  }
  return { timeline: t, swapped };
}

/** How long the clip plays on the timeline, and whether it can be given effects at all (a word when it cannot). */
export function fxReady(clip: Clip | null | undefined): "short" | "long" | null {
  const ms = clip ? clipLength(clip) : 0;
  return ms < FX.minMs ? "short" : ms > FX.maxMs ? "long" : null;
}
