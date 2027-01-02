// «حيدرة كت» — every change to a timeline is one of these commands: the buttons, the keyboard, Claude (phase 5)
// and plugins all send the same JSON, so whatever one can do, the others can too, and each is checked the same way.
// Pure: `apply` never changes the timeline it gets.

import { FX_TEXT, FX_TRACK_NAME } from "@config/jawad/haidara-effects";
import { layEffects, swapEffect, type FxMark, type MadeEffect } from "./effects-lay";
import { isMotionKind, motionLabel, MOTION_KINDS, MOTION_MS, newMotion, readMotion, type MotionEl, type MotionKind } from "./motion-elements";
import { applyLook, LOOKS, MAX_LAYERS, NEUTRAL_GRADE, readGrade, readGrades, type Grade } from "./grade";
import { cutTimed, isFlat, rampArea, rampName, readRamp, type Ramp, type RampPresetId } from "./ramp";
import { angleSpan, MULTICAM } from "./multicam";
import { packLanes } from "./pack-tracks";
import {
  allTracks,
  clipEnd,
  clipLength,
  DEFAULT_TEXT,
  DEFAULT_TRANSFORM,
  findClip,
  formatTime,
  LIMITS,
  mainTrack,
  newId,
  pack,
  readTimeline,
  RATIOS,
  sourceTime,
  timelineTime,
  STILL_MS,
  COLOR_PRESETS,
  NEUTRAL_COLOR,
  TRANSITION_MS,
  TRANSITIONS,
  transformAt,
  type AssetInfo,
  type Clip,
  type ColorGrade,
  type Ratio,
  type TextStyle,
  type Timeline,
  type Track,
  type TrackFolder,
  type TrackKind,
  type Sequence,
  seqLength,
  MAX_FOLDERS,
  MAX_SEQS,
  FIRST_SEQ,
  type Transform,
  type TransitionKind,
  type Backdrop,
  type SoundFx,
  type Anim,
  type ClipFx,
  readAnim,
  readFx,
  TRACK_COLORS,
  NO_SOUND_FX,
  NO_CROP,
  fitCrop,
  BLEND_MODES,
  NEW_KEY,
  readKey,
  type BlendMode,
  type Keyer,
  type Crop,
  readSound,
  DEFAULT_BACKDROP,
  readBackdrop,
  type Word,
  type Key,
  type CaptionStyle,
  CAPTION_STYLES,
  FIX_TRACK,
  readFix,
  type Fix,
  type TrackRole,
} from "./model";

export type ClipPatch = Partial<Pick<Clip, "volume" | "fit" | "speed" | "fadeIn" | "fadeOut" | "shape" | "own">> & {
  /** a red piece's note, kind of edit and job (merged) */
  fix?: Partial<Fix>;
  transform?: Partial<Transform>;
  text?: Partial<TextStyle>;
  /** null = back to the original colours */
  color?: Partial<ColorGrade> | null;
  /** «القص» (crop): how much of each side is hidden, 0…0.95 (two opposite sides never meet); null = the whole picture */
  crop?: Partial<Crop> | null;
  /** «الشفافية»: the blend mode */
  blend?: BlendMode;
  /** «الكي»: merged over the clip's key (a new one starts from a green screen); null = none */
  key?: Partial<Keyer> | null;
  /** «التلوين»: merged over one layer (`layer`, default the first; wheels, curves and the film parts field by field; a new `look` applied); null = no grading */
  grade?: (Partial<Grade> & { layer?: number }) | null;
  /** the layers all at once (add, remove, reorder) */
  grades?: Grade[];
  /** null = a plain cut */
  transition?: { kind: TransitionKind; ms?: number } | null;
  /** null = the whole picture as filmed */
  bg?: Partial<Backdrop> | null;
  /** null = the sound as recorded */
  sound?: Partial<SoundFx> | null;
  /** null = no entrance or exit */
  anim?: Partial<Anim> | null;
  /** the clip's effects, all of them (replaces the list; [] = none) */
  fx?: ClipFx[];
  /** «مسار الموشن»: merged over the element (motion clips only); `colors: null` = back to the theme's */
  motion?: Partial<MotionEl>;
  /**
   * «منحنى السرعة»: a ready curve's id or the curve's points ({u: 0–1 along the clip, s: speed}); null = back to one
   * speed (the curve's average, so the length stays). Media clips only. A plain `speed` in the same patch is ignored.
   */
  ramp?: RampPresetId | Ramp | null;
};

/** What every new clip starts with (besides its media and timing). */
const CLIP_DEFAULTS = { keys: [], seq: null as string | null, crop: null, blend: "normal" as BlendMode, key: null as Keyer | null, color: null, grades: [] as Grade[], transition: null, fadeIn: 0, fadeOut: 0, shape: "rect" as const, words: [], bg: null, own: false, sound: null, anim: null, fx: [] as ClipFx[], fix: null };

export type Command =
  /** `trackId: "new"` puts it on a new track of its kind */
  | { type: "add_clip"; assetId: string; trackId?: string; at?: number }
  /** puts a generated continuation directly before/after an existing clip and ripples later clips */
  | { type: "insert_adjacent"; assetId: string; clipId: string; edge: "start" | "end" }
  /** another timeline of the project put into the open one as one clip («Nest» of an existing sequence) */
  | { type: "place_seq"; id: string; trackId?: string; at?: number }
  /** a video's sound on its own sound track, in step with it (the video goes quiet) */
  | { type: "extract_audio"; clipId: string }
  | { type: "add_text"; at: number; body?: string; duration?: number }
  /** «مسار الموشن»: a motion element at `at` on the motion track (made when missing) */
  | { type: "add_motion"; kind: MotionKind; at: number; duration?: number; motion?: Partial<MotionEl> }
  /**
   * «ورا الشخص»: a text or motion clip goes behind the person — the video under it is copied, for the clip's own
   * seconds, onto a picture track right above it with its background taken off, so the person stands in front.
   */
  | { type: "behind_person"; clipId: string }
  /** «لفّه حول الشخص»: a ribbon split in two — its far half behind the person's cut-out, its near half in front */
  | { type: "wrap_ribbon"; clipId: string }
  /** `trackId: "new"` puts it on a new track of its kind (above the pictures, or a new sound track) */
  | { type: "move_clip"; clipId: string; trackId: string; start: number }
  /** a copy of the clip put where it is dropped (⌘/Ctrl/Alt + drag); the clip itself stays */
  | { type: "copy_clip"; clipId: string; trackId: string; start: number }
  /** moves one edge of a clip to timeline time `to` */
  | { type: "trim_clip"; clipId: string; edge: "start" | "end"; to: number }
  /** cuts the given clips (or every clip under `at` on unlocked tracks) in two at `at` */
  | { type: "split"; at: number; clipIds?: string[] }
  /** ripple: what came after moves back to fill the gap; lift: the gap stays */
  | { type: "delete"; clipIds: string[]; ripple: boolean }
  | { type: "duplicate"; clipId: string }
  /** copied clips back at `at` (their spacing kept), each on its own track when it is still there, else one of its kind */
  | { type: "paste_clips"; clips: { clip: Clip; trackId: string }[]; at: number }
  | { type: "update_clip"; clipId: string; patch: ClipPatch }
  /** `role`: the red track of pieces to fix, or the green one of what was made («التعديل الذكي») */
  | { type: "add_track"; kind: TrackKind; role?: TrackRole }
  | { type: "update_track"; trackId: string; patch: Partial<Pick<Track, "muted" | "hidden" | "locked" | "name" | "duck" | "color" | "solo" | "off">> }
  /** a motion point at timeline time `at` with this look (one already there is replaced) */
  | { type: "set_key"; clipId: string; at: number; transform: Partial<Transform> }
  | { type: "remove_key"; clipId: string; at: number }
  | { type: "clear_keys"; clipId: string }
  /**
   * «اتبع الوجه»: the clip's motion points all at once (source ms, each a full look), replacing the ones it had — the
   * camera path worked out in the browser; the person moves any of them afterwards like any motion point
   */
  | { type: "set_keys"; clipId: string; keys: Key[]; label?: string }
  /** beat marks the cuts snap to: `add` (merged) or `replace`; `clear` removes them all */
  | { type: "set_markers"; markers: number[]; mode: "add" | "replace" | "clear" }
  /** «تسلسلات»: a new empty timeline (same size and frame rate) opened; open, rename, copy or delete one */
  | { type: "seq_new"; name?: string }
  | { type: "seq_open"; id: string }
  | { type: "seq_rename"; id: string; name: string }
  | { type: "seq_duplicate"; id: string }
  | { type: "seq_delete"; id: string }
  /** «Nest»: the clips moved into a new timeline, which takes their place here as one clip */
  | { type: "nest"; clipIds: string[]; name?: string }
  /** a caption track: one text clip per phrase (words timed from each clip's start), in one look */
  | { type: "add_captions"; items: { start: number; end: number; body: string; words?: Word[] }[]; style: CaptionStyle; name?: string }
  /** one look for every text clip of a track (re-styling captions); captions set apart («own») keep theirs unless `all` */
  | { type: "style_track"; trackId: string; text: Partial<TextStyle>; y?: number; all?: boolean }
  /** the same transition at every cut of a track */
  | { type: "transition_all"; trackId?: string; kind: TransitionKind | null; ms?: number }
  | { type: "remove_track"; trackId: string }
  /** the same switch on several tracks at once (⌥ on a track's eye, speaker or lock; a folder's own switches) */
  | { type: "update_tracks"; trackIds: string[]; patch: Partial<Pick<Track, "muted" | "hidden" | "locked" | "solo" | "off">> }
  /** «مجلد مسارات»: these tracks into a new folder (`name`) or an existing one (`folderId`); `folderId: null` takes them out */
  | { type: "folder_tracks"; trackIds: string[]; name?: string; folderId?: string | null }
  | { type: "update_folder"; folderId: string; patch: Partial<Pick<TrackFolder, "name" | "closed">> }
  /** the folder goes, its tracks stay */
  | { type: "remove_folder"; folderId: string }
  /** several clips moved in one step, each to its own track and moment (a selection dragged across tracks) */
  | { type: "move_clips"; moves: { clipId: string; trackId: string; start: number }[] }
  | { type: "set_ratio"; ratio: Ratio }
  | { type: "set_background"; color: string }
  | { type: "set_magnetic"; on: boolean }
  /** «بدون مسار رئيسي» (`on: false`): every picture track like the others; `on: true` brings the main track back */
  | { type: "set_main_track"; on: boolean }
  /** «H» / «S» on clips, or their colour mark (`label: null` takes it off) */
  | { type: "mark_clips"; clipIds: string[]; patch: { off?: boolean; solo?: boolean; label?: string | null } }
  /** «لمّ المسارات»: the clips of the picture (or sound) tracks into the fewest tracks; the film stays the same */
  | { type: "pack_tracks"; kind: "video" | "audio" }
  /** «مغناطيس كل المسارات»: a delete cuts the same seconds out of every track and closes them (needs the magnet on) */
  | { type: "set_magnet_all"; on: boolean }
  /** puts the main track's clips one after another from 0 (used by «ركّب النسخة الأولى» too) */
  | { type: "close_gaps"; trackId?: string }
  /**
   * Cuts timeline spans out of every track at once and closes them (silences, a part to drop, «خلّه ٣٠ ثانية»):
   * picture and sound stay in sync, and no clip id needs to be known.
   */
  | { type: "remove_ranges"; ranges: [number, number][] }
  /** «التعديل الذكي»: a piece lifted straight up onto the red track, in the very same place (to be made again) */
  | { type: "lift_fix"; clipId: string }
  /**
   * «التعديل الذكي»: what was made for a red piece, on the green track at the same place and of the same length.
   * `offset` is where in the new video the piece's own first moment is (ms).
   */
  | { type: "place_fixed"; clipId: string; assetId: string; offset: number }
  /** «رفع الدقة»: every clip of a file now plays its upscaled copy (same length, same moments) */
  | { type: "swap_asset"; from: string; to: string }
  /** «مؤثرات حيدرة»: the sounds made for a video clip, each on its moment (`replace`: the files laid for it before) */
  | { type: "lay_effects"; clipId: string; assetId: string | null; made: MadeEffect[]; replace: string[] }
  /** one of them made again: the new take in the old one's place */
  | { type: "swap_effect"; old: { assetId: string; mark: FxMark }; now: { assetId: string; mark: FxMark; lengthMs: number } }
  /** «التعديل الذكي»: a copy of a clip on the yellow track (continuity reference for the red piece next to it) */
  | { type: "copy_cont"; clipId: string }
  /**
   * «ضبط التوقيت»: the times of every clip moved by a map of [old, new] pairs (increasing, linear between them; before
   * the first and after the last only shifted). Texts and pictures stretch or shrink with it; sounds and videos keep
   * their length and only start at the new moment. Used to fit a motion piece to the real length of its narration.
   */
  | { type: "retime"; map: [number, number][] }
  /**
   * «بدّل الكاميرات تلقائياً»: the synced cameras (`cams`, their clip ids) cut by `shots` (camera index, timeline from/to)
   * into ordinary clips on one track; each camera's original goes to an «angles» track of its own, hidden and quiet
   * (the source of «بدّل الزاوية»). `sound`: "follow" = each cut keeps its camera's sound, a camera's index = that
   * camera's sound all along, "keep" = the sound tracks already there carry it. Run again on the same cameras, the old
   * cuts are replaced.
   */
  | { type: "multicam"; cams: string[]; shots: { cam: number; from: number; to: number }[]; wide?: number | null; sound?: "follow" | "keep" | number }
  /** «بدّل الزاوية»: a cut shows the same moment from another synced camera (`cam`: that camera's original clip id) */
  | { type: "multicam_angle"; clipId: string; cam: string }
  /**
   * «شبكة الكاميرات»: from `at`, the film shows this camera (`cam`: a video clip that covers that moment). The cut goes
   * on the «المونتاج» track — over every camera, made the first time — and lasts until the camera's clip ends or the
   * next cut begins. The cameras themselves stay where they are, untouched, and no sound changes.
   */
  | { type: "multicam_cut"; cam: string; at: number }
  /**
   * «تقطيع ذكي»: the cuts of «المونتاج» between `from` and `to` replaced by these shots (each a camera's clip id and
   * the stretch it shows, inside that clip). What was cut outside the stretch stays.
   */
  | { type: "multicam_plan"; from: number; to: number; shots: { cam: string; from: number; to: number }[] }
  /** a track one place up or down among the tracks of its kind (pictures: over or under its neighbour) */
  | { type: "move_track"; trackId: string; dir: "up" | "down" }
  /**
   * «قوالب المونتاج»: the open timeline becomes a ready template filled with the person's files (built by
   * lib/editor/templates.ts); the project's other timelines stay. Put {"type":"seq_new"} before it to keep what is there.
   */
  | { type: "use_template"; name: string; timeline: Timeline };

