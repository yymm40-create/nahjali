// «ستوديو الأنمي» · «🎚️ مونتاج الصوت» → «حيدرة كت»: an episode's audio montage laid on its timeline the way the owner lays his
// series: the dialogue on its own tracks (a second one where two speak over each other), the places' sound with no
// speech under it on another, and the pictures' track muted by its switch. The person's own clips are never changed, and
// laying it again replaces only what was laid before. Pure.

import { clipEnd, clipLength, DEFAULT_TRANSFORM, LIMITS, newId, timelineTime, trackEnd, type Clip, type SoundFx, type Timeline, type Track } from "./model";

/** One part of a line's voice: what it plays of its file, and where it starts in its take (ms). */
export interface LaidVoice {
  assetId: string;
  from: number;
  to: number;
  at: number;
  gain: number;
  speed: number;
  /** one of TRACK_COLORS: its speaker's */
  label?: string;
  /** how long its file goes on silent after `to` (ms): the place's echo rings over it when nobody speaks next */
  ring?: number;
}
export interface LaidTake {
  /** its sound with no dialogue in it, as long as the take; null: its own sound as it was made */
  ambienceId: string | null;
  /** nothing is heard in it at all */
  silent?: boolean;
  /** how long its sound is (ms): a video a little shorter than it was asked for ends its sound with it */
  lengthMs?: number;
  voices: LaidVoice[];
  /** the place's echo on its voices */
  room: SoundFx | null;
}

/** The ids of the tracks made here begin with this (the next run finds them by it). */
export const SOUND_TRACKS = "asnd";
export const isSoundTrack = (t: Pick<Track, "id">) => t.id.startsWith(SOUND_TRACKS);

/** A voice may finish its sentence over the next shot, this long at most (ms). */
const SPILL_MS = 700;
/** One place's sound passes to another's this gently (ms), so a cut between two takes is not heard as a click. */
const EDGE_MS = 60;
/** A voice whose first moment was cut off with the picture starts with the shot when this little is missing (ms). */
const LATE_MS = 250;
const ROWS = 4;
const NAMES = ["حوار ١", "حوار ٢", "حوار ٣", "حوار ٤"];

const soundClip = (o: Pick<Clip, "assetId" | "start" | "in" | "out"> & Partial<Clip>): Clip => ({
  id: newId("c"), seq: null, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, keys: [], crop: null, blend: "normal", key: null, color: null, grades: [],
  transition: null, fadeIn: 0, fadeOut: 0, shape: "rect", words: [], bg: null, own: false, sound: null, anim: null, fx: [], fix: null, ...o,
});

/** `b` begins on the timeline and in its file where `a` ends. */
const playsOn = (a: Clip, b: Clip) => a.assetId === b.assetId && Math.abs(clipEnd(a) - b.start) <= 2 && Math.abs(a.out - b.in) <= 2;
/** …and nothing about their sound differs, so the two are one. */
const plainAfter = (a: Clip, b: Clip) => playsOn(a, b) && !a.ramp && !b.ramp && a.speed === b.speed && a.volume === b.volume && !a.fadeOut && !b.fadeIn && JSON.stringify(a.sound) === JSON.stringify(b.sound);

export interface SoundLaid {
  timeline: Timeline;
  /** how many parts of voices are on it, and how many had no picture to be under (their moment was cut from the edit) */
  voices: number;
  left: number;
}

/**
 * The timeline with the takes' sound on it. `takes`: by their video's file in the library; `heard`: whether a file has
 * sound (the other clips of a track that goes silent keep theirs, on the ambience's track).
 */