export class CommandError extends Error {}

export interface Applied {
  timeline: Timeline;
  /** a short Arabic name for the history list («قص عند ٠:٠٣») */
  label: string;
  /** clips to select afterwards */
  select?: string[];
  /** several commands as one change: each one's name, in order («سجل التغييرات» lists them under حيدرا ماكس's turn) */
  steps?: string[];
}

const fail = (m: string): never => {
  throw new CommandError(m);
};

const KIND_TRACK = { video: "video", image: "video", audio: "audio" } as const;
const TRACK_NAME: Record<TrackKind, string> = { video: "فوق الرئيسي", audio: "صوت", text: "نص" };

const clipKind = (c: Clip, assets: Map<string, AssetInfo>): "video" | "image" | "audio" | "text" =>
  c.text ? "text" : (assets.get(c.assetId ?? "")?.kind ?? "video");
const trackFor = (c: Clip, assets: Map<string, AssetInfo>): TrackKind => {
  const k = clipKind(c, assets);
  return k === "text" ? "text" : KIND_TRACK[k];
};
/** The longest a clip may run (its source, at its speed); stills and text have no end. */
let nestLength: (id: string) => number = () => 0;
const sourceMax = (c: Clip, assets: Map<string, AssetInfo>) => {
  if (c.seq) return nestLength(c.seq) || Infinity;
  const a = c.assetId ? assets.get(c.assetId) : null;
  return a && a.kind !== "image" && a.durationMs ? a.durationMs : Infinity;
};
const isStill = (c: Clip, assets: Map<string, AssetInfo>) => c.text != null || assets.get(c.assetId ?? "")?.kind === "image";

/** A clip's source part, speed and speed curve as one piece of a cut (a flat part has no curve). */
const timedFields = (t: ReturnType<typeof cutTimed>): Pick<Clip, "in" | "out" | "speed" | "ramp"> => ({ in: t.in, out: t.out, speed: t.speed, ramp: t.ramp ?? undefined });
function setTimed(c: Clip, t: ReturnType<typeof cutTimed>) {
  c.in = t.in;
  c.out = t.out;
  c.speed = t.speed;
  if (t.ramp) c.ramp = t.ramp;
  else delete c.ramp;
}

function editable(t: Timeline, trackId: string) {
  // a track, or the track of a clip (a clip just made, as "$N": the next picture goes on the same track as it)
  const track = t.tracks.find((x) => x.id === trackId) ?? findClip(t, trackId)?.track ?? fail("ما لقينا هذا المسار.");
  if (track.locked) fail(`المسار «${track.name}» مقفول؛ افتح القفل أول.`);
  return track;
}
function owned(t: Timeline, clipId: string) {
  const f = findClip(t, clipId) ?? fail("ما لقينا هذا المقطع.");
  if (f.track.locked) fail(`المسار «${f.track.name}» مقفول؛ افتح القفل أول.`);
  return f;
}
const magnet = (t: Timeline, track: Track) => t.magnetic && mainTrack(t)?.id === track.id;
/** After any change to a track: the main track packs (when magnetic), the others stay sorted. */
function tidy(t: Timeline, track: Track) {
  track.clips = magnet(t, track) ? pack(track.clips) : track.clips.sort((a, b) => a.start - b.start);
}

/**
 * Puts `c` on a free-placement track: if it lands inside a clip it moves to that clip's end, and clips after it are
 * pushed later just enough (nothing is ever covered or lost).
 */
function place(track: Track, c: Clip) {
  const others = track.clips.filter((x) => x.id !== c.id).sort((a, b) => a.start - b.start);
  c.start = Math.max(0, Math.round(c.start));
  for (const o of others) if (o.start < c.start && clipEnd(o) > c.start) c.start = clipEnd(o);
  let end = clipEnd(c);
  for (const o of others) {
    if (o.start < c.start) continue;
    if (o.start < end) o.start = end;
    end = Math.max(end, clipEnd(o));
  }
  track.clips = [...others, c].sort((a, b) => a.start - b.start);
}

/** Inserts `c` on the magnetic main track before the first clip whose middle is after `at`. */
function insertMain(track: Track, c: Clip, at: number) {
  const others = track.clips.filter((x) => x.id !== c.id).sort((a, b) => a.start - b.start);
  const i = others.findIndex((o) => o.start + clipLength(o) / 2 > at);
  others.splice(i < 0 ? others.length : i, 0, c);
  track.clips = pack(others, true);
}

/** The motion track with room at [at, at+len) (a new one above everything when none has room). */
function motionTrack(t: Timeline, at: number, len: number): Track {
  const have = t.tracks.find((x) => x.motion && !x.locked && free(x, at, at + len));
  if (have) return have;
  const track = newTrack(t, "text");
  Object.assign(track, { name: `موشن ${t.tracks.filter((x) => x.motion).length + 1}`, color: "#8b5cf6", motion: true });
  return track;
}
/** The motion track under all the pictures, for a background element (the first track drawn). */
function backgroundTrack(t: Timeline, at: number, len: number): Track {
  const first = t.tracks[0];
  if (first?.motion && !first.locked && free(first, at, at + len)) return first;
  const track = newTrack(t, "text");
  Object.assign(track, { name: "خلفية متحركة", color: "#8b5cf6", motion: true });
  t.tracks.splice(t.tracks.indexOf(track), 1);
  t.tracks.unshift(track);
  return track;
}
/** «ورا الشخص»: the picture track that holds the person cut out over the text. */
export const BEHIND_TRACK = "الشخص فوق الكتابة";
/** The «ورا الشخص» track above track `from` (−1 = any) whose cut-outs cover `s`–`e` fully, or −1. */
function behindAt(t: Timeline, from: number, s: number, e: number) {
  for (let i = Math.max(0, from + 1); i < t.tracks.length; i++) {
    const x = t.tracks[i];
    if (x.kind !== "video" || x.name !== BEHIND_TRACK || x.hidden) continue;
    let at = s;
    for (const c of [...x.clips].sort((a, b) => a.start - b.start)) if (c.bg && c.start <= at && clipEnd(c) > at) at = clipEnd(c);
    if (at >= e) return i;
  }
  return -1;
}
/** A text or motion clip goes only on a track of its own sort (a caption never lands on the motion track, nor back). */
const sameSort = (x: Track, c: Clip) => !!x.motion === !!c.motion;

function newTrack(t: Timeline, kind: TrackKind): Track {
  if (t.tracks.length >= LIMITS.tracks) fail("وصلت لأكثر عدد من المسارات.");
  const n = t.tracks.filter((x) => x.kind === kind).length + 1;
  // («بدون مسار رئيسي»: a picture track is just «فيديو N», there is no main one to be over)
  const track: Track = { id: newId("t"), kind, name: `${kind === "video" && t.noMain ? "فيديو" : TRACK_NAME[kind]} ${n}`, muted: false, hidden: false, locked: false, duck: false, clips: [] };
  // pictures go right above the other pictures (under the text); text and sound at the end
  if (kind === "video") {
    const last = t.tracks.map((x) => x.kind).lastIndexOf("video");
    t.tracks.splice(last + 1, 0, track);
  } else t.tracks.push(track);
  return track;
}

/** The red (to fix) or green (made) track, made when missing: green always right above red, both above the rest. */
function roleTrack(t: Timeline, role: TrackRole): Track {
  const have = t.tracks.find((x) => x.role === role);
  if (have) return have;
  const track = newTrack(t, "video");
  Object.assign(track, { name: FIX_TRACK[role].name, color: FIX_TRACK[role].color, role, ...(role === "cont" ? { hidden: true, muted: true } : {}) });
  const green = t.tracks.find((x) => x.role === "fixed");
  if (role === "fix" && green) {
    t.tracks = t.tracks.filter((x) => x !== track);
    t.tracks.splice(t.tracks.indexOf(green), 0, track);
  }
  return track;
}
/** The timeline without its list of timelines (what a parked timeline holds). */
const bare = (t: Timeline): Timeline => {
  const { seqs, ...rest } = t;
  void seqs;
  return structuredClone(rest);
};
/** The project's timelines; a project with one gets its first entry (the open one). */
const seqsOf = (t: Timeline): Sequence[] => (t.seqs?.length ? t.seqs : [{ id: FIRST_SEQ, name: "تسلسل 1", tl: null }]);
/** The list with the open timeline's content parked in its own place (before another one opens). */
const parked = (t: Timeline, seqs: Sequence[]): Sequence[] => seqs.map((x) => (x.tl ? x : { ...x, tl: bare(t) }));

/** «S» / «H» on a track: kept only while on (an untouched track stays as it was saved). */
function setFlag(track: Track, key: "solo" | "off", on: boolean) {
  if (on) track[key] = true;
  else delete track[key];
}

/** A folder with no track left in it goes. */
function dropEmptyFolders(t: Timeline) {
  const left = (t.folders ?? []).filter((f) => t.tracks.some((x) => x.folder === f.id));
  if (left.length) t.folders = left;
  else delete t.folders;
}

const FRESH_FIX: Fix = { note: "", mode: "parts", job: null, from: null, state: "draft", generatorId: null, settings: {} };

const free = (track: Track, from: number, to: number) => track.clips.every((c) => clipEnd(c) <= from || c.start >= to);
const countClips = (t: Timeline) => t.tracks.reduce((n, x) => n + x.clips.length, 0);

/** Applies one command; throws CommandError with an Arabic message when it can't. */
export function apply(timeline: Timeline, cmd: Command, assets: Map<string, AssetInfo>): Applied {
  const t = structuredClone(timeline);
  // a nested timeline's length bounds its clip, like a file's length does
  nestLength = (id) => seqLength(t, id);
  switch (cmd.type) {
    case "add_clip": {
      const a = assets.get(cmd.assetId) ?? fail("هذا الملف مو في مكتبة المشروع.");
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const kind = KIND_TRACK[a.kind];
      const len = a.kind === "image" ? STILL_MS : Math.max(LIMITS.minClipMs, a.durationMs ?? 5000);
      const c: Clip = { id: newId("c"), assetId: a.id, start: 0, in: 0, out: len, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, ...CLIP_DEFAULTS, keys: [] };
      let track = cmd.trackId === "new" ? newTrack(t, kind) : cmd.trackId ? editable(t, cmd.trackId) : null;
      if (track && track.kind !== kind) fail(kind === "audio" ? "الصوت يروح في مسار صوت." : "الصور والفيديو تروح في مسار صورة.");
      const main = mainTrack(t)!;
      if (!track) {
        if (kind === "video") track = main.locked ? newTrack(t, "video") : main;
        else {
          const at = cmd.at ?? 0;
          track = t.tracks.find((x) => x.kind === "audio" && !x.locked && free(x, at, at + len)) ?? newTrack(t, "audio");
        }
      }
      if (magnet(t, track)) insertMain(track, c, cmd.at ?? Infinity);
      else {
        c.start = cmd.at ?? (track === main ? track.clips.reduce((m, x) => Math.max(m, clipEnd(x)), 0) : 0);
        place(track, c);
      }
      return { timeline: t, label: a.kind === "audio" ? "أضفت صوتًا" : a.kind === "image" ? "أضفت صورة" : "أضفت مقطعًا", select: [c.id] };
    }

    case "insert_adjacent": {
      const a = assets.get(cmd.assetId) ?? fail("هذا الملف مو في مكتبة المشروع.");
      if (a.kind !== "video") fail("التمديد الذكي لازم يكون فيديو.");
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const found = findClip(t, cmd.clipId) ?? fail("المقطع الأصلي مو موجود.");
      if (found.track.kind !== "video" || found.track.locked) fail("افتح مسار الفيديو أولًا.");
      const len = Math.max(LIMITS.minClipMs, a.durationMs ?? 5000);
      const boundary = cmd.edge === "start" ? found.clip.start : clipEnd(found.clip);
      for (const clip of found.track.clips) {
        if (clip.start >= boundary) clip.start += len;
      }
      const c: Clip = { id: newId("c"), assetId: a.id, start: boundary, in: 0, out: len, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, ...CLIP_DEFAULTS, keys: [] };
      found.track.clips.push(c);
      found.track.clips.sort((x, y) => x.start - y.start);
      return { timeline: t, label: cmd.edge === "start" ? "مددت بداية المقطع" : "مددت نهاية المقطع", select: [c.id] };
    }

    case "place_seq": {
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const seqs = seqsOf(t);
      const from = seqs.find((x) => x.id === cmd.id) ?? fail("ما لقينا هذا التسلسل؛ خذ رقمه من قائمة «sequences».");
      const openId = seqs.find((x) => !x.tl)?.id ?? FIRST_SEQ;
      if (from.id === openId) fail("هذا هو التسلسل المفتوح نفسه؛ ما ينحط داخل نفسه.");
      // a loop is refused: the sequence must not (at any depth) already hold the open one
      const holds = (id: string, seen: Set<string>): boolean => {
        if (id === openId) return true;
        if (seen.has(id)) return false;
        seen.add(id);
        const x = seqs.find((s) => s.id === id);
        return !!x?.tl && x.tl.tracks.some((tr) => tr.clips.some((c) => c.seq && holds(c.seq, seen)));
      };
      if (from.tl && from.tl.tracks.some((tr) => tr.clips.some((c) => c.seq && holds(c.seq, new Set([from.id]))))) fail("هذا التسلسل يحتوي التسلسل المفتوح؛ دمجه يسوي حلقة.");
      const len = Math.max(LIMITS.minClipMs, seqLength(t, from.id) || 0);
      if (len <= LIMITS.minClipMs && !(from.tl && from.tl.tracks.some((tr) => tr.clips.length))) fail(`«${from.name}» فاضي؛ ما فيه شي ينحط.`);
      const c: Clip = { id: newId("c"), assetId: null, start: 0, in: 0, out: len, speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, ...CLIP_DEFAULTS, seq: from.id, keys: [] };
      const main = mainTrack(t)!;
      const track = cmd.trackId === "new" ? newTrack(t, "video") : cmd.trackId ? editable(t, cmd.trackId) : main.locked ? newTrack(t, "video") : main;
      if (track.kind !== "video") fail("التسلسل يروح في مسار صورة.");
      if (magnet(t, track)) insertMain(track, c, cmd.at ?? Infinity);
      else {
        c.start = cmd.at ?? (track === main ? track.clips.reduce((m, x) => Math.max(m, clipEnd(x)), 0) : 0);
        place(track, c);
      }
      return { timeline: t, label: `وضعت «${from.name}» داخل التسلسل`, select: [c.id] };
    }

    case "add_text": {
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const len = Math.max(LIMITS.minClipMs, Math.round(cmd.duration ?? STILL_MS));
      const at = Math.max(0, Math.round(cmd.at));
      const track = t.tracks.find((x) => x.kind === "text" && !x.motion && !x.locked && free(x, at, at + len)) ?? newTrack(t, "text");
      const c: Clip = {
        id: newId("c"),
        assetId: null,
        start: at,
        in: 0,
        out: len,
        speed: 1,
        volume: 1,
        fit: "contain",
        transform: { ...DEFAULT_TRANSFORM, y: 0.78 },
        ...CLIP_DEFAULTS,
        keys: [],
        text: { ...DEFAULT_TEXT, body: (cmd.body ?? DEFAULT_TEXT.body).slice(0, LIMITS.text) },
      };
      place(track, c);
      return { timeline: t, label: "أضفت نصًا", select: [c.id] };
    }

    case "add_motion": {
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      if (!isMotionKind(cmd.kind)) fail("نوع عنصر غير معروف.");
      const len = Math.max(MOTION_MS.min, Math.round(cmd.duration ?? MOTION_MS.default));
      const at = Math.max(0, Math.round(cmd.at));
      const motion = newMotion(cmd.kind, cmd.motion ?? {});
      // «عناصر تتحرك» is a background: its track goes under the pictures, the others over them
      const track = motion.kind === "ambient" ? backgroundTrack(t, at, len) : motionTrack(t, at, len);
      const c: Clip = {
        id: newId("c"),
        assetId: null,
        start: at,
        in: 0,
        out: len,
        speed: 1,
        volume: 1,
        fit: "contain",
        transform: { ...DEFAULT_TRANSFORM },
        ...CLIP_DEFAULTS,
        keys: [],
        text: { ...DEFAULT_TEXT, body: motionLabel(motion) },
        motion,
      };
      place(track, c);
      return { timeline: t, label: `أضفت ${MOTION_KINDS[motion.kind].label}`, select: [c.id] };
    }

    case "behind_person": {
      const { track: tt, clip: tc } = owned(t, cmd.clipId);
      if (tt.kind !== "text") fail("«ورا الشخص» للكتابة وعناصر الموشن.");
      const s = tc.start;
      const e = clipEnd(tc);
      // already under a cut-out of the person for all its seconds: nothing to add
      if (behindAt(t, t.tracks.indexOf(tt), s, e) >= 0) return { timeline: t, label: "الكتابة أصلًا ورا الشخص", select: [tc.id] };
      // the top picture under it (what is seen there) that has a person to cut out
      const under = t.tracks.slice(0, t.tracks.indexOf(tt)).filter((x) => x.kind === "video" && !x.hidden && !x.role);
      let src: Clip | null = null;
      for (const tr of [...under].reverse()) {
        const c = tr.clips.find((c) => !!c.assetId && !c.text && !c.motion && c.start < e && clipEnd(c) > s && assets.get(c.assetId!)?.kind !== "audio");
        if (c) {
          src = c;
          break;
        }
      }
      if (!src) fail("ما فيه فيديو أو صورة تحت هذي الكتابة عشان نقص الشخص منها.");
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const from = Math.max(s, src!.start);
      const to = Math.min(e, clipEnd(src!));
      const copy: Clip = {
        ...structuredClone(src!),
        id: newId("c"),
        start: from,
        ...timedFields(cutTimed(src!, from, to)),
        volume: 0,
        transition: null,
        fadeIn: 0,
        fadeOut: 0,
        key: null,
        anim: null,
        fix: null,
        bg: { ...DEFAULT_BACKDROP, ...(src!.bg ?? {}), mode: "remove", show: false },
      };
      // the track right above the text: the one made last time when it has room, else a new one
      const above = t.tracks[t.tracks.indexOf(tt) + 1];
      let track = above && above.kind === "video" && above.name === BEHIND_TRACK && !above.locked && free(above, from, to) ? above : null;
      if (!track) {
        if (t.tracks.length >= LIMITS.tracks) fail("وصلت لأكثر عدد من المسارات.");
        track = { id: newId("t"), kind: "video", name: BEHIND_TRACK, muted: true, hidden: false, locked: false, duck: false, clips: [] };
        t.tracks.splice(t.tracks.indexOf(tt) + 1, 0, track);
      }
      place(track, copy);
      return { timeline: t, label: "حطيت الكتابة ورا الشخص", select: [tc.id] };
    }

    case "wrap_ribbon": {
      const { track: rt, clip: rc } = owned(t, cmd.clipId);
      if (rc.motion?.kind !== "ribbon") fail("هذي للشريط اللي يلف.");
      rc.motion = { ...rc.motion!, part: "back" };
      // a cut-out of the person is already there (a text behind them): the far half goes right under it, so what is
      // in front of the person (a face frame, captions) stays in front; otherwise the person is cut out for it
      const have = behindAt(t, -1, rc.start, clipEnd(rc));
      let r: Applied;
      if (have >= 0 && t.tracks.indexOf(rt) > have) {
        if (t.tracks.length >= LIMITS.tracks) fail("وصلت لأكثر عدد من المسارات.");
        rt.clips = rt.clips.filter((c) => c.id !== rc.id);
        const under: Track = { id: newId("t"), kind: "text", name: `موشن ${t.tracks.filter((x) => x.motion).length + 1}`, muted: false, hidden: false, locked: false, duck: false, color: "#8b5cf6", motion: true, clips: [] };
        t.tracks.splice(have, 0, under);
        place(under, rc);
        r = { timeline: t, label: "" };
      } else r = have >= 0 ? { timeline: t, label: "" } : apply(t, { type: "behind_person", clipId: rc.id }, assets);
      const front: Clip = { ...structuredClone(rc), id: newId("c"), motion: { ...rc.motion!, part: "front" } };
      if (countClips(r.timeline) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      // a motion track of its own on top of everything (above the person)
      const top = newTrack(r.timeline, "text");
      Object.assign(top, { name: `موشن ${r.timeline.tracks.filter((x) => x.motion).length + 1}`, color: "#8b5cf6", motion: true });
      place(top, front);
      return { timeline: r.timeline, label: "لفّيت الشريط حول الشخص", select: [rc.id] };
    }

    case "copy_clip": {
      const { track: from, clip } = owned(t, cmd.clipId);
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      // the copy starts beside the clip on its own track, then moves like any clip (same rules for the target track)
      const copy: Clip = { ...structuredClone(clip), id: newId("c"), fix: null };
      from.clips = [...from.clips, copy];
      const r = apply(t, { type: "move_clip", clipId: copy.id, trackId: cmd.trackId, start: cmd.start }, assets);
      return { ...r, label: "نسخت مقطعًا", select: [copy.id] };
    }

    case "move_clip": {
      const { track: from, clip } = owned(t, cmd.clipId);
      // a video's sound taken out (on a sound track) moves as sound
      const kind = from.kind === "audio" ? "audio" : trackFor(clip, assets);
      const to = cmd.trackId === "new" ? (clip.motion ? motionTrack(t, cmd.start, clipLength(clip)) : newTrack(t, kind)) : editable(t, cmd.trackId);
      if (to.kind === kind && kind === "text" && !sameSort(to, clip)) fail(clip.motion ? "عناصر الموشن تبقى على مسار الموشن." : "مسار الموشن لعناصر الموشن بس.");
      if (to.kind !== kind) fail(to.kind === "audio" ? "هذا المسار للصوت فقط." : to.kind === "text" ? "هذا المسار للنصوص فقط." : "هذا المسار للصور والفيديو.");
      if (to.role === "fix") {
        // a piece on the red track stays exactly where it was in time
        if (from !== to && !free(to, clip.start, clipEnd(clip))) fail("فيه جزء ثاني بنفس المكان على المسار الأحمر.");
        if (magnet(t, from)) t.magnetic = false;
        clip.fix ??= { ...FRESH_FIX };
        from.clips = from.clips.filter((c) => c.id !== clip.id);
        to.clips = [...to.clips.filter((c) => c.id !== clip.id), clip].sort((a, b) => a.start - b.start);
        if (from !== to) tidy(t, from);
        return { timeline: t, label: "رفعت جزءًا للتعديل", select: [clip.id] };
      }
      clip.fix = null;
      from.clips = from.clips.filter((c) => c.id !== clip.id);
      if (from !== to) tidy(t, from);
      if (magnet(t, to)) insertMain(to, clip, cmd.start);
      else {
        clip.start = cmd.start;
        place(to, clip);
      }
      return { timeline: t, label: "حرّكت مقطعًا", select: [clip.id] };
    }

    case "trim_clip": {
      const { track, clip, index } = owned(t, cmd.clipId);
      const speed = clip.speed || 1;
      const min = LIMITS.minClipMs * speed;
      const prevEnd = magnet(t, track) ? 0 : index > 0 ? clipEnd(track.clips[index - 1]) : 0;
      const nextStart = magnet(t, track) ? Infinity : (track.clips[index + 1]?.start ?? Infinity);
      if (clip.ramp && !isStill(clip, assets)) {
        // «منحنى السرعة»: the edge moves along the curve; the part that stays plays exactly as before
        const end = clipEnd(clip);
        if (cmd.edge === "end") {
          const hi = Math.max(clip.start + LIMITS.minClipMs, timelineTime(clip, sourceMax(clip, assets)));
          const to = Math.round(Math.min(hi, Math.max(clip.start + LIMITS.minClipMs, Math.min(cmd.to, nextStart))));
          setTimed(clip, cutTimed(clip, clip.start, to));
        } else {
          const lo = Math.max(prevEnd, Math.ceil(timelineTime(clip, 0)));
          const start = Math.round(Math.min(end - LIMITS.minClipMs, Math.max(lo, cmd.to)));
          setTimed(clip, cutTimed(clip, start, end));
          clip.in = Math.max(0, clip.in);
          clip.start = start;
        }
      } else if (cmd.edge === "end") {
        const want = clip.in + (Math.min(cmd.to, nextStart) - clip.start) * speed;
        clip.out = Math.round(Math.min(sourceMax(clip, assets), Math.max(clip.in + min, want)));
      } else if (isStill(clip, assets)) {
        // a picture or a text has no "source start": its left edge just makes it longer or shorter
        const end = clipEnd(clip);
        const start = Math.min(end - LIMITS.minClipMs, Math.max(prevEnd, Math.round(cmd.to)));
        clip.out = clip.in + (end - start) * speed;
        // caption words stay on their moment on the timeline
        if (clip.words.length) clip.words = clip.words.map((w) => ({ ...w, s: w.s + clip.start - start, e: w.e + clip.start - start }));
        clip.start = start;
      } else {
        const end = clipEnd(clip);
        const lo = Math.max(prevEnd, clip.start - clip.in / speed);
        const start = Math.min(end - LIMITS.minClipMs, Math.max(lo, Math.round(cmd.to)));
        clip.in = Math.round(Math.max(0, clip.in + (start - clip.start) * speed));
        clip.start = start;
      }
      tidy(t, track);
      return { timeline: t, label: cmd.edge === "end" ? "قصّرت نهاية مقطع" : "قصّرت بداية مقطع", select: [clip.id] };
    }

    case "split": {
      const at = Math.round(cmd.at);
      const wanted = cmd.clipIds?.length ? new Set(cmd.clipIds) : null;
      const made: string[] = [];
      for (const track of t.tracks) {
        if (track.locked) continue;
        const next: Clip[] = [];
        for (const c of track.clips) {
          next.push(c);
          if (wanted && !wanted.has(c.id)) continue;
          if (at - c.start < LIMITS.minClipMs || clipEnd(c) - at < LIMITS.minClipMs) continue;
          const cut = Math.round(sourceTime(c, at));
          const right: Clip = { ...structuredClone(c), id: newId("c"), start: at, in: cut, fadeIn: 0 };
          // «منحنى السرعة»: each side keeps its own part of the curve (and plays the same as before the cut)
          if (c.ramp) {
            setTimed(right, cutTimed(c, at, clipEnd(c)));
            setTimed(c, cutTimed(c, c.start, at));
          }
          if (right.fix) right.fix = { ...right.fix, job: null, from: null, state: "draft" };
          if (c.words.length) {
            // a caption keeps each word on the side it is said; the text follows the words
            const rel = at - c.start;
            right.words = c.words.filter((w) => w.s >= rel).map((w) => ({ ...w, s: w.s - rel, e: w.e - rel }));
            c.words = c.words.filter((w) => w.s < rel);
            if (c.text && right.text) {
              c.text = { ...c.text, body: c.words.map((w) => w.w).join(" ") || c.text.body };
              right.text = { ...right.text, body: right.words.map((w) => w.w).join(" ") || right.text.body };
            }
          }
          // the cut is a plain one; what came after the clip now comes after its right part
          if (!c.ramp) c.out = cut;
          c.transition = null;
          c.fadeOut = 0;
          next.push(right);
          made.push(right.id);
        }
        track.clips = next;
      }
      if (!made.length) fail(wanted ? "حط مؤشر الوقت داخل المقطع المحدد (مو على طرفه) ثم قص." : "ما فيه مقطع تحت مؤشر الوقت لقصّه.");
      if (countClips(t) > LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      return { timeline: t, label: `قص عند ${formatTime(at)}`, select: made };
    }

    case "delete": {
      const ids = new Set(cmd.clipIds);
      if (!ids.size) fail("اختر مقطعًا أول.");
      if (t.magnetic && t.magnetAll) {
        // «مغناطيس كل المسارات»: the deleted clips' seconds go out of every track — what is above and below them too
        // — and everything after moves back on every track (remove_ranges, with the clips' own spans)
        const gone = t.tracks.flatMap((track) => track.clips.filter((c) => ids.has(c.id)).map((c) => ({ track, c })));
        if (!gone.length) fail("ما لقينا المقاطع المحددة.");
        for (const { track } of gone) if (track.locked) fail(`المسار «${track.name}» مقفول؛ افتح القفل أول.`);
        const r = apply(t, { type: "remove_ranges", ranges: gone.map(({ c }) => [c.start, clipEnd(c)] as [number, number]) }, assets);
        return { ...r, label: gone.length > 1 ? `حذفت ${gone.length} مقاطع من كل المسارات` : "حذفت المقطع من كل المسارات", select: [] };
      }
      let n = 0;
      for (const track of t.tracks) {
        const gone = track.clips.filter((c) => ids.has(c.id));
        if (!gone.length) continue;
        if (track.locked) fail(`المسار «${track.name}» مقفول؛ افتح القفل أول.`);
        track.clips = track.clips.filter((c) => !ids.has(c.id));
        n += gone.length;
        if (cmd.ripple && !magnet(t, track)) {
          // later clips on this track move back by what was removed before them
          for (const g of gone.sort((a, b) => b.start - a.start)) {
            const len = clipLength(g);
            for (const c of track.clips) if (c.start >= clipEnd(g)) c.start -= len;
          }
          track.clips = track.clips.sort((a, b) => a.start - b.start);
        }
        tidy(t, track);
      }
      if (!n) fail("ما لقينا المقاطع المحددة.");
      return { timeline: t, label: n > 1 ? `حذفت ${n} مقاطع` : "حذفت مقطعًا", select: [] };
    }

    case "paste_clips": {
      if (!cmd.clips.length) fail("ما فيه شي منسوخ.");
      if (cmd.clips.length > 200) fail("كثير مرة واحدة.");
      const base = Math.min(...cmd.clips.map((x) => x.clip.start));
      const at = Math.max(0, Math.round(Number(cmd.at) || 0));
      const made: string[] = [];
      for (const { clip: src, trackId } of [...cmd.clips].sort((a, b) => a.clip.start - b.clip.start)) {
        if (src.assetId && !assets.has(src.assetId)) fail("الملف المنسوخ مو في مكتبة هذا المشروع.");
        const kind: TrackKind = src.text ? "text" : src.assetId ? (t.tracks.find((x) => x.id === trackId)?.kind === "audio" ? "audio" : trackFor(src, assets)) : "video";
        const c: Clip = { ...structuredClone(src), id: newId("c"), start: at + (src.start - base), fix: null };
        const same = t.tracks.find((x) => x.id === trackId && x.kind === kind && !x.locked && !x.role && sameSort(x, c));
        const to = same ?? t.tracks.find((x) => x.kind === kind && !x.locked && !x.role && sameSort(x, c)) ?? (c.motion ? motionTrack(t, c.start, clipLength(c)) : newTrack(t, kind));
        if (magnet(t, to)) insertMain(to, c, c.start);
        else place(to, c);
        made.push(c.id);
      }
      return { timeline: t, label: made.length > 1 ? `لصقت ${made.length} مقاطع` : "لصقت مقطعًا", select: made };
    }

    case "duplicate": {
      const { track, clip } = owned(t, cmd.clipId);
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const copy: Clip = { ...structuredClone(clip), id: newId("c"), start: clipEnd(clip) };
      if (magnet(t, track)) insertMain(track, copy, clipEnd(clip));
      else place(track, copy);
      return { timeline: t, label: "كرّرت مقطعًا", select: [copy.id] };
    }

    case "update_clip": {
      const { track, clip } = owned(t, cmd.clipId);
      const p = cmd.patch;
      if (p.volume != null) clip.volume = Math.min(2, Math.max(0, Number(p.volume) || 0));
      if (p.fit) clip.fit = p.fit === "contain" ? "contain" : "cover";
      if (p.speed != null && p.ramp === undefined) {
        // the clip keeps its source part; its length on the timeline follows the speed (one speed: a curve goes)
        clip.speed = Math.min(10, Math.max(0.1, Number(p.speed) || 1));
        delete clip.ramp;
      }
      if (p.ramp !== undefined) {
        // «منحنى السرعة»: the clip's speed becomes the curve's average, so its length follows the curve
        const a = clip.assetId ? assets.get(clip.assetId) : null;
        if (clip.text || clip.seq || !a || a.kind === "image") fail("منحنى السرعة لمقاطع الفيديو والصوت بس.");
        if (p.ramp === null) delete clip.ramp;
        else {
          const r = readRamp(p.ramp) ?? fail("منحنى سرعة غير صالح.");
          if (isFlat(r!)) {
            clip.speed = r![0].s;
            delete clip.ramp;
          } else {
            clip.ramp = r;
            clip.speed = rampArea(r!);
          }
        }
      }
      if (p.transform) clip.transform = { ...clip.transform, ...Object.fromEntries(Object.entries(p.transform).filter(([, v]) => Number.isFinite(v))) };
      if (p.fadeIn != null) clip.fadeIn = Math.round(Math.min(clipLength(clip), Math.max(0, Number(p.fadeIn) || 0)));
      if (p.fadeOut != null) clip.fadeOut = Math.round(Math.min(clipLength(clip), Math.max(0, Number(p.fadeOut) || 0)));
      if (p.shape) clip.shape = p.shape === "circle" ? "circle" : p.shape === "rounded" ? "rounded" : "rect";
      if (p.sound !== undefined) {
        const a = clip.assetId ? assets.get(clip.assetId) : null;
        if (!a || a.kind === "image" || a.hasAudio === false) fail("تحسين الصوت والمؤثرات للمقاطع اللي فيها صوت.");
        clip.sound = p.sound === null ? null : readSound({ ...(clip.sound ?? NO_SOUND_FX), ...p.sound });
      }
      if (p.fx !== undefined) {
        const a = clip.assetId ? assets.get(clip.assetId) : null;
        // a nest («Nest») takes effects too: they go over every picture inside it, like its grading
        if (clip.text || track.kind !== "video" || (!clip.seq && (!a || a.kind === "audio"))) fail("المؤثرات للصور والفيديو.");
        const list = readFx(p.fx);
        if (Array.isArray(p.fx) && p.fx.length && !list.length) fail("مؤثر غير معروف.");
        clip.fx = list;
      }
      if (p.anim !== undefined) {
        if (track.kind === "audio") fail("الدخول والخروج للنصوص والصور والفيديو.");
        clip.anim = p.anim === null ? null : readAnim({ ...(clip.anim ?? {}), ...p.anim }, !!clip.text);
      }
      if (p.fix) {
        if (track.role !== "fix") fail("الملاحظات للأجزاء اللي على المسار الأحمر.");
        clip.fix = readFix({ ...(clip.fix ?? FRESH_FIX), ...p.fix });
      }
      if (p.own != null) {
        if (!clip.text) fail("الفصل للكابشن والنصوص فقط.");
        clip.own = !!p.own;
      }
      if (p.color !== undefined) {
        if (clip.text || track.kind === "audio") fail("الألوان للصور والفيديو فقط.");
        const next = p.color === null ? null : { ...(clip.color ?? NEUTRAL_COLOR), ...p.color };
        if (next && !(next.preset in COLOR_PRESETS)) next.preset = "none";
        clip.color = next;
      }
      if (p.crop !== undefined) {
        if (clip.text || track.kind === "audio") fail("القص للصور والفيديو.");
        const c = { ...(clip.crop ?? NO_CROP), ...(p.crop ?? NO_CROP) };
        // the side just changed stays as typed; its opposite gives way when the two would meet
        const keep = p.crop ? (Object.keys(p.crop).find((x) => x === "l" || x === "t" || x === "r" || x === "b") as keyof Crop | undefined) : undefined;
        clip.crop = p.crop === null ? null : fitCrop(c, keep);
      }
      if (p.blend !== undefined) {
        if (track.kind === "audio") fail("الشفافية للصور والفيديو والنصوص.");
        if (!(p.blend in BLEND_MODES)) fail("وضع دمج غير معروف.");
        clip.blend = p.blend;
      }
      if (p.key !== undefined) {
        if (clip.text || track.kind === "audio") fail("الكي للصور والفيديو فقط.");
        clip.key = p.key === null ? null : readKey({ ...(clip.key ?? NEW_KEY), ...p.key });
      }
      if (p.grade !== undefined || p.grades !== undefined) {
        if (clip.text || track.kind === "audio") fail("التلوين للصور والفيديو فقط.");
        if (p.grades !== undefined) clip.grades = readGrades(p.grades);
        if (p.grade === null) clip.grades = [];
        else if (p.grade) {
          const { layer = 0, ...patch } = p.grade;
          const i = Math.max(0, Math.min(MAX_LAYERS - 1, Math.round(layer)));
          const list = [...clip.grades];
          while (list.length <= i) list.push({ ...NEUTRAL_GRADE, name: list.length ? "" : "" });
          // the nested parts merge field by field (Claude sends only what changes); a look is applied, not just named
          const cur = list[i];
          let base: Grade = cur;
          const look = typeof patch.look === "string" && patch.look !== cur.look ? LOOKS.find((l) => l.id === patch.look) : undefined;
          if (look) base = applyLook(cur, look);
          const merged: Record<string, unknown> = { ...NEUTRAL_GRADE, ...base, ...patch };
          for (const k of ["lift", "gamma", "gain", "offset", "curves", "split", "halation", "grain", "vignette"] as const) {
            const v = patch[k];
            if (v && typeof v === "object" && !Array.isArray(v)) merged[k] = { ...base[k], ...v };
          }
          if (look) merged.look = look.id;
          list[i] = readGrade(merged)!;
          clip.grades = list;
        }
      }
      if (p.bg !== undefined) {
        if (clip.text || track.kind !== "video") fail("عزل الشخص للصور والفيديو فقط.");
        if (p.bg === null) clip.bg = null;
        else {
          clip.bg = readBackdrop(p.bg as Record<string, unknown>, clip.bg ?? DEFAULT_BACKDROP);
        }
      }
      if (p.transition !== undefined) {
        if (track.kind === "audio") fail("الانتقالات للصور والفيديو والنص.");
        if (p.transition && !(p.transition.kind in TRANSITIONS)) fail("انتقال غير معروف.");
        clip.transition = p.transition
          ? { kind: p.transition.kind, ms: Math.round(Math.min(TRANSITION_MS.max, Math.max(TRANSITION_MS.min, Number(p.transition.ms ?? clip.transition?.ms ?? TRANSITION_MS.default)))) }
          : null;
      }
      if (p.motion) {
        const cur = clip.motion ?? fail("هذا مو عنصر موشن.");
        const next = readMotion({ ...cur, ...p.motion, colors: p.motion.colors === undefined ? cur.colors : p.motion.colors });
        if (!next) fail("عنصر موشن غير صالح.");
        clip.motion = next;
        if (clip.text) clip.text = { ...clip.text, body: motionLabel(next!) };
      }
      if (p.text && clip.text) {
        const before = clip.text.body;
        clip.text = { ...clip.text, ...p.text };
        clip.text.body = String(clip.text.body ?? "").slice(0, LIMITS.text);
        // a caption's words keep their timing when the words are corrected one for one; otherwise it becomes plain text
        if (clip.words.length && clip.text.body !== before) {
          const tokens = clip.text.body.split(/\s+/).filter(Boolean);
          clip.words = tokens.length === clip.words.length ? clip.words.map((w, i) => ({ ...w, w: tokens[i] })) : [];
        }
      }
      if (p.speed != null || p.ramp !== undefined) {
        if (magnet(t, track)) tidy(t, track);
        else place(track, clip);
      }
      const label = p.motion
        ? "عدّلت عنصر الموشن"
        : p.text
        ? "عدّلت النص"
        : p.volume != null
          ? "غيّرت مستوى الصوت"
          : p.ramp !== undefined
            ? clip.ramp
              ? `منحنى السرعة: ${rampName(clip.ramp)}`
              : "شلت منحنى السرعة"
          : p.speed != null
            ? "غيّرت السرعة"
            : p.color !== undefined
              ? "غيّرت الألوان"
              : p.bg !== undefined
                ? p.bg
                  ? "غيّرت الخلفية"
                  : "رجّعت الخلفية الأصلية"
              : p.transition !== undefined
                ? p.transition
                  ? `انتقال ${TRANSITIONS[p.transition.kind].label}`
                  : "شلت الانتقال"
                : p.fadeIn != null || p.fadeOut != null
                  ? "تلاشي الصوت"
                  : "عدّلت مقطعًا";
      return { timeline: t, label, select: [clip.id] };
    }

    case "set_key": {
      const { clip } = owned(t, cmd.clipId);
      if (clip.keys.length >= LIMITS.keys) fail("وصلت لأكثر عدد من نقاط الحركة لهذا المقطع.");
      const at = Math.min(clipEnd(clip), Math.max(clip.start, cmd.at));
      const st = Math.round(sourceTime(clip, at));
      // the first point keeps how the clip looked until now
      const base = transformAt(clip, at);
      const clean = Object.fromEntries(Object.entries(cmd.transform ?? {}).filter(([, v]) => Number.isFinite(v)));
      const m = { ...base, ...clean };
      const key = { t: st, x: m.x, y: m.y, scale: m.scale, rotate: m.rotate, opacity: m.opacity };
      clip.keys = [...clip.keys.filter((k) => Math.abs(k.t - st) > 15), key].sort((a, b) => a.t - b.t);
      clip.transform = { x: key.x, y: key.y, scale: key.scale, rotate: key.rotate, opacity: key.opacity };
      return { timeline: t, label: "نقطة حركة", select: [clip.id] };
    }

    case "remove_key": {
      const { clip } = owned(t, cmd.clipId);
      const st = sourceTime(clip, cmd.at);
      const before = clip.keys.length;
      clip.keys = clip.keys.filter((k) => Math.abs(k.t - st) > 40);
      if (clip.keys.length === before) fail("ما فيه نقطة حركة عند المؤشر.");
      return { timeline: t, label: "شلت نقطة حركة", select: [clip.id] };
    }

    case "set_keys": {
      const { clip } = owned(t, cmd.clipId);
      if (clip.text) fail("هذا للصور والفيديو.");
      const n = (v: unknown, lo: number, hi: number, d: number) => (Number.isFinite(Number(v)) && v !== null ? Math.min(hi, Math.max(lo, Number(v))) : d);
      const base = clip.transform;
      const keys = (Array.isArray(cmd.keys) ? cmd.keys : [])
        .filter((k) => k && Number.isFinite(Number(k.t)))
        .map((k) => ({ t: Math.round(n(k.t, 0, LIMITS.maxMs, 0)), x: n(k.x, -2, 3, base.x), y: n(k.y, -2, 3, base.y), scale: n(k.scale, 0.05, 10, base.scale), rotate: n(k.rotate, -360, 360, base.rotate), opacity: n(k.opacity, 0, 1, base.opacity) }))
        .sort((a, b) => a.t - b.t)
        .filter((k, i, all) => i === 0 || k.t - all[i - 1].t > 15);
      if (keys.length > LIMITS.keys) fail("نقاط الحركة أكثر من المسموح لمقطع واحد.");
      clip.keys = keys;
      if (keys.length) clip.transform = { x: keys[0].x, y: keys[0].y, scale: keys[0].scale, rotate: keys[0].rotate, opacity: keys[0].opacity };
      return { timeline: t, label: (typeof cmd.label === "string" && cmd.label.trim().slice(0, 60)) || "نقاط حركة", select: [clip.id] };
    }

    case "clear_keys": {
      const { clip } = owned(t, cmd.clipId);
      clip.keys = [];
      return { timeline: t, label: "شلت الحركة", select: [clip.id] };
    }

    case "nest": {
      const ids = new Set(cmd.clipIds ?? []);
      const picked = t.tracks.map((tr) => ({ tr, clips: tr.clips.filter((c) => ids.has(c.id)) })).filter((x) => x.clips.length);
      if (!picked.length) fail("اختر المقاطع اللي تبي تدمجها أول.");
      if (picked.some((x) => x.tr.locked)) fail("أحد المسارات مقفول؛ افتح القفل أول.");
      if (picked.some((x) => x.tr.role)) fail("مقاطع المسار الأحمر والأخضر ما تندمج.");
      const seqs = seqsOf(t);
      if (seqs.length >= MAX_SEQS) fail(`أكثر شي ${MAX_SEQS} تسلسل في المشروع.`);
      const lo = Math.min(...picked.flatMap((x) => x.clips.map((c) => c.start)));
      const hi = Math.max(...picked.flatMap((x) => x.clips.map((c) => clipEnd(c))));
      // inside: the same tracks (kinds and order), the clips from 0, gaps kept
      const inner: Track[] = picked.map(({ tr, clips }) => ({ ...structuredClone(tr), id: newId("t"), role: null, clips: clips.map((c) => ({ ...structuredClone(c), start: c.start - lo })) }));
      if (!inner.some((x) => x.kind === "video")) inner.unshift({ id: newId("t"), kind: "video", name: "الرئيسي", muted: false, hidden: false, locked: false, duck: false, clips: [] });
      for (const { tr } of picked) {
        tr.clips = tr.clips.filter((c) => !ids.has(c.id));
        tidy(t, tr);
      }
      const at = picked.find((x) => x.tr.kind === "video")?.tr ?? picked[0].tr;
      const id = newId("s");
      const name = (cmd.name ?? "").trim().slice(0, 40) || `متداخل ${seqs.length}`;
      const n: Clip = { id: newId("c"), assetId: null, start: lo, in: 0, out: Math.max(LIMITS.minClipMs, hi - lo), speed: 1, volume: 1, fit: "cover", transform: { ...DEFAULT_TRANSFORM }, text: null, ...CLIP_DEFAULTS, seq: id, keys: [] };
      if (magnet(t, at)) insertMain(at, n, lo);
      else place(at, n);
      t.seqs = [...seqs, { id, name, tl: { v: t.v, width: t.width, height: t.height, fps: t.fps, background: t.background, magnetic: false, magnetAll: false, markers: [], tracks: inner } }];
      return { timeline: t, label: `دمجت ${ids.size} في «${name}» (Nest)`, select: [n.id] };
    }

    case "seq_new": {
      const seqs = seqsOf(t);
      if (seqs.length >= MAX_SEQS) fail(`أكثر شي ${MAX_SEQS} تسلسل في المشروع.`);
      const name = (cmd.name ?? "").trim().slice(0, 40) || `تسلسل ${seqs.length + 1}`;
      const fresh: Timeline = { v: t.v, width: t.width, height: t.height, fps: t.fps, background: t.background, magnetic: true, magnetAll: false, markers: [], tracks: [{ id: newId("t"), kind: "video", name: "الرئيسي", muted: false, hidden: false, locked: false, duck: false, clips: [] }] };
      const id = newId("s");
      return { timeline: { ...fresh, seqs: [...parked(t, seqs), { id, name, tl: null }] }, label: `تسلسل جديد «${name}»`, select: [] };
    }
    case "seq_open": {
      const seqs = seqsOf(t);
      const to = seqs.find((x) => x.id === cmd.id) ?? fail("ما لقينا هذا التسلسل.");
      if (!to.tl) return { timeline: t, label: `«${to.name}»`, select: [] };
      return { timeline: { ...to.tl, seqs: parked(t, seqs).map((x) => (x.id === to.id ? { ...x, tl: null } : x)) }, label: `فتحت «${to.name}»`, select: [] };
    }
    case "seq_rename": {
      const seqs = seqsOf(t);
      const name = String(cmd.name ?? "").trim().slice(0, 40);
      if (!name) fail("اكتب اسم.");
      if (!seqs.some((x) => x.id === cmd.id)) fail("ما لقينا هذا التسلسل.");
      t.seqs = seqs.map((x) => (x.id === cmd.id ? { ...x, name } : x));
      return { timeline: t, label: `سمّيت التسلسل «${name}»` };
    }
    case "seq_duplicate": {
      const seqs = seqsOf(t);
      if (seqs.length >= MAX_SEQS) fail(`أكثر شي ${MAX_SEQS} تسلسل في المشروع.`);
      const i = seqs.findIndex((x) => x.id === cmd.id);
      if (i < 0) fail("ما لقينا هذا التسلسل.");
      const from = seqs[i];
      const content = from.tl ? structuredClone(from.tl) : bare(t);
      t.seqs = [...seqs.slice(0, i + 1), { id: newId("s"), name: `${from.name} (نسخة)`.slice(0, 40), tl: content }, ...seqs.slice(i + 1)];
      return { timeline: t, label: `نسخت «${from.name}»` };
    }
    case "seq_delete": {
      const seqs = seqsOf(t);
      if (seqs.length < 2) fail("هذا التسلسل الوحيد في المشروع.");
      const i = seqs.findIndex((x) => x.id === cmd.id);
      if (i < 0) fail("ما لقينا هذا التسلسل.");
      const gone = seqs[i];
      if (gone.tl) {
        t.seqs = seqs.filter((x) => x.id !== cmd.id);
        return { timeline: t, label: `حذفت «${gone.name}»` };
      }
      // the open one: its neighbour opens in its place
      const next = seqs[i + 1] ?? seqs[i - 1];
      const rest = seqs.filter((x) => x.id !== cmd.id);
      return { timeline: { ...next.tl!, seqs: rest.map((x) => (x.id === next.id ? { ...x, tl: null } : x)) }, label: `حذفت «${gone.name}»`, select: [] };
    }

    case "set_markers": {
      const clean = (cmd.markers ?? []).map((m) => Math.round(Number(m))).filter((m) => Number.isFinite(m) && m >= 0 && m <= LIMITS.maxMs);
      const all = cmd.mode === "clear" ? [] : cmd.mode === "replace" ? clean : [...t.markers, ...clean];
      t.markers = [...new Set(all)].sort((a, b) => a - b).slice(0, LIMITS.markers);
      return { timeline: t, label: cmd.mode === "clear" ? "شلت علامات الإيقاع" : `علامات الإيقاع (${t.markers.length})` };
    }

    case "add_captions": {
      const look = CAPTION_STYLES[cmd.style] ?? CAPTION_STYLES.karaoke;
      const items = (cmd.items ?? []).filter((it) => String(it.body ?? "").trim() && it.end > it.start);
      if (!items.length) fail("ما فيه كلام نحطه كابشن.");
      if (countClips(t) + items.length > LIMITS.clips) fail("الكابشن أكثر من المسموح في مشروع واحد؛ قسّم المشروع.");
      const tall = t.height > t.width;
      // another caption already on screen at the same moments: this one goes a line higher
      const from = Math.min(...items.map((it) => it.start));
      const to = Math.max(...items.map((it) => it.end));
      const below = t.tracks.filter((x) => x.kind === "text" && x.clips.some((c) => c.start < to && clipEnd(c) > from)).length;
      const y = Math.max(0.12, (tall ? 0.74 : 0.85) - below * (tall ? 0.18 : 0.16));
      const track = newTrack(t, "text");
      track.name = (cmd.name ?? "كابشن").slice(0, 40);
      track.clips = items.map((it) => {
        const start = Math.max(0, Math.round(it.start));
        const len = Math.max(LIMITS.minClipMs, Math.round(it.end - start));
        return {
          id: newId("c"),
          assetId: null,
          start,
          in: 0,
          out: len,
          speed: 1,
          volume: 1,
          fit: "contain" as const,
          transform: { ...DEFAULT_TRANSFORM, y },
          text: { ...DEFAULT_TEXT, ...look.style, body: String(it.body).slice(0, LIMITS.text) },
          ...CLIP_DEFAULTS,
          keys: [],
          words: (it.words ?? []).slice(0, LIMITS.words).map((w) => ({ s: Math.max(0, Math.round(w.s)), e: Math.max(0, Math.round(w.e)), w: String(w.w).slice(0, 60) })),
        };
      });
      // phrases never overlap on one track
      let end = 0;
      track.clips = track.clips
        .sort((a, b) => a.start - b.start)
        .filter((c) => {
          if (c.start < end) {
            const cut = end - c.start;
            if (clipLength(c) - cut < LIMITS.minClipMs) return false;
            c.start = end;
            c.out -= cut;
            c.words = c.words.map((w) => ({ ...w, s: Math.max(0, w.s - cut), e: Math.max(0, w.e - cut) }));
          }
          end = clipEnd(c);
          return true;
        });
      return { timeline: t, label: `كابشن (${track.clips.length} جملة)`, select: [] };
    }

    case "style_track": {
      const track = editable(t, cmd.trackId);
      if (track.kind !== "text") fail("هذا للمسارات النصية.");
      const clean = { ...cmd.text };
      delete clean.body;
      for (const c of track.clips) {
        if (!c.text || (c.own && !cmd.all)) continue;
        c.text = { ...c.text, ...clean };
        if (cmd.y != null && Number.isFinite(cmd.y)) c.transform = { ...c.transform, y: cmd.y };
      }
      return { timeline: t, label: "غيّرت شكل الكابشن" };
    }

    case "transition_all": {
      const track = cmd.trackId ? editable(t, cmd.trackId) : (mainTrack(t) ?? fail("ما فيه مسار رئيسي."));
      if (cmd.kind && !(cmd.kind in TRANSITIONS)) fail("انتقال غير معروف.");
      let n = 0;
      for (let i = 0; i + 1 < track.clips.length; i++) {
        const a = track.clips[i];
        if (track.clips[i + 1].start !== clipEnd(a)) continue;
        a.transition = cmd.kind ? { kind: cmd.kind, ms: Math.round(Math.min(TRANSITION_MS.max, Math.max(TRANSITION_MS.min, cmd.ms ?? TRANSITION_MS.default))) } : null;
        n++;
      }
      if (!n) fail("ما فيه مقاطع متلاصقة في هذا المسار.");
      return { timeline: t, label: cmd.kind ? `انتقال ${TRANSITIONS[cmd.kind].label} لكل القصات` : "شلت كل الانتقالات" };
    }

    case "extract_audio": {
      const { track, clip } = owned(t, cmd.clipId);
      const a = clip.assetId ? assets.get(clip.assetId) : null;
      if (!a || a.kind !== "video" || track.kind === "audio") fail("اختر مقطع فيديو أول.");
      if (a!.hasAudio === false) fail("هذا الفيديو ما فيه صوت.");
      if (clip.volume === 0) fail("صوت هذا المقطع مطلّع أو مكتوم من قبل.");
      if (countClips(t) >= LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const end = clipEnd(clip);
      const sound: Clip = {
        ...structuredClone(clip),
        id: newId("c"),
        transform: { ...DEFAULT_TRANSFORM },
        keys: [],
        color: null,
        transition: null,
        bg: null,
        anim: null,
        fx: [],
        shape: "rect",
      };
      const dest = t.tracks.find((x) => x.kind === "audio" && !x.locked && free(x, clip.start, end)) ?? newTrack(t, "audio");
      dest.clips = [...dest.clips, sound].sort((x, y) => x.start - y.start);
      clip.volume = 0;
      clip.sound = null;
      clip.fadeIn = 0;
      clip.fadeOut = 0;
      return { timeline: t, label: "طلّعت الصوت من الفيديو", select: [sound.id] };
    }

    case "add_track": {
      if (cmd.role === "fix" || cmd.role === "fixed" || cmd.role === "cont") {
        if (t.tracks.some((x) => x.role === cmd.role)) fail("المسار موجود من قبل.");
        const track = roleTrack(t, cmd.role);
        return { timeline: t, label: `أضفت مسار «${track.name}»`, select: [track.id] };
      }
      const track = newTrack(t, cmd.kind);
      return { timeline: t, label: `أضفت مسار ${TRACK_NAME[cmd.kind]}`, select: [track.id] };
    }

    case "update_track": {
      // a track, or the track of a clip (a clip just made, as "$N")
      const track = t.tracks.find((x) => x.id === cmd.trackId) ?? findClip(t, cmd.trackId)?.track ?? fail("ما لقينا هذا المسار.");
      const p = cmd.patch;
      if (p.muted != null) track.muted = !!p.muted;
      if (p.hidden != null) track.hidden = !!p.hidden;
      if (p.locked != null) track.locked = !!p.locked;
      if (p.solo != null) {
        if (track.kind === "text") fail("السولو لمسارات الفيديو والصوت.");
        setFlag(track, "solo", !!p.solo);
      }
      if (p.off != null) setFlag(track, "off", !!p.off);
      if (p.name != null) track.name = String(p.name).slice(0, 40);
      if (p.color !== undefined) {
        if (p.color !== null && !TRACK_COLORS.includes(p.color)) fail("لون غير معروف.");
        track.color = p.color;
      }
      if (p.duck != null) {
        if (track.kind !== "audio") fail("الخفض التلقائي لمسارات الصوت.");
        track.duck = !!p.duck;
      }
      const label = p.solo != null ? (track.solo ? `سولو: «${track.name}» بروحه` : "شلت السولو") : p.off != null ? (track.off ? `طفّيت «${track.name}» مؤقتًا` : `شغّلت «${track.name}»`) : p.duck != null ? (track.duck ? "خفض تلقائي وقت الكلام" : "أطفأت الخفض التلقائي") : p.locked != null ? (track.locked ? "قفلت مسارًا" : "فتحت مسارًا") : p.muted != null ? (track.muted ? "كتمت مسارًا" : "شغّلت صوت مسار") : p.hidden != null ? (track.hidden ? "أخفيت مسارًا" : "أظهرت مسارًا") : p.color !== undefined ? "لوّنت مسارًا" : "سمّيت مسارًا";
      return { timeline: t, label };
    }

    case "remove_track": {
      const track = editable(t, cmd.trackId);
      if (mainTrack(t)?.id === track.id && !t.noMain) fail("المسار الرئيسي ما ينحذف.");
      if (track.kind === "video" && t.tracks.filter((x) => x.kind === "video").length < 2) fail("لازم يبقى مسار فيديو واحد على الأقل.");
      t.tracks = t.tracks.filter((x) => x.id !== track.id);
      dropEmptyFolders(t);
      return { timeline: t, label: "حذفت مسارًا" };
    }

    case "update_tracks": {
      const p = cmd.patch;
      const tracks = t.tracks.filter((x) => cmd.trackIds.includes(x.id));
      if (!tracks.length) fail("ما لقينا هذي المسارات.");
      for (const track of tracks) {
        // sound has no eye, text has no speaker
        if (p.muted != null && track.kind !== "text") track.muted = !!p.muted;
        if (p.hidden != null && track.kind !== "audio") track.hidden = !!p.hidden;
        if (p.locked != null) track.locked = !!p.locked;
        if (p.solo != null && track.kind !== "text") setFlag(track, "solo", !!p.solo);
        if (p.off != null) setFlag(track, "off", !!p.off);
      }
      const n = tracks.length;
      const label = p.solo != null ? (p.solo ? `سولو على ${n} مسارات` : "شلت السولو عن الكل") : p.off != null ? (p.off ? `طفّيت ${n} مسارات مؤقتًا` : `شغّلت ${n} مسارات`) : p.locked != null ? (p.locked ? `قفلت ${n} مسارات` : `فتحت ${n} مسارات`) : p.muted != null ? (p.muted ? `كتمت ${n} مسارات` : `شغّلت صوت ${n} مسارات`) : p.hidden ? `أخفيت ${n} مسارات` : `أظهرت ${n} مسارات`;
      return { timeline: t, label };
    }

    case "folder_tracks": {
      const tracks = t.tracks.filter((x) => cmd.trackIds.includes(x.id));
      if (!tracks.length) fail("اختر مسارًا واحدًا على الأقل.");
      if (cmd.folderId === null) {
        for (const track of tracks) delete track.folder;
        dropEmptyFolders(t);
        return { timeline: t, label: tracks.length > 1 ? `طلّعت ${tracks.length} مسارات من المجلد` : "طلّعت مسارًا من المجلد" };
      }
      let folder = cmd.folderId ? (t.folders ?? []).find((f) => f.id === cmd.folderId) ?? fail("ما لقينا هذا المجلد.") : null;
      if (!folder) {
        if ((t.folders?.length ?? 0) >= MAX_FOLDERS) fail(`أكثر شي ${MAX_FOLDERS} مجلد.`);
        folder = { id: newId("f"), name: String(cmd.name ?? "").trim().slice(0, 40) || `مجلد ${(t.folders?.length ?? 0) + 1}`, closed: false };
        t.folders = [...(t.folders ?? []), folder];
      }
      for (const track of tracks) track.folder = folder.id;
      dropEmptyFolders(t);
      return { timeline: t, label: `حطّيت ${tracks.length} ${tracks.length > 1 ? "مسارات" : "مسار"} في «${folder.name}»` };
    }

    case "update_folder": {
      const folder = (t.folders ?? []).find((f) => f.id === cmd.folderId) ?? fail("ما لقينا هذا المجلد.");
      if (cmd.patch.name != null) folder.name = String(cmd.patch.name).trim().slice(0, 40) || folder.name;
      if (cmd.patch.closed != null) folder.closed = !!cmd.patch.closed;
      return { timeline: t, label: cmd.patch.closed != null ? (folder.closed ? `طويت «${folder.name}»` : `فتحت «${folder.name}»`) : `سمّيت المجلد «${folder.name}»` };
    }

    case "remove_folder": {
      const folder = (t.folders ?? []).find((f) => f.id === cmd.folderId) ?? fail("ما لقينا هذا المجلد.");
      for (const track of t.tracks) if (track.folder === folder.id) delete track.folder;
      dropEmptyFolders(t);
      return { timeline: t, label: `فكّيت المجلد «${folder.name}» (مساراته باقية)` };
    }

    case "move_clips": {
      // every clip is lifted first, then each is put down: none lands on another that has not left yet
      const moves = cmd.moves.map((m) => {
        const { track: from, clip } = owned(t, m.clipId);
        const kind = from.kind === "audio" ? "audio" : trackFor(clip, assets);
        const to = editable(t, m.trackId);
        if (to.kind !== kind) fail(to.kind === "audio" ? "هذا المسار للصوت فقط." : to.kind === "text" ? "هذا المسار للنصوص فقط." : "هذا المسار للصور والفيديو.");
        if (to.kind === "text" && !sameSort(to, clip)) fail(clip.motion ? "عناصر الموشن تبقى على مسار الموشن." : "مسار الموشن لعناصر الموشن بس.");
        if (to.role === "fix" && from !== to) fail("المسار الأحمر ينرفع له مقطع مقطع.");
        return { from, to, clip, start: m.start };
      });
      if (!moves.length) fail("ما فيه مقاطع تتحرك.");
      for (const m of moves) m.from.clips = m.from.clips.filter((c) => c.id !== m.clip.id);
      for (const m of [...moves].sort((a, b) => a.start - b.start)) {
        if (m.to.role !== "fix") m.clip.fix = null;
        if (magnet(t, m.to)) insertMain(m.to, m.clip, m.start);
        else {
          m.clip.start = m.start;
          place(m.to, m.clip);
        }
      }
      for (const track of new Set(moves.flatMap((m) => [m.from, m.to]))) tidy(t, track);
      return { timeline: t, label: `حرّكت ${moves.length} مقاطع`, select: moves.map((m) => m.clip.id) };
    }

    case "set_ratio": {
      const r = RATIOS[cmd.ratio] ?? fail("مقاس غير معروف.");
      t.width = r.width;
      t.height = r.height;
      return { timeline: t, label: `المقاس ${cmd.ratio}` };
    }

    case "set_background": {
      if (!/^#[0-9a-f]{6}$/i.test(cmd.color)) fail("لون غير صحيح.");
      t.background = cmd.color;
      return { timeline: t, label: "غيّرت لون الخلفية" };
    }

    case "lift_fix": {
      const { track: from, clip } = owned(t, cmd.clipId);
      const a = clip.assetId ? assets.get(clip.assetId) : null;
      if (from.kind !== "video" || !a || a.kind !== "video") fail("ارفع جزءًا من فيديو.");
      if (from.role === "fix") fail("هذا الجزء على المسار الأحمر من قبل.");
      const red = roleTrack(t, "fix");
      if (red.locked) fail(`المسار «${red.name}» مقفول؛ افتح القفل أول.`);
      if (!free(red, clip.start, clipEnd(clip))) fail("فيه جزء ثاني بنفس المكان على المسار الأحمر.");
      // the main track must not close the gap the piece leaves behind
      if (magnet(t, from)) t.magnetic = false;
      from.clips = from.clips.filter((c) => c.id !== clip.id);
      tidy(t, from);
      clip.fix = { ...FRESH_FIX };
      clip.transition = null;
      red.clips = [...red.clips, clip].sort((x, y) => x.start - y.start);
      return { timeline: t, label: "رفعت جزءًا للمسار الأحمر", select: [clip.id] };
    }

    case "copy_cont": {
      const { track: from, clip } = owned(t, cmd.clipId);
      const a = clip.assetId ? assets.get(clip.assetId) : null;
      if (from.kind !== "video" || !a || a.kind !== "video") fail("الاستمرارية من مقطع فيديو.");
      if (from.role) fail("انسخ للأصفر من مسار عادي.");
      if (clip.out - clip.in < 2000) fail("مقطع الاستمرارية ثانيتين أو أكثر.");
      const yellow = roleTrack(t, "cont");
      if (!free(yellow, clip.start, clipEnd(clip))) fail("فيه مقطع ثاني بنفس المكان على المسار الأصفر.");
      const copy: Clip = { ...structuredClone(clip), id: newId("c"), fix: null, transition: null };
      yellow.clips = [...yellow.clips, copy].sort((x, y) => x.start - y.start);
      if (countClips(t) > LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      return { timeline: t, label: "نسخت للمسار الأصفر (استمرارية)", select: [copy.id] };
    }

    case "lay_effects": {
      const r = layEffects(t, cmd.clipId, cmd.assetId, cmd.made, new Set(cmd.replace));
      if (!r.laid) fail(FX_TEXT.gone);
      return { timeline: r.timeline, label: `${FX_TRACK_NAME} (${r.laid})` };
    }

    case "swap_effect": {
      const r = swapEffect(t, cmd.old, cmd.now);
      if (!r.swapped) fail(FX_TEXT.gone);
      return { timeline: r.timeline, label: FX_TEXT.redo };
    }

    case "swap_asset": {
      const a = assets.get(cmd.to) ?? fail("ما لقينا الملف الجديد.");
      const was = assets.get(cmd.from);
      if (was && was.kind !== a.kind) fail("الملف الجديد من نوع ثاني.");
      let n = 0;
      for (const tr of allTracks(t)) {
        if (tr.locked) continue;
        for (const c of tr.clips) {
          if (c.assetId !== cmd.from) continue;
          c.assetId = a.id;
          // the copy is as long as the original; a few ms less at its end never leaves a clip past it
          if (a.durationMs) c.out = Math.min(c.out, a.durationMs);
          n++;
        }
      }
      if (!n) fail("ما فيه مقاطع على التايملاين من هذا الملف.");
      return { timeline: t, label: `بدّلت ${n === 1 ? "المقطع" : `${n} مقاطع`} بالنسخة الجديدة` };
    }

    case "place_fixed": {
      const { track: red, clip } = findClip(t, cmd.clipId) ?? fail("ما لقينا الجزء.");
      if (red.role !== "fix") fail("هذا الجزء مو على المسار الأحمر.");
      const a = assets.get(cmd.assetId) ?? fail("ما لقينا الملف.");
      if (a.kind !== "video") fail("التعديل لازم يكون فيديو.");
      const green = roleTrack(t, "fixed");
      const len = clip.out - clip.in;
      const max = a.durationMs ?? len;
      const inMs = Math.round(Math.max(0, Math.min(Number(cmd.offset) || 0, max - LIMITS.minClipMs)));
      const made: Clip = {
        ...structuredClone(clip),
        id: newId("c"),
        assetId: a.id,
        in: inMs,
        out: Math.round(Math.min(max, inMs + len)),
        fix: null,
        transition: null,
      };
      const end = clipEnd(made);
      // a newer result replaces what was made for the same place
      green.clips = [...green.clips.filter((c) => clipEnd(c) <= made.start || c.start >= end), made].sort((x, y) => x.start - y.start);
      clip.fix = { ...(clip.fix ?? FRESH_FIX), state: "done" };
      // the original piece stays under it, quiet
      red.muted = true;
      if (countClips(t) > LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      return { timeline: t, label: "حطّيت التعديل على المسار الأخضر", select: [made.id] };
    }

    case "set_main_track": {
      const first = mainTrack(t);
      if (cmd.on) {
        delete t.noMain;
        if (first && first.name === "فيديو 1") first.name = "الرئيسي";
        return { timeline: t, label: "رجّعت المسار الرئيسي" };
      }
      t.noMain = true;
      t.magnetic = false;
      t.magnetAll = false;
      // it is a picture track like the others now, named like them
      if (first && first.name === "الرئيسي") first.name = "فيديو 1";
      return { timeline: t, label: "بدون مسار رئيسي: كل المسارات مثل بعض" };
    }

    case "mark_clips": {
      const p = cmd.patch;
      const found = cmd.clipIds.map((id) => findClip(t, id)).filter((f): f is NonNullable<typeof f> => !!f);
      if (!found.length) fail("ما لقينا هذي المقاطع.");
      if (p.label != null && !TRACK_COLORS.includes(p.label)) fail("لون غير معروف.");
      for (const { clip, track } of found) {
        if (p.off != null) {
          if (p.off) clip.off = true;
          else delete clip.off;
        }
        if (p.solo != null) {
          if (p.solo && track.kind === "video" && !clip.text) clip.solo = true;
          else delete clip.solo;
        }
        if (p.label !== undefined) {
          if (p.label) clip.label = p.label;
          else delete clip.label;
        }
      }
      const n = found.length;
      const what = n > 1 ? `${n} مقاطع` : "مقطعًا";
      const label = p.off != null ? (p.off ? `طفّيت ${what} مؤقتًا` : `شغّلت ${what}`) : p.solo != null ? (p.solo ? `سولو على ${what}` : `شلت السولو عن ${what}`) : p.label ? `لوّنت ${what}` : `شلت اللون عن ${what}`;
      return { timeline: t, label, select: found.map((f) => f.clip.id) };
    }

    case "pack_tracks": {
      const main = t.noMain ? null : mainTrack(t);
      // the tracks whose clips may change places: plain ones of this kind (not the main one, a locked one, the smart
      // edit's, the cameras kept for «بدّل الزاوية», or one that is off / soloed — those are someone's own choice)
      const lanes = t.tracks.filter((x) => x.kind === cmd.kind && x !== main && !x.locked && !x.role && !x.angles && !x.motion && !x.off && !x.solo && !x.hidden && !x.muted && !x.clips.some((c) => c.angle));
      const before = lanes.filter((x) => x.clips.length).length;
      if (before < 2) fail("ما فيه مسارات تنلمّ (يبي لها مسارين فيهم مقاطع على الأقل، غير الرئيسي والمقفول والمخفي).");
      const to = packLanes(lanes.flatMap((x, lane) => x.clips.map((c) => ({ id: c.id, lane, start: c.start, end: clipEnd(c) }))));
      const all = lanes.flatMap((x, lane) => x.clips.map((clip) => ({ clip, from: lane })));
      for (const x of lanes) x.clips = [];
      for (const { clip, from } of all) {
        const lane = to.get(clip.id) ?? from;
        // (a transition belongs to the cut with the next clip of its track: on another track it has no cut)
        if (lane !== from) clip.transition = null;
        lanes[lane].clips.push(clip);
      }
      for (const x of lanes) x.clips.sort((a, b) => a.start - b.start);
      const empty = new Set(lanes.filter((x) => !x.clips.length).map((x) => x.id));
      t.tracks = t.tracks.filter((x) => !empty.has(x.id));
      dropEmptyFolders(t);
      const after = lanes.length - empty.size;
      if (after >= before && !empty.size) return { timeline: t, label: "المسارات ملمومة من قبل: ما تنقص أكثر" };
      return { timeline: t, label: `لمّيت ${before} مسار في ${after}` };
    }

    case "set_magnetic": {
      if (cmd.on && t.noMain) fail("المغناطيس للمسار الرئيسي: رجّع المسار الرئيسي أول.");
      t.magnetic = cmd.on;
      if (!cmd.on) t.magnetAll = false;
      const main = mainTrack(t);
      if (main && cmd.on) main.clips = pack(main.clips);
      return { timeline: t, label: cmd.on ? "شغّلت المغناطيس" : "أطفأت المغناطيس" };
    }

    case "set_magnet_all": {
      if (cmd.on && t.noMain) fail("المغناطيس للمسار الرئيسي: رجّع المسار الرئيسي أول.");
      if (cmd.on && !t.magnetic) {
        t.magnetic = true;
        const main = mainTrack(t);
        if (main) main.clips = pack(main.clips);
      }
      t.magnetAll = cmd.on;
      return { timeline: t, label: cmd.on ? "شغّلت مغناطيس كل المسارات" : "رجّعت المغناطيس للمسار الرئيسي" };
    }

    case "remove_ranges": {
      // the spans, merged, from the end backwards (so earlier spans keep their times)
      const spans = (cmd.ranges ?? [])
        .map(([a, b]) => [Math.max(0, Math.round(Math.min(a, b))), Math.round(Math.max(a, b))] as [number, number])
        .filter(([a, b]) => b - a >= 20)
        .sort((x, y) => x[0] - y[0])
        .reduce<[number, number][]>((m, r) => {
          const last = m[m.length - 1];
          if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
          else m.push([r[0], r[1]]);
          return m;
        }, [])
        .reverse();
      if (!spans.length) fail("ما فيه أجزاء نشيلها.");
      let removed = 0;
      for (const [a, b] of spans) {
        for (const track of t.tracks) {
          const hit = track.clips.some((c) => c.start < b && clipEnd(c) > a);
          if (track.locked && (hit || track.clips.some((c) => c.start >= b))) fail(`المسار «${track.name}» مقفول؛ افتح القفل أول.`);
          const next: Clip[] = [];
          for (const c of track.clips) {
            const e = clipEnd(c);
            if (e <= a) next.push(c);
            else if (c.start >= b) next.push({ ...c, start: c.start - (b - a) });
            else next.push(...cutOut(c, a, b, assets));
          }
          track.clips = next.filter((c) => clipLength(c) >= LIMITS.minClipMs).sort((x, y) => x.start - y.start);
          if (magnet(t, track)) track.clips = pack(track.clips);
        }
        removed += b - a;
      }
      return { timeline: t, label: `شلت ${formatTime(removed)} (${spans.length} جزء)` };
    }

    case "retime": {
      const map = (cmd.map ?? [])
        .map(([a, b]) => [Math.round(Number(a)), Math.round(Number(b))] as [number, number])
        .filter(([a, b]) => Number.isFinite(a) && Number.isFinite(b) && a >= 0 && b >= 0 && b <= LIMITS.maxMs)
        .slice(0, 120);
      if (map.length < 1) fail("ما فيه نقاط توقيت.");
      for (let i = 1; i < map.length; i++) if (map[i][0] <= map[i - 1][0] || map[i][1] < map[i - 1][1]) fail("نقاط التوقيت لازم تكون مرتبة تصاعديًا.");
      const at = (x: number) => {
        if (x <= map[0][0]) return x + (map[0][1] - map[0][0]);
        for (let i = 1; i < map.length; i++) {
          const [a0, b0] = map[i - 1];
          const [a1, b1] = map[i];
          if (x <= a1) return Math.round(b0 + ((x - a0) * (b1 - b0)) / (a1 - a0));
        }
        const last = map[map.length - 1];
        return x + (last[1] - last[0]);
      };
      let moved = 0;
      for (const track of t.tracks) {
        if (track.locked && track.clips.length) fail(`المسار «${track.name}» مقفول؛ افتح القفل أول.`);
        for (const c of track.clips) {
          const s0 = c.start;
          const e0 = clipEnd(c);
          const s1 = at(s0);
          const e1 = at(e0);
          if (isStill(c, assets)) {
            // a text or a picture stretches: its motion points keep their place inside it
            const len0 = Math.max(1, e0 - s0);
            const len1 = Math.max(LIMITS.minClipMs, e1 - s1);
            c.keys = c.keys.map((k) => ({ ...k, t: Math.round(c.in + ((k.t - c.in) * len1) / len0) }));
            c.out = c.in + len1 * (c.speed || 1);
            c.words = c.words.map((w) => ({ ...w, s: Math.round((w.s * len1) / len0), e: Math.round((w.e * len1) / len0) }));
          }
          if (s1 !== s0) moved++;
          c.start = s1;
        }
        // sounds and videos keep their length: where two now overlap, the earlier one is cut at the later one's start
        track.clips.sort((a, b) => a.start - b.start);
        for (let i = 0; i + 1 < track.clips.length; i++) {
          const c = track.clips[i];
          const over = clipEnd(c) - track.clips[i + 1].start;
          if (over > 0 && c.ramp) setTimed(c, cutTimed(c, c.start, Math.max(c.start + LIMITS.minClipMs, clipEnd(c) - over)));
          else if (over > 0) c.out = Math.max(c.in + LIMITS.minClipMs * (c.speed || 1), c.out - over * (c.speed || 1));
        }
        tidy(t, track);
      }
      t.markers = t.markers.map(at).sort((a, b) => a - b);
      if (!moved) fail("ما تغيّر شي في التوقيت.");
      return { timeline: t, label: "ضبطت التوقيت على الصوت" };
    }

    case "multicam": {
      const ids = [...new Set(Array.isArray(cmd.cams) ? cmd.cams.map(String) : [])];
      if (ids.length < 2) fail("اختر كاميرتين على الأقل (مقاطع فيديو متزامنة).");
      if (ids.length > MULTICAM.maxCams) fail(`أكثر شي ${MULTICAM.maxCams} كاميرات.`);
      const cams = ids.map((id) => owned(t, id));
      for (const f of cams) {
        const a = f.clip.assetId ? assets.get(f.clip.assetId) : null;
        if (f.track.kind !== "video" || f.track.role || f.clip.text || f.clip.seq || f.clip.motion || !a || a.kind !== "video") fail("الكاميرات لازم تكون مقاطع فيديو.");
      }
      const wide = Number.isInteger(cmd.wide) && (cmd.wide as number) >= 0 && (cmd.wide as number) < cams.length ? (cmd.wide as number) : null;
      const sound = cmd.sound === "keep" ? "keep" : Number.isInteger(cmd.sound) && (cmd.sound as number) >= 0 && (cmd.sound as number) < cams.length ? (cmd.sound as number) : "follow";
      // the shots: in order, each inside its camera's clip, never overlapping
      const shots = (Array.isArray(cmd.shots) ? cmd.shots : []).map((s) => ({ cam: Number(s?.cam), from: Math.round(Number(s?.from)), to: Math.round(Number(s?.to)) }));
      if (!shots.length) fail("ما فيه لقطات.");
      if (shots.length > LIMITS.clips / 2) fail("اللقطات أكثر من المسموح.");
      let prevEnd = -Infinity;
      for (const s of shots) {
        const c = cams[s.cam]?.clip ?? fail("لقطة من كاميرا مو موجودة.");
        if (!Number.isFinite(s.from) || !Number.isFinite(s.to) || s.to - s.from < LIMITS.minClipMs) fail("لقطة أقصر من المسموح.");
        if (s.from < c.start - 2 || s.to > clipEnd(c) + 2) fail("لقطة برا وقت كاميرتها.");
        if (s.from < prevEnd - 2) fail("اللقطات متداخلة.");
        prevEnd = s.to;
      }
      // a run again on the same cameras: the cuts made from them before go (on whatever track they sit)
      const camIds = new Set(ids);
      let reuse: Track | null = null;
      for (const tr of t.tracks) {
        if (tr.angles || !tr.clips.some((c) => c.angle && camIds.has(c.angle))) continue;
        if (tr.locked) fail(`المسار «${tr.name}» مقفول؛ افتح القفل أول.`);
        tr.clips = tr.clips.filter((c) => !(c.angle && camIds.has(c.angle)));
        tidy(t, tr);
        reuse ??= tr;
      }
      // each camera alone on an «angles» track: hidden (the cuts show it) and quiet unless its sound carries the video
      cams.forEach((f, k) => {
        let tr = f.track;
        if (!tr.angles || tr.clips.length > 1) {
          tr.clips = tr.clips.filter((c) => c.id !== f.clip.id);
          tidy(t, tr);
          tr = newTrack(t, "video");
          tr.angles = true;
          tr.clips = [f.clip];
          f.track = tr;
        }
        tr.name = `كاميرا ${k + 1}${k === wide ? " (واسعة)" : ""}`;
        tr.hidden = true;
        tr.muted = sound !== k;
        tr.color = TRACK_COLORS[(8 + k * 2) % TRACK_COLORS.length];
      });
      const made: Clip[] = shots.map((s) => {
        const orig = cams[s.cam].clip;
        const c: Clip = { ...structuredClone(orig), id: newId("c"), start: s.from, ...timedFields(cutTimed(orig, s.from, s.to)), angle: orig.id, transition: null, fix: null };
        if (s.from > orig.start + 1) c.fadeIn = 0;
        if (s.to < clipEnd(orig) - 1) c.fadeOut = 0;
        c.volume = sound === "follow" ? orig.volume : 0;
        return c;
      });
      // edge to edge without overlapping (a millisecond of rounding goes to the later shot)
      for (let i = 1; i < made.length; i++) made[i].start = Math.max(made[i].start, clipEnd(made[i - 1]));
      if (countClips(t) + made.length > LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const from = made[0].start;
      const to = clipEnd(made[made.length - 1]);
      // where they go: the track the old cuts were on, else the main track when it is free there (and its magnet
      // keeps them in place), else a new picture track right above the main one (under what was drawn over it)
      const fits = (tr: Track | null | undefined): tr is Track => {
        if (!tr || tr.angles || tr.locked || tr.role || tr.kind !== "video" || !free(tr, from, to)) return false;
        if (!magnet(t, tr)) return true;
        const packed = pack([...tr.clips, ...made].map((c) => ({ ...c })));
        return made.every((c) => packed.find((x) => x.id === c.id)?.start === c.start);
      };
      const main = mainTrack(t);
      let target: Track;
      if (fits(reuse)) target = reuse;
      else if (fits(main)) target = main;
      else {
        target = newTrack(t, "video");
        target.name = "المونتاج";
        t.tracks = t.tracks.filter((x) => x !== target);
        const at = main ? t.tracks.indexOf(main) + 1 : 0;
        t.tracks.splice(at, 0, target);
      }
      target.clips = [...target.clips, ...made];
      tidy(t, target);
      const shown = new Set(shots.map((s) => s.cam)).size;
      return { timeline: t, label: `بدّلت الكاميرات تلقائيًا (${made.length} لقطة من ${shown} كاميرات)`, select: [made[0].id] };
    }

    case "multicam_cut": {
      const found = findClip(t, cmd.cam) ?? fail("ما لقينا هذي الكاميرا.");
      // (pressed on one of the cuts: the camera it was cut from)
      const cam = found.clip.angle ? (findClip(t, found.clip.angle) ?? fail("الكاميرا الأصلية لهذي اللقطة انحذفت.")) : found;
      const src = cam.clip;
      const a = src.assetId ? assets.get(src.assetId) : null;
      if (cam.track.kind !== "video" || src.text || src.seq || src.motion || !a || a.kind !== "video") fail("الكاميرا لازم تكون مقطع فيديو.");
      let at = Math.round(Number(cmd.at));
      if (!Number.isFinite(at) || at < src.start || at > clipEnd(src) - LIMITS.minClipMs) fail("هذي الكاميرا ما صوّرت هذي اللحظة.");
      // the track of the cuts: the one that holds them already, else a new one over every picture track
      let program = t.tracks.find((x) => x.kind === "video" && !x.angles && x.clips.some((c) => c.angle));
      if (program?.locked) fail(`المسار «${program.name}» مقفول؛ افتح القفل أول.`);
      if (!program) {
        program = newTrack(t, "video");
        program.name = "المونتاج";
        program.color = "#f59e0b";
      }
      const shot = (from: number, to: number, of: Clip): Clip => {
        const c: Clip = { ...structuredClone(of), id: newId("c"), start: from, ...timedFields(cutTimed(of, from, to)), angle: of.id, transition: null, fix: null, volume: 0, fadeIn: 0, fadeOut: 0 };
        delete c.off;
        delete c.solo;
        return c;
      };
      // pressed a breath before a cut that is already there: it is that cut that changes camera (a sliver of a shot
      // between the two would be refused — while cutting fast by the keys, that was an error at every near miss)
      const near = program.clips.find((c) => c.start <= at && clipEnd(c) > at);
      if (near && clipEnd(near) - at < LIMITS.minClipMs * 2 && clipEnd(near) <= clipEnd(src) - LIMITS.minClipMs) at = clipEnd(near);
      const on = program.clips.find((c) => c.start <= at && clipEnd(c) > at);
      if (on?.angle === src.id) return { timeline: t, label: "هذي الكاميرا هي المعروضة", select: [on.id] };
      const next = program.clips.find((c) => c.start > at);
      let from = at;
      let until = Math.min(clipEnd(src), next ? next.start : Infinity);
      if (on) {
        const onEnd = clipEnd(on);
        const origin = on.angle ? findClip(t, on.angle)?.clip : null;
        until = Math.min(clipEnd(src), onEnd);
        // right at the cut's start: the whole cut changes camera (no sliver of the old one is left)
        if (at - on.start < LIMITS.minClipMs * 2 && src.start <= on.start) from = on.start;
        const keepHead = from > on.start;
        const tail = until < onEnd - LIMITS.minClipMs && origin ? shot(until, onEnd, origin) : null;
        program.clips = program.clips.filter((c) => c.id !== on.id);
        if (keepHead) {
          // the cut that was showing ends here (its transition belonged to the cut after it, which is a new one now)
          setTimed(on, cutTimed(on, on.start, from));
          on.transition = null;
          program.clips.push(on);
        }
        if (tail) program.clips.push(tail);
      }
      if (until - from < LIMITS.minClipMs) fail("ما بقى وقت يكفي للقطة هنا.");
      if (countClips(t) + 2 > LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      const made = shot(from, until, src);
      program.clips.push(made);
      program.clips.sort((x, y) => x.start - y.start);
      // edge to edge (a millisecond of rounding goes to the later cut)
      for (let i = 1; i < program.clips.length; i++) if (program.clips[i].start < clipEnd(program.clips[i - 1])) program.clips[i].start = clipEnd(program.clips[i - 1]);
      return { timeline: t, label: `قطعت على ${cam.track.name}`, select: [made.id] };
    }

    case "multicam_plan": {
      const from = Math.round(Number(cmd.from));
      const to = Math.round(Number(cmd.to));
      if (!Number.isFinite(from) || !Number.isFinite(to) || to - from < LIMITS.minClipMs) fail("حدّد من وين لين وين.");
      const list = (Array.isArray(cmd.shots) ? cmd.shots : []).map((x) => ({ cam: String(x?.cam), from: Math.round(Number(x?.from)), to: Math.round(Number(x?.to)) })).sort((a, b) => a.from - b.from);
      if (!list.length) fail("ما فيه لقطات: ما فيه كاميرا مختارة صوّرت هذا الوقت.");
      if (list.length > LIMITS.clips / 2) fail("اللقطات أكثر من المسموح.");
      let end = from;
      const sources = list.map((x) => {
        const f = findClip(t, x.cam) ?? fail("لقطة من كاميرا مو موجودة.");
        const a = f.clip.assetId ? assets.get(f.clip.assetId) : null;
        if (f.track.kind !== "video" || f.clip.angle || f.clip.text || f.clip.seq || f.clip.motion || !a || a.kind !== "video") fail("الكاميرات لازم تكون مقاطع فيديو.");
        if (!Number.isFinite(x.from) || x.to - x.from < LIMITS.minClipMs) fail("لقطة أقصر من المسموح.");
        if (x.from < f.clip.start - 2 || x.to > clipEnd(f.clip) + 2) fail("لقطة برا وقت كاميرتها.");
        if (x.from < end - 2 || x.to > to + 2) fail("اللقطات متداخلة أو برا الوقت المحدد.");
        end = x.to;
        return f.clip;
      });
      let program = t.tracks.find((x) => x.kind === "video" && !x.angles && x.clips.some((c) => c.angle));
      if (program?.locked) fail(`المسار «${program.name}» مقفول؛ افتح القفل أول.`);
      if (!program) {
        program = newTrack(t, "video");
        program.name = "المونتاج";
        program.color = "#f59e0b";
      }
      // the cuts already inside the stretch go; one that crosses an edge keeps its part outside
      const kept: Clip[] = [];
      for (const c of program.clips) {
        const e = clipEnd(c);
        if (e <= from || c.start >= to) {
          kept.push(c);
          continue;
        }
        if (c.start < from - LIMITS.minClipMs) {
          const head = { ...structuredClone(c), id: newId("c"), ...timedFields(cutTimed(c, c.start, from)), transition: null };
          kept.push(head);
        }
        if (e > to + LIMITS.minClipMs) {
          const tail = { ...structuredClone(c), id: newId("c"), start: to, ...timedFields(cutTimed(c, to, e)) };
          kept.push(tail);
        }
      }
      const made = list.map((x, i): Clip => {
        const c: Clip = { ...structuredClone(sources[i]), id: newId("c"), start: x.from, ...timedFields(cutTimed(sources[i], x.from, x.to)), angle: sources[i].id, transition: null, fix: null, volume: 0, fadeIn: 0, fadeOut: 0 };
        delete c.off;
        delete c.solo;
        return c;
      });
      if (countClips(t) - program.clips.length + kept.length + made.length > LIMITS.clips) fail("وصلت لأكثر عدد من المقاطع في مشروع واحد.");
      program.clips = [...kept, ...made].sort((x, y) => x.start - y.start);
      for (let i = 1; i < program.clips.length; i++) if (program.clips[i].start < clipEnd(program.clips[i - 1])) program.clips[i].start = clipEnd(program.clips[i - 1]);
      const n = new Set(list.map((x) => x.cam)).size;
      return { timeline: t, label: `تقطيع ذكي: ${made.length} لقطة من ${n} كاميرات`, select: [made[0].id] };
    }

    case "move_track": {
      const track = t.tracks.find((x) => x.id === cmd.trackId) ?? fail("ما لقينا هذا المسار.");
      const i = t.tracks.indexOf(track);
      // (pictures are drawn bottom-up, so «up» is later in the list; sound is listed top-down)
      const step = (cmd.dir === "up") === (track.kind !== "audio") ? 1 : -1;
      const j = i + step;
      const other = t.tracks[j];
      const main = t.noMain ? null : mainTrack(t);
      if (!other || (other.kind === "audio") !== (track.kind === "audio")) fail(cmd.dir === "up" ? "هذا أعلى مسار." : "هذا أسفل مسار.");
      if (track === main || other === main) fail("المسار الرئيسي يبقى تحت. (اضغط «رئيسي» فوق عشان تصير كل المسارات مثل بعض.)");
      t.tracks[i] = other;
      t.tracks[j] = track;
      return { timeline: t, label: cmd.dir === "up" ? `رفعت «${track.name}»` : `نزّلت «${track.name}»` };
    }

    case "multicam_angle": {
      const { track, clip } = owned(t, cmd.clipId);
      if (!clip.angle) fail("هذي مو لقطة من «بدّل الكاميرات».");
      const span = angleSpan(t, clip) ?? fail("الكاميرا الأصلية لهذي اللقطة انحذفت.");
      const to = findClip(t, cmd.cam) ?? fail("ما لقينا هذي الكاميرا.");
      if (!to.track.angles) fail("هذي مو وحدة من الكاميرات المتزامنة.");
      if (to.clip.id === clip.angle) return { timeline: t, label: "نفس الزاوية", select: [clip.id] };
      const [a, b] = span;
      if (a < to.clip.start - 2 || b > clipEnd(to.clip) + 2) fail("هذي الكاميرا ما صوّرت هذي اللحظة كاملة.");
      const len = clipLength(clip);
      const src = to.clip;
      setTimed(clip, cutTimed(src, Math.max(a, src.start), Math.min(b, clipEnd(src))));
      // never longer than before (a millisecond of rounding), so nothing after it moves
      while (clipLength(clip) > len && clip.out - clip.in > LIMITS.minClipMs) clip.out -= 1;
      // the other camera's own look comes with it; the cut keeps its place, its transition and its fades
      Object.assign(clip, structuredClone({ assetId: src.assetId, transform: src.transform, keys: src.keys, fit: src.fit, crop: src.crop, blend: src.blend, key: src.key, grades: src.grades, color: src.color, bg: src.bg, fx: src.fx, shape: src.shape, sound: src.sound }));
      clip.volume = clip.volume > 0 ? src.volume : 0;
      clip.angle = src.id;
      tidy(t, track);
      return { timeline: t, label: `بدّلت الزاوية: ${to.track.name}`, select: [clip.id] };
    }

    case "use_template": {
      const known = new Set([...assets.keys()]);
      const made = readTimeline(cmd.timeline, known);
      if (!made.tracks.some((x) => x.clips.length)) fail("القالب فاضي.");
      t.width = made.width;
      t.height = made.height;
      t.background = made.background;
      t.magnetic = made.magnetic;
      t.magnetAll = made.magnetAll;
      t.markers = made.markers;
      t.tracks = made.tracks;
      return { timeline: t, label: `قالب: ${String(cmd.name ?? "").slice(0, 40) || "جاهز"}` };
    }

    case "close_gaps": {
      const track = cmd.trackId ? editable(t, cmd.trackId) : (mainTrack(t) ?? fail("ما فيه مسار رئيسي."));
      track.clips = pack(track.clips);
      return { timeline: t, label: "سكّرت الفراغات" };
    }
  }
  return fail("أمر غير معروف.");
}

/** The part of a clip outside [a, b) as one or two clips (the right one moved back to `a`). */
function cutOut(c: Clip, a: number, b: number, assets: Map<string, AssetInfo>): Clip[] {
  const out: Clip[] = [];
  const e = clipEnd(c);
  const still = isStill(c, assets);
  if (c.start < a) {
    const left = { ...structuredClone(c), out: still ? c.in + (a - c.start) * c.speed : Math.round(sourceTime(c, a)), transition: null, fadeOut: 0 };
    if (!still && c.ramp) setTimed(left, cutTimed(c, c.start, a));
    left.words = left.words.filter((w) => w.s < a - c.start);
    out.push(left);
  }
  if (e > b) {
    const shift = b - c.start;
    const right = { ...structuredClone(c), id: c.start < a ? newId("c") : c.id, start: a, fadeIn: 0 };
    if (still) right.out = c.in + (e - b) * c.speed;
    else if (c.ramp) setTimed(right, cutTimed(c, b, e));
    else right.in = Math.round(sourceTime(c, b));
    right.words = right.words.filter((w) => w.s >= shift).map((w) => ({ ...w, s: w.s - shift, e: w.e - shift }));
    out.push(right);
  }
  return out;
}

/** Applies several commands in order as one change (one undo step); stops at the first that can't be done. */
export function applyAll(timeline: Timeline, cmds: Command[], assets: Map<string, AssetInfo>, label?: string): Applied {
  let t = timeline;
  let last: Applied | null = null;
  const steps: string[] = [];
  // "$2" in a later command means the clip the 2nd command made (for scripts written before the ids exist)
  const made = new Map<string, string>();
  const resolve = (v: unknown): unknown =>
    typeof v === "string" && /^\$\d+$/.test(v) ? (made.get(v) ?? v) : Array.isArray(v) ? v.map(resolve) : v;
  for (const [i, raw] of cmds.entries()) {
    const c = Object.fromEntries(Object.entries(raw).map(([k, v]) => [k, k === "clipId" || k === "clipIds" || k === "trackId" ? resolve(v) : v])) as Command;
    const r = apply(t, c, assets);
    last = r;
    t = r.timeline;
    if (r.label) steps.push(r.label);
    if (r.select?.[0]) made.set(`$${i + 1}`, r.select[0]);
  }
  return { timeline: t, label: label ?? last?.label ?? "", select: last?.select, steps };
}