export function laySound(from: Timeline, takes: Map<string, LaidTake>, heard: (assetId: string) => boolean): SoundLaid | null {
  const t = structuredClone(from);
  const before = new Map(t.tracks.filter(isSoundTrack).map((x) => [x.id, x]));
  t.tracks = t.tracks.filter((x) => !isSoundTrack(x));
  // (not the tracks that only keep a source out of sight: a camera's original, «التعديل الذكي»'s continuity)
  const pictures = t.tracks.filter((x) => x.kind === "video" && !x.off && !x.angles && x.role !== "cont" && x.clips.some((c) => !c.off && c.assetId && takes.has(c.assetId)));
  if (!pictures.length) return null;

  const beds: Clip[] = [];
  const said: Clip[] = [];
  const rings = new Map<string, number>();
  let left = 0;
  for (const track of pictures) {
    // a track the person muted before any of this: what else is on it stays silent
    const silent = track.muted && !before.size;
    const clips = track.clips.filter((c) => !c.off);
    for (const c of clips) {
      if (!c.assetId || c.volume <= 0) continue;
      const take = takes.get(c.assetId);
      const sound = take ? (take.silent ? null : take.ambienceId ?? c.assetId) : !silent && heard(c.assetId) ? c.assetId : null;
      const out = Math.min(c.out, take?.lengthMs ?? Infinity);
      if (!sound || out - c.in < LIMITS.minClipMs) continue;
      const it = soundClip({ assetId: sound, start: c.start, in: c.in, out, speed: c.speed, ...(c.ramp ? { ramp: c.ramp } : {}), volume: c.volume, fadeIn: c.fadeIn, fadeOut: c.fadeOut, sound: c.sound });
      // pieces that play on from each other are one piece of the place's sound
      const prev = beds.at(-1);
      if (prev && plainAfter(prev, it)) Object.assign(prev, { out: it.out, fadeOut: it.fadeOut });
      else beds.push(it);
    }

    // pieces of one take that play on from each other are one run of it: a voice crosses the cuts between them
    const runs: Clip[][] = [];
    for (const c of clips) {
      const last = runs.at(-1)?.at(-1);
      if (last && playsOn(last, c)) runs.at(-1)!.push(c);
      else runs.push([c]);
    }
    const end = trackEnd(track);
    for (const [id, take] of takes) {
      const its = runs.filter((r) => r[0].assetId === id);
      if (!its.length) continue;
      for (const v of take.voices) {
        let put = false;
        for (const run of its) {
          const [first, last] = [run[0], run[run.length - 1]];
          const [opens, closes] = [first.start, clipEnd(last)];
          let { from: a, to: b } = v;
          let start: number;
          const on = run.find((c) => v.at >= c.in && v.at < c.out);
          if (on) start = Math.round(timelineTime(on, v.at));
          else if (v.at < first.in && v.at + (b - a) / v.speed > first.in) {
            start = opens;
            const lost = first.in - v.at;
            if (lost > LATE_MS) a += Math.round(lost * v.speed);
          } else continue;
          // over the next shot, unless the take itself goes on somewhere else (the voice goes on there) or nothing follows
          const goesOn = its.some((r) => r !== run && Math.abs(r[0].in - last.out) < 50);
          const room = Math.min(goesOn ? closes : closes + SPILL_MS, end);
          const cut = start + (b - a) / v.speed > room + 1;
          if (cut) b = a + Math.floor((room - start) * v.speed);
          // what is left says nothing any more
          const long = (b - a) / v.speed;
          if (long < 60 || (b - a < 0.35 * (v.to - v.from) && long < 400)) continue;
          const clip = soundClip({ assetId: v.assetId, start, in: a, out: Math.max(b, a + LIMITS.minClipMs), speed: v.speed, volume: v.gain, fadeIn: 8, fadeOut: cut ? 120 : 40, sound: take.room, ...(v.label ? { label: v.label } : {}) });
          said.push(clip);
          if (take.room && v.ring && !cut) rings.set(clip.id, Math.min(v.ring / v.speed, room - clipEnd(clip)));
          put = true;
        }
        if (!put) left++;
      }
    }
    track.muted = true;
  }

  // (a piece whose own neighbour goes on from it keeps its edge as it is)
  const bed = beds.sort((a, b) => a.start - b.start);
  const edge = (c: Clip, on: boolean, fade: number) => (on ? fade : Math.max(fade, Math.min(EDGE_MS, Math.floor(clipLength(c) / 4))));
  bed.forEach((c, i) => {
    c.fadeIn = edge(c, !!bed[i - 1] && playsOn(bed[i - 1], c), c.fadeIn);
    c.fadeOut = edge(c, !!bed[i + 1] && playsOn(c, bed[i + 1]), c.fadeOut);
  });

  // two who speak over each other go on two tracks; a voice's last breath gives way to the next one
  const rows: Clip[][] = [];
  for (const c of said.sort((x, y) => x.start - y.start)) {
    const free = (r: Clip[], by = 0) => clipEnd(r[r.length - 1]) - by <= c.start;
    let row = rows.find((r) => free(r)) ?? rows.find((r) => free(r, 70) && clipLength(r[r.length - 1]) > LIMITS.minClipMs + 80);
    if (!row && rows.length < ROWS) rows.push((row = []));
    row ??= rows.reduce((x, y) => (clipEnd(x[x.length - 1]) <= clipEnd(y[y.length - 1]) ? x : y));
    const prev = row.at(-1);
    if (prev && clipEnd(prev) > c.start) prev.out = Math.max(prev.in + LIMITS.minClipMs, prev.in + Math.floor((c.start - prev.start) * prev.speed));
    row.push(c);
  }
  for (const r of rows) {
    r.forEach((c, i) => {
      const free = Math.min(rings.get(c.id) ?? 0, (r[i + 1]?.start ?? Infinity) - clipEnd(c));
      if (free < 60) return;
      c.out += Math.floor(free * c.speed);
      c.fadeOut = Math.min(250, Math.round(free));
    });
  }

  const track = (key: string, name: string, clips: Clip[], extra: Partial<Track> = {}): Track => {
    const id = `${SOUND_TRACKS}-${key}`;
    const old = before.get(id);
    // what the person set on the track itself (its name, muted, solo, its folder) stays
    return { muted: false, hidden: false, locked: false, duck: false, name, ...extra, ...(old ? { ...old, clips: [] } : {}), id, kind: "audio", clips };
  };
  const made = rows.map((r, i) => track(`v${i + 1}`, NAMES[i], r));
  if (bed.length) made.push(track("bed", "أجواء بدون كلام", bed, { bed: true }));
  if (t.tracks.length + made.length > LIMITS.tracks) return null;
  // the sound tracks stand together: the dialogue, the place, then what the person laid (effects, music)
  const at = t.tracks.findIndex((x) => x.kind === "audio");
  t.tracks.splice(at < 0 ? t.tracks.length : at, 0, ...made);
  return { timeline: t, voices: said.length, left };
}
