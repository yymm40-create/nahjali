// «حيدرة كت» — the live preview. Sound files (and clips with worked sound) play through one Web Audio context:
// decoded once and scheduled sample-exact, with their volume, fades and ducking, and that context's clock is the
// preview's clock (on iPhone one tap unlocks it). Videos play their own sound from their <video> element (with the
// same volume, fades and ducking), so picture and sound never drift and a big file isn't downloaded twice. The
// pictures follow the clock, drawn on one canvas with the same drawFrame the export uses. Only clips near the playhead
// hold an element, so long projects stay light.

import { clipEnd, duration, gainAt, hasSoundFx, outsideCut, pictureTime, sourceTime, speedAt, voiceSpans, type Clip, type Timeline, type Track } from "@/lib/editor/model";
import { rampKey, rampSamples } from "@/lib/editor/ramp";
import { drawFrame, getPreviewScale, layersAt, setPreviewScale, shownLayers, type Frame } from "./render";
import { gradeView } from "./grade-gl";
import { Masker } from "./segment";
import { decodeWhole } from "./audio";
import { clipSound, soundKey } from "./voice";
import { stretch } from "./stretch";
import { nextRate } from "@/lib/editor/shuttle";

export interface PlayerAsset {
  id: string;
  kind: "video" | "audio" | "image";
  url: string | null;
  /** «النسخة الخفيفة»: a light copy kept on this device, played instead of a 4K original (never exported) */
  preview?: string | null;
  hasAudio: boolean;
  durationMs?: number | null;
  name?: string;
  width?: number | null;
  height?: number | null;
}

/** How far ahead clips get their element ready (so a cut doesn't wait), and how far around them it is kept. */
const AHEAD_MS = 2500;
const KEEP_MS = 6000;
/** The most the preview lets a playing picture drift from the sound before it is put back on time. */
const DRIFT_S = 0.5;
/** Past this the picture is nudged (played slightly faster or slower) back onto the sound. */
const NUDGE_S = 0.04;
/**
 * A clip about to begin starts playing this long before its first frame, out of sight and in step, so the cut lands
 * on a picture that is already running — a video started AT the cut shows its first frames late (the browser needs
 * a moment to get going), which on a track of short cuts is every cut a frame or two behind the sound.
 */
const PREROLL_MS = 450;
/** A picture with no sound of its own is put back in step firmly: from this far off (s), by up to a fifth of its speed. */
const TIGHT_S = 0.012;
/** The longest the last picture is kept on the screen while a video just cut to gets ready (ms). */
const HOLD_MS = 600;
/** After an edit, a playing video or sound further than this from its moment (s) is put back; nearer, it plays on. */
const HARD_S = 0.06;
/** A jump made while playing lands this far ahead (s × the rate): the film moves on while the browser seeks. */
const SEEK_LEAD_S = 0.08;
/** How far ahead clips' sound is scheduled. */
const SCHEDULE_MS = 3000;
/** Longer files keep playing their sound from their element (decoding hours of sound would fill the memory). */
const DECODE_MAX_MS = 20 * 60_000;

/** While a clip runs up to its cut, unseen and unheard, it may change speed this much to be exactly on time there. */
const RUNUP_NUDGE = 0.6;
/** How long a frame lasts (ms) until the video itself has told (see `presented`). */
const FRAME_MS = 1000 / 30;

/** A playing video's picture can be this much newer than its clock says. */
const DRAW_AHEAD_MS = 25;

type Media = HTMLVideoElement | HTMLAudioElement;
type FrameVideo = HTMLVideoElement & { requestVideoFrameCallback?: (cb: (now: number, meta: { mediaTime: number }) => void) => number };

export class Player {
  private ctx: CanvasRenderingContext2D;
  private tl: Timeline;
  private assets = new Map<string, PlayerAsset>();
  /** where a voice is heard (the ducking tracks go quieter there) */
  private spans: [number, number][] = [];
  private media = new Map<string, Media>();
  /**
   * The frame each video really has on it (ms in its source) and how long its frames last. Not `currentTime`: that is
   * the clock, and the picture of a video out of sight can be a third of a second behind it.
   */
  private presented = new WeakMap<Media, { at: number; length: number }>();
  private images = new Map<string, HTMLImageElement>();
  /** pictures the browser could not give us, with why (shown to the person once) */
  private imageTrouble = new Map<string, string>();
  /** pictures whose load failed (never drawn: drawing a broken picture throws) */
  private broken = new WeakSet<HTMLImageElement>();
  /** media that storage refused with CORS: loaded again plainly so they at least show */
  private plainSrc = new Set<string>();
  /** the page's way of telling the person about a picture that can't be shown */
  onTrouble: ((message: string) => void) | null = null;
  private host: HTMLDivElement;
  private raf = 0;
  private clock = { perf: 0, ms: 0 };
  private listeners = new Set<(ms: number, playing: boolean) => void>();
  ms = 0;
  playing = false;
  /** «J K L»: the speed and direction of playing (1 = normal forward; −1 backward; ±2, ±4, ±8 faster) */
  rate = 1;
  /** «عزل الشخص»: person masks, loaded the first time a clip asks for one */
  private masker = new Masker(() => this.draw());
  private maskAt = new Map<string, { t: number; sig: string; mask: HTMLCanvasElement | null }>();
  /** the sound: one context, the decoded files, and what is scheduled now */
  private ac: AudioContext | null = null;
  private anchor = { ctx: 0, ms: 0 };
  private sounds = new Map<string, AudioBuffer | "loading" | "failed">();
  private nodes = new Map<string, { src: AudioBufferSourceNode; gain: GainNode; key: string }>();
  /** clips' worked sound (noise reduction, effects): ready, being made, or not possible */
  private worked = new Map<string, AudioBuffer | "loading" | "failed">();
  /** a worked sound played faster or slower: stretched once with its pitch kept, by sound and speed */
  private stretched = new Map<string, AudioBuffer | "loading">();

  constructor(
    private canvas: HTMLCanvasElement,
    tl: Timeline,
  ) {
    this.ctx = canvas.getContext("2d")!;
    this.tl = tl;
    // media elements decode best when they are in the page (Safari); this box keeps them out of sight
    this.host = document.createElement("div");
    this.host.style.cssText = "position:fixed;left:-10px;top:-10px;width:1px;height:1px;overflow:hidden;opacity:0;pointer-events:none";
    document.body.appendChild(this.host);
    document.fonts?.ready.then(() => this.draw()).catch(() => {});
  }

  /** Called on every change of the timeline or the library. */
  update(tl: Timeline, assets: PlayerAsset[]) {
    this.tl = tl;
    this.assets = new Map(assets.map((a) => [a.id, a]));
    this.spans = voiceSpans(tl, (c) => !c.text && !!this.assets.get(c.assetId ?? "")?.hasAudio);
    this.fit();
    this.ms = Math.min(this.ms, duration(tl));
    // An edit while playing. Only one that changes what is HEARD starts the sound again from here (which holds the
    // film for a moment). A cut of «المونتاج» pressed while the film plays changes no sound: the film keeps its pace
    // — it used to stop 60 ms and jump the sound at every press, which made fast cutting a mess.
    const sound = soundSignature(tl);
    const sameSound = sound === this.soundSig;
    this.soundSig = sound;
    try {
      if (this.playing) {
        if (!sameSound) {
          this.stopSound();
          this.reanchor();
        }
        this.schedule();
      }
      this.sync(true);
    } catch (e) {
      console.warn("editor update", e);
    }
    this.draw();
  }

  subscribe(fn: (ms: number, playing: boolean) => void) {
    this.listeners.add(fn);
    return () => void this.listeners.delete(fn);
  }
  private emit() {
    for (const fn of this.listeners) fn(this.ms, this.playing);
  }

  /** (not clamped to the current length: a change about to arrive may make the timeline longer; update() clamps) */
  seek(ms: number) {
    this.ms = Math.max(0, Math.round(ms));
    this.clock = { perf: performance.now(), ms: this.ms };
    if (this.playing) {
      this.stopSound();
      this.reanchor();
      this.schedule();
    }
    this.sync(true);
    this.draw();
    this.emit();
  }

  /** Called from a tap or a key (the browser lets sound start only then). `rate` = the shuttle speed (1 = normal). */
  play(rate = 1) {
    const end = duration(this.tl);
    if (!end) return;
    this.rate = rate || 1;
    if (this.rate > 0 && this.ms >= end - 30) this.ms = 0;
    if (this.rate < 0 && this.ms <= 0) this.ms = end;
    if (this.playing) this.stopSound();
    this.playing = true;
    this.clock = { perf: performance.now(), ms: this.ms };
    if (!this.ac) {
      try {
        this.ac = new AudioContext({ latencyHint: "interactive" });
        // iPhone: sound even with the silent switch on (like a video app)
        const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
        if (session) session.type = "playback";
      } catch {
        this.ac = null;
      }
    }
    void this.ac?.resume().catch(() => {});
    this.reanchor();
    this.schedule();
    this.sync(true);
    cancelAnimationFrame(this.raf);
    this.raf = requestAnimationFrame(this.tick);
    this.emit();
  }

  pause() {
    this.playing = false;
    this.rate = 1;
    cancelAnimationFrame(this.raf);
    for (const m of this.media.values()) m.pause();
    this.stopSound();
    this.emit();
  }

  /** The sound clock now matches the preview's moment (a moment from now, so nothing starts in the past). */
  /** what is heard, as of the last update (see soundSignature) */
  private soundSig = "";

  private reanchor() {
    if (this.ac) this.anchor = { ctx: this.ac.currentTime + 0.06, ms: this.ms };
  }

  private stopSound() {
    for (const { src } of this.nodes.values()) {
      try {
        src.onended = null;
        src.stop();
      } catch {
        /* never started */
      }
    }
    this.nodes.clear();
  }

  /** A file's decoded sound (decoded the first time it is asked for; null until ready or when it can't be). */
  private soundOf(a: PlayerAsset) {
    const had = this.sounds.get(a.id);
    if (had instanceof AudioBuffer) return had;
    if (had) return null;
    this.sounds.set(a.id, "loading");
    decodeWhole(a.url!).then(
      (b) => {
        this.sounds.set(a.id, b);
        if (this.playing) this.schedule();
      },
      () => this.sounds.set(a.id, "failed"),
    );
    return null;
  }

  /**
   * The clip's worked sound once it is ready (made the first time it is asked for); until then the plain sound
   * plays, and it switches over as soon as it is ready.
   */
  private workedOf(c: Clip, a: PlayerAsset) {
    const key = soundKey(a.url!, c);
    const had = this.worked.get(key);
    if (had instanceof AudioBuffer) return { buf: had, key };
    if (!had) {
      this.worked.set(key, "loading");
      clipSound(a.url!, c).then(
        (b) => {
          this.worked.set(key, b);
          if (this.worked.size > 12) this.worked.delete(this.worked.keys().next().value!);
          // playing the plain sound of this clip now: swap it
          const n = this.nodes.get(c.id);
          if (n && this.playing) {
            try {
              n.src.onended = null;
              n.src.stop();
            } catch {
              /* ended */
            }
            this.nodes.delete(c.id);
            this.schedule();
          }
        },
        () => this.worked.set(key, "failed"),
      );
    }
    return null;
  }

  /**
   * Does this clip's sound come from Web Audio (else from its element)? Only once its decoded sound is ready and the
   * sound clock runs: until then (a big file still loading, a browser that keeps the context asleep) the element
   * plays it, so the sound is never missing.
   */
  private webSound(clip: Clip, a: PlayerAsset) {
    if (!this.ac || this.ac.state !== "running" || !a.hasAudio || a.kind === "image") return false;
    // a video's own sound plays from its element (the picture and the sound of one stream never drift apart, and the
    // whole file isn't downloaded a second time while it streams: that is what made big videos stutter); Web Audio
    // takes sound files, clips whose sound is worked (noise reduction, effects) and clips turned up past 100%
    if (a.kind === "video" && !hasSoundFx(clip) && clip.volume <= 1) return false;
    const len = a.durationMs ?? 0;
    if ((len && len > DECODE_MAX_MS) || clip.out - clip.in > DECODE_MAX_MS) return false;
    return !!this.bufferOf(clip, a);
  }

  /**
   * The sound Web Audio plays for a clip: its worked sound when it has effects and that is ready, else the file's.
   * A clip faster or slower than ×1 never plays here at a changed rate (that changes the voice's pitch, the "chipmunk"
   * sound): its plain sound is left to its element, which the browser plays at that speed keeping the pitch — the
   * same engine YouTube's speed button uses — and its worked sound is first stretched with its pitch kept.
   */
  private bufferOf(clip: Clip, a: PlayerAsset) {
    const worked = hasSoundFx(clip) ? this.workedOf(clip, a) : null;
    if (worked) {
      // «منحنى السرعة»: the worked sound stretched along the clip's curve (pitch kept), whole clip at once
      if (clip.ramp) {
        const buf = this.rampedOf(worked.buf, worked.key, clip);
        return buf ? { buf, worked: { ...worked, key: `${worked.key}@${rampKey(clip.ramp)}` } } : null;
      }
      if (clip.speed === 1) return { buf: worked.buf, worked };
      const buf = this.stretchedOf(worked.buf, worked.key, clip.speed);
      return buf ? { buf, worked: { ...worked, key: `${worked.key}@${clip.speed}` } } : null;
    }
    // (a plain sound on a speed curve plays from its element too, its rate following the curve)
    if (clip.ramp) return null;
    if (clip.speed !== 1) return null;
    const buf = this.soundOf(a);
    return buf ? { buf, worked: null } : null;
  }

  /** A worked sound at another speed, its pitch kept (made once, a moment after it is first asked for). */
  private stretchedOf(buf: AudioBuffer, key: string, speed: number) {
    const k = `${key}@${speed}`;
    const had = this.stretched.get(k);
    if (had instanceof AudioBuffer) return had;
    if (!had && this.ac) {
      this.stretched.set(k, "loading");
      const ac = this.ac;
      setTimeout(() => {
        const chs = Array.from({ length: buf.numberOfChannels }, (_, ch) => buf.getChannelData(ch));
        const outLen = Math.max(1, Math.round(buf.length / speed));
        const out = stretch(chs, 0, speed, outLen, buf.sampleRate);
        const made = ac.createBuffer(out.length, outLen, buf.sampleRate);
        out.forEach((d, ch) => made.copyToChannel(d as Float32Array<ArrayBuffer>, ch));
        this.stretched.set(k, made);
        if (this.stretched.size > 8) this.stretched.delete(this.stretched.keys().next().value!);
      }, 0);
    }
    return null;
  }

  /** A worked sound played along a clip's speed curve, its pitch kept (made once, a moment after it is first asked for). */
  private rampedOf(buf: AudioBuffer, key: string, clip: Clip) {
    const k = `${key}@${rampKey(clip.ramp!)}`;
    const had = this.stretched.get(k);
    if (had instanceof AudioBuffer) return had;
    if (!had && this.ac) {
      this.stretched.set(k, "loading");
      const ac = this.ac;
      const c = { ...clip };
      setTimeout(() => {
        const chs = Array.from({ length: buf.numberOfChannels }, (_, ch) => buf.getChannelData(ch));
        const outLen = Math.max(1, Math.round(((clipEnd(c) - c.start) / 1000) * buf.sampleRate));
        const out = stretch(chs, 0, c.speed, outLen, buf.sampleRate, rampSamples(c, c.start, buf.sampleRate));
        const made = ac.createBuffer(out.length, outLen, buf.sampleRate);
        out.forEach((d, ch) => made.copyToChannel(d as Float32Array<ArrayBuffer>, ch));
        this.stretched.set(k, made);
        if (this.stretched.size > 8) this.stretched.delete(this.stretched.keys().next().value!);
      }, 0);
    }
    return null;
  }

  /** Every clip heard in the next few seconds gets its sound scheduled once (volume, fades and ducking as ramps). */
  private schedule() {
    const ac = this.ac;
    if (!ac || !this.playing || this.rate !== 1) return;
    const ms = this.ms;
    for (const track of this.tl.tracks) {
      if (track.muted || track.kind === "text") continue;
      for (const c of track.clips) {
        if (this.nodes.has(c.id) || c.volume <= 0 || !c.assetId) continue;
        const end = clipEnd(c);
        if (end <= ms || c.start > ms + SCHEDULE_MS) continue;
        const a = this.assets.get(c.assetId);
        if (!a?.url || !this.webSound(c, a)) continue;
        const { buf, worked } = this.bufferOf(c, a)!;
        // from where the clip is now (or its start, if it is still to come)
        let from = Math.max(ms, c.start);
        let when = this.anchor.ctx + (from - this.anchor.ms) / 1000;
        if (when < ac.currentTime) {
          from += (ac.currentTime - when) * 1000 + 20;
          when = ac.currentTime + 0.02;
        }
        if (from >= end) continue;
        const src = ac.createBufferSource();
        // always ×1 here: a clip at another speed reaches this point only as a sound already stretched to it (pitch kept)
        src.buffer = buf;
        const gain = ac.createGain();
        src.connect(gain).connect(ac.destination);
        if (c.fadeIn || c.fadeOut || track.duck) {
          gain.gain.setValueAtTime(gainAt(track, c, from, this.spans), when);
          for (let t = from + 50; t < end; t += 50) gain.gain.linearRampToValueAtTime(gainAt(track, c, t, this.spans), when + (t - from) / 1000);
        } else gain.gain.value = c.volume;
        // Safari refuses a start past the sound's end or a zero length (Chrome lets them pass): those clips stay quiet
        // (a worked sound starts at the clip's own beginning)
        // (a worked sound on a speed curve is already laid out on the timeline: its offset is the time into the clip)
        const offset = worked && c.ramp ? Math.max(0, (from - c.start) / 1000) : Math.max(0, (sourceTime(c, from) - (worked ? c.in : 0)) / 1000) / c.speed;
        const length = (end - from) / 1000;
        if (!(offset < buf.duration && length > 0.001)) {
          src.disconnect();
          continue;
        }
        try {
          src.start(when, offset, Math.min(length, buf.duration - offset));
        } catch (e) {
          console.warn("editor sound", e);
          src.disconnect();
          continue;
        }
        src.onended = () => {
          if (this.nodes.get(c.id)?.src === src) this.nodes.delete(c.id);
        };
        this.nodes.set(c.id, { src, gain, key: worked?.key ?? "" });
      }
    }
  }

  toggle() {
    if (this.playing) this.pause();
    else this.play();
  }

  /**
   * «J» / «L»: plays that way; pressed again while already playing that way, twice as fast (up to ×8); the other
   * key turns around at normal speed. Backward plays the pictures only (no sound), like every editor's shuttle.
   */
  shuttle(dir: 1 | -1) {
    this.play(nextRate(this.rate, this.playing, dir));
  }

  destroy() {
    this.pause();
    void this.ac?.close().catch(() => {});
    for (const m of this.media.values()) release(m);
    this.media.clear();
    this.host.remove();
    this.listeners.clear();
  }

  private tick = (now: number) => {
    if (!this.playing) return;
    // the sound's clock leads (the pictures follow it); without Web Audio — or shuttling at another speed — the
    // page's clock
    if (this.rate === 1 && this.ac && this.ac.state === "running") this.ms = Math.max(this.anchor.ms, Math.round(this.anchor.ms + (this.ac.currentTime - this.anchor.ctx) * 1000));
    else {
      this.ms = Math.round(this.clock.ms + (now - this.clock.perf) * this.rate);
      if (this.ac) this.reanchor();
    }
    this.clock = { perf: now, ms: this.ms };
    this.schedule();
    const end = duration(this.tl);
    if (this.ms >= end || this.ms <= 0 && this.rate < 0) {
      this.ms = this.rate < 0 ? 0 : end;
      this.draw();
      this.pause();
      return;
    }
    this.sync(false);
    this.draw();
    this.emit();
    this.raf = requestAnimationFrame(this.tick);
  };

  /** The moment shown: at the very end the last frame stays on screen (not a black one). */
  private shown() {
    const end = duration(this.tl);
    return end > 0 && this.ms >= end ? end - 1 : this.ms;
  }

  /** A file's kind and size, for «is this clip hiding what is under it». */
  private assetOf = (id: string) => this.assets.get(id);

  /** Media clips on screen now (two during a transition). */
  private active() {
    return layersAt(this.tl, this.shown()).flatMap((l) => ("clip" in l && !l.clip.text ? [l] : []));
  }

  /** Every media clip near the playhead gets its element, at the right moment, playing or paused. */
  private sync(hard: boolean) {
    const ms = this.shown();
    const wanted = new Set<string>();
    // a clip in a transition shows a held frame (its first before the cut, its last after it)
    const held = new Map<string, number>();
    for (const l of layersAt(this.tl, ms)) if ("clip" in l && (ms < l.clip.start || ms >= clipEnd(l.clip))) held.set(l.clip.id, l.ms);
    // Only what is SEEN gets a decoder: a clip wholly covered by the one over it (cameras stacked on one another), or
    // on a hidden track, has no element at all — it used to play like the rest, and thirty videos decoding at once is
    // what froze the editor. The clip the top one will uncover when it ends is made ready a moment before, paused on
    // the frame it will show.
    const all = layersAt(this.tl, ms);
    const top = shownLayers(this.tl, ms, this.assetOf);
    const seen = new Set(top.flatMap((l) => ("clip" in l ? [l.clip.id] : [])));
    const warm = new Map<string, number>();
    const cover = all.length > top.length ? top[0] : null;
    if (cover && "clip" in cover) {
      const opens = clipEnd(cover.clip);
      if (opens - ms < AHEAD_MS) for (const l of shownLayers(this.tl, opens, this.assetOf)) if ("clip" in l && !seen.has(l.clip.id)) warm.set(l.clip.id, opens);
    }
    // A covered video whose own sound is on still has to be heard. One or two of them keep their video (a podcast's
    // second camera: nothing changes). Three or more — every camera of a shoot left with its sound on — play their
    // sound from a sound-only element: the browser reads the same file and decodes none of its picture.
    const unseen = (track: Track, clip: Clip, a: PlayerAsset) => track.kind !== "audio" && a.kind === "video" && ms >= clip.start && ms < clipEnd(clip) && !seen.has(clip.id) && !held.has(clip.id) && !warm.has(clip.id);
    const sounding = (track: Track, clip: Clip, a: PlayerAsset) => a.hasAudio && !track.muted && clip.volume > 0 && !this.webSound(clip, a);
    let unseenHeard = 0;
    for (const track of this.tl.tracks) for (const clip of track.clips) {
      const a = clip.assetId ? this.assets.get(clip.assetId) : null;
      if (a?.url && !clip.text && unseen(track, clip, a) && sounding(track, clip, a)) unseenHeard++;
    }
    const lean = unseenHeard >= 3;
    for (const track of this.tl.tracks) {
      for (const clip of track.clips) {
        if (clip.text || !clip.assetId) continue;
        const a = this.assets.get(clip.assetId);
        if (!a?.url) continue;
        if (a.kind === "image") {
          if (track.kind !== "audio" && !this.images.has(a.id)) this.loadImage(a);
          continue;
        }
        const end = clipEnd(clip);
        if (end < ms - KEEP_MS || clip.start > ms + KEEP_MS) continue;
        const on = ms >= clip.start && ms < end;
        // a picture nobody sees: no element (its sound plays through Web Audio; the rare file whose sound only the
        // element can play keeps it)
        const picture = track.kind !== "audio" && a.kind === "video";
        const heard = on && sounding(track, clip, a);
        const showing = !picture || seen.has(clip.id) || held.has(clip.id) || heard;
        if (picture && !heard && (track.hidden || (on && !showing && !warm.has(clip.id)))) continue;
        wanted.add(clip.id);
        const soon = !on && clip.start > ms && clip.start - ms < AHEAD_MS;
        if (!on && !soon && !held.has(clip.id) && !this.media.has(clip.id)) continue;
        const m = this.element(clip, a, lean && heard && unseen(track, clip, a));
        // the sound plays through Web Audio; the element only shows the picture (unless its sound can't be decoded)
        const gain = on && !this.webSound(clip, a) ? gainAt(track, clip, ms, this.spans) : 0;
        // a video still short of its first moment (it got going late) is not heard yet: what it says there was cut away
        const early = on && this.playing && this.rate > 0 && ms - clip.start < HOLD_MS && m.currentTime * 1000 < clip.in - 5;
        m.muted = track.muted || gain <= 0 || early;
        m.volume = Math.min(1, Math.max(0, gain));
        // (covered for a moment more: it waits on the frame it will show when the clip over it ends)
        // about to begin and it will be seen: it runs up to its first frame (see PREROLL_MS)
        const lead = clip.start - ms;
        const startRate = soon ? speedAt(clip, clip.start) : 1;
        const pre = soon && picture && this.playing && this.rate === 1 && lead <= PREROLL_MS && clip.in - lead * startRate >= 0 && !held.has(clip.id) && shownLayers(this.tl, clip.start, this.assetOf).some((l) => "clip" in l && l.clip.id === clip.id);
        // (while it waits, it sits where the run-up begins, so the run-up starts without a jump)
        const runUp = soon && picture && clip.in - PREROLL_MS * startRate >= 0;
        const at = (pre ? clip.in - lead * startRate : runUp && !held.has(clip.id) ? clip.in - Math.min(lead, PREROLL_MS) * startRate : on && !showing ? pictureTime(clip, warm.get(clip.id) ?? ms) : on ? pictureTime(clip, ms) : held.has(clip.id) ? pictureTime(clip, held.get(clip.id)!) : pictureTime(clip, clip.start)) / 1000;
        // forward the element plays (faster when shuttling, up to the browser's limit); backward it is stepped frame
        // by frame like a scrub (no browser plays a video backward)
        const live = pre || (on && showing && this.playing && this.rate > 0);
        // («منحنى السرعة»: the rate follows the curve at this moment)
        let rate = (pre ? startRate : speedAt(clip, ms)) * (this.rate > 0 ? this.rate : 1);
        if (live) {
          // a picture a little behind or ahead catches up by playing a touch faster or slower (a jump only when far off:
          // jumping every few seconds is what made the preview stutter)
          const off = m.currentTime - at;
          // (after an edit: put back only what is really off — a video or sound already in step is left to play, a
          // jump of it is heard; a picture with no sound of its own lands a little ahead, the film moves on meanwhile)
          if (Math.abs(off) > (hard ? HARD_S : DRIFT_S) * rate) seekTo(m, at + (m.muted ? SEEK_LEAD_S * rate : 0));
          // (nobody sees or hears the run-up: it catches up fast, so the cut lands on its very first frame)
          else if (pre) rate *= 1 - Math.max(-RUNUP_NUDGE, Math.min(RUNUP_NUDGE, off * 5));
          // (a picture whose sound is not its own — a cut, a muted camera — may change speed freely: nothing is heard)
          else if (m.muted ? Math.abs(off) > TIGHT_S : Math.abs(off) > NUDGE_S * this.rate) rate *= 1 - (m.muted ? Math.max(-0.2, Math.min(0.2, off * 1.5)) : Math.max(-0.03, Math.min(0.03, off * 0.5)));
          if (m.paused) m.play().catch(() => {});
        }
        rate = Math.min(16, Math.max(0.0625, rate));
        if (Math.abs(m.playbackRate - rate) > 0.001) m.playbackRate = rate;
        if (!live) {
          if (!m.paused) m.pause();
          if (Math.abs(m.currentTime - at) > 0.02) seekTo(m, at);
        }
      }
    }
    for (const [id, m] of this.media) {
      if (!wanted.has(id)) {
        release(m);
        this.media.delete(id);
      }
    }
  }

  private element(clip: Clip, a: PlayerAsset, soundOnly = false): Media {
    // a 4K video plays its light copy here (the export still reads the original)
    const src = (a.kind === "video" && a.preview) || a.url!;
    // (`soundOnly`: a video nobody sees but whose sound is on — a sound element, no picture decoded)
    const tag = a.kind === "video" && !soundOnly ? "VIDEO" : "AUDIO";
    let m = this.media.get(clip.id);
    if (m && m.dataset.src === src && m.tagName === tag) return m;
    if (m) release(m);
    m = document.createElement(tag === "VIDEO" ? "video" : "audio");
    // a file storage refused with CORS before: plainly (it shows and plays; only the export may refuse it)
    if (!this.plainSrc.has(src)) m.crossOrigin = "anonymous";
    const el = m;
    el.addEventListener("error", () => {
      // a file of the computer (the desktop program serves it with CORS): the only way it fails is that it is not there
      // any more — moved with its folder, renamed or deleted — never a storage's CORS
      if (src.startsWith("haidara-media:")) {
        this.trouble(a, `ما لقيت «${a.name ?? ""}» في مكانه على جهازك: انتقل مجلده أو تغيّر اسمه. من «الوسائط» اضغط «اربط الملفات من جديد» واختر مجلدها الجديد.`);
        return;
      }
      if (!el.crossOrigin || this.plainSrc.has(src)) {
        this.trouble(a, `ما قدر المتصفح يشغّل «${a.name ?? ""}»؛ قد يكون الملف تالفًا أو رابطه انتهى. جرّب تحديث الصفحة.`);
        return;
      }
      this.plainSrc.add(src);
      this.trouble(a, "مخزن الملفات ما سمح لهذا العنوان (CORS): شغّلت الملف بدونه عشان يطلع، لكن التصدير قد يرفضه. أضف عنوان الموقع في إعدادات CORS للمخزن (R2).");
      if (this.media.get(clip.id) === el) {
        release(el);
        this.media.delete(clip.id);
        this.sync(true);
        this.draw();
      }
    });
    m.preload = "auto";
    if (m instanceof HTMLVideoElement) m.playsInline = true;
    // a faster or slower clip keeps its voice's pitch (older Safari and Firefox know it by their own prefixed name)
    m.preservesPitch = true;
    Object.assign(m, { webkitPreservesPitch: true, mozPreservesPitch: true });
    m.dataset.src = src;
    m.src = src;
    // while paused, a frame that arrives after a seek is drawn straight away
    const redraw = () => !this.playing && this.draw();
    m.addEventListener("seeked", redraw);
    m.addEventListener("loadeddata", redraw);
    this.host.appendChild(m);
    this.media.set(clip.id, m);
    if (m instanceof HTMLVideoElement) this.watchFrames(m);
    return m;
  }

  /**
   * Keeps `presented` up to date. Asking for every frame also makes the browser keep an unseen video's picture up with
   * its clock (left alone it refreshes one only about four times a second, so a cut opened on a frame from before it).
   */
  private watchFrames(v: FrameVideo) {
    if (!v.requestVideoFrameCallback) return;
    const next = (_: number, meta: { mediaTime: number }) => {
      if (!v.dataset.src || !v.isConnected) return;
      const at = meta.mediaTime * 1000;
      const had = this.presented.get(v);
      const step = had ? at - had.at : 0;
      // (frames can be skipped, never shortened: the smallest step seen is a frame's length)
      const length = Math.min(had?.length ?? FRAME_MS, step > 5 ? step : FRAME_MS);
      this.presented.set(v, { at, length });
      v.requestVideoFrameCallback!(next);
    };
    v.requestVideoFrameCallback(next);
  }

  /** Is the picture on this video now one that was cut away from the clip (before its first frame, or after its last)? */
  private trimmed(clip: Clip, m: HTMLVideoElement) {
    // (what gets drawn can already be the next frame, a moment before the video tells of it; one paused on its last
    // frame, in a transition, stays there)
    if (!m.paused && m.currentTime * 1000 + DRAW_AHEAD_MS * m.playbackRate >= clip.out) return 1;
    const f = this.presented.get(m);
    return f ? outsideCut(clip, f.at, f.length) : 0;
  }

  /**
   * A picture of the library: loaded with CORS (so the frame can be exported); when that is refused, loaded again
   * plainly so it at least shows; when it still fails, the person is told why instead of a silent empty frame.
   */
  private loadImage(a: PlayerAsset) {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.onload = () => this.draw();
    img.onerror = () => {
      this.broken.add(img);
      const plain = new Image();
      plain.onload = () => {
        this.images.set(a.id, plain);
        this.trouble(a, "تحمّلت الصورة بدون إذن المشاركة (CORS) من مخزن الملفات؛ تظهر هنا لكن التصدير قد يرفضها. راجع إعدادات CORS للمخزن.");
        this.draw();
      };
      plain.onerror = () => {
        this.broken.add(plain);
        this.trouble(a, `ما قدر المتصفح يحمّل الصورة «${a.name ?? ""}»${a.width && a.height && a.width * a.height > 16_000_000 ? ` — حجمها ${a.width}×${a.height} أكبر من ما تتحمله المتصفحات؛ صغّرها وارفعها من جديد` : "؛ قد يكون الملف تالفًا أو رابطه انتهى. جرّب تحديث الصفحة"}.`);
        this.draw();
      };
      plain.src = a.url!;
    };
    img.src = a.url!;
    this.images.set(a.id, img);
  }

  private trouble(a: PlayerAsset, message: string) {
    if (this.imageTrouble.has(a.id)) return;
    this.imageTrouble.set(a.id, message);
    console.warn("editor image", a.id, message);
    this.onTrouble?.(message);
  }

  private frameOf = (clip: Clip): Frame | null => {
    const a = clip.assetId ? this.assets.get(clip.assetId) : null;
    if (!a) return null;
    let f: Frame | null = null;
    let t = 0;
    if (a.kind === "image") {
      const img = this.images.get(a.id);
      // a picture the browser gives no size for (an SVG with none, or a decode it refuses) is drawn at its stored size
      f = !img || this.broken.has(img) ? null : img.complete && img.naturalWidth ? { img, width: img.naturalWidth, height: img.naturalHeight } : img.complete && a.width && a.height && !this.imageTrouble.has(a.id) ? { img, width: a.width, height: a.height } : null;
    } else {
      const m = this.media.get(clip.id);
      if (m instanceof HTMLVideoElement && m.readyState >= 2) {
        // (a video over another one, not at its first frame yet, waits unseen; the one that fills the frame is held
        // by `holding`)
        if (this.playing && this.rate > 0 && this.ms - clip.start < HOLD_MS && this.trimmed(clip, m) < 0 && this.baseClip()?.id !== clip.id) return null;
        f = { img: m, width: m.videoWidth, height: m.videoHeight };
        t = m.currentTime;
      }
    }
    if (f && clip.bg) f.mask = this.mask(clip.id, f, t);
    return f;
  };

  /** The person mask of a clip's current frame (worked out again only when the frame changed). */
  private mask(id: string, f: Frame, t: number) {
    if (!this.masker.ready) {
      void this.masker.load();
      return null;
    }
    const bg = this.tl.tracks.flatMap((k) => k.clips).find((c) => c.id === id)?.bg;
    const sig = `${bg?.shrink ?? 0}:${bg?.steady ?? 0}`;
    const had = this.maskAt.get(id);
    if (had && had.t === t && had.sig === sig && had.mask) return had.mask;
    let mask: HTMLCanvasElement | null = null;
    try {
      mask = this.masker.maskOf(id, f.img, f.width, f.height, { shrink: bg?.shrink, steady: bg?.steady, t });
    } catch {
      mask = null;
    }
    this.maskAt.set(id, { t, sig, mask });
    return mask;
  }

  /** The canvas at the project's size × «جودة العرض» (drawn in the project's units whatever its pixels). */
  private fit(): boolean {
    const q = getPreviewScale();
    const w = Math.max(2, Math.round(this.tl.width * q)),
      h = Math.max(2, Math.round(this.tl.height * q));
    const changed = this.canvas.width !== w || this.canvas.height !== h;
    if (changed) {
      this.canvas.width = w;
      this.canvas.height = h;
    }
    this.ctx.setTransform(w / this.tl.width, 0, 0, h / this.tl.height, 0, 0);
    // (resizing a canvas empties it: there is no picture on it to keep)
    return changed;
  }

  /** «جودة العرض»: كاملة، نص، ربع، ثمن. */
  setQuality(q: number) {
    setPreviewScale(q);
    this.fit();
    this.draw();
  }

  /** the screen has a picture on it; and since when it is being kept while the next video loads */
  private painted = false;
  private heldSince = 0;

  /**
   * A cut pressed while the film plays: the video it cuts to needs a moment to open and find its frame, and until
   * then there is nothing of it to draw — the screen went black (or showed the file's first frame) at every press.
   * The picture that is on stays instead, for at most HOLD_MS, until the new one is ready. The same when it has a
   * picture, but one from the part that was cut away. And the same while paused, moving from clip to clip.
   */
  private holding() {
    if (!this.painted) return false;
    const base = this.baseClip();
    const m = base && this.media.get(base.id);
    if (!base || (m instanceof HTMLVideoElement && m.readyState >= 2 && !m.seeking && !(this.playing && this.trimmed(base, m)))) {
      this.heldSince = 0;
      return false;
    }
    const now = performance.now();
    if (!this.heldSince) {
      this.heldSince = now;
      // (paused, nothing draws again by itself: a video that never gets ready must not keep the old picture for good)
      if (!this.playing) setTimeout(() => !this.playing && this.draw(), HOLD_MS + 20);
    }
    return now - this.heldSince < HOLD_MS;
  }

  /** The video that fills the bottom of what is seen now (null when that is a picture, a text or nothing). */
  private baseClip(): Clip | null {
    const base = shownLayers(this.tl, this.shown(), this.assetOf)[0];
    if (!base || !("clip" in base) || base.clip.text || !base.clip.assetId || this.assets.get(base.clip.assetId)?.kind !== "video") return null;
    return base.clip;
  }

  draw() {
    // one frame that can't be drawn (a picture the browser isn't ready to give) must never break the page
    try {
      const emptied = this.fit();
      if (this.holding() && !emptied) return;
      drawFrame(this.ctx, this.tl, this.shown(), this.frameOf, { assetOf: this.assetOf });
      this.painted = true;
    } catch (e) {
      console.warn("editor draw", e);
    }
  }

  /**
   * «احفظ الفريم»: the frame under the playhead at the project's full size, as the export makes it (the grade always
   * on, whatever the before/after view of «التلوين» shows). PNG, lossless.
   */
  async frameBlob(): Promise<Blob | null> {
    // (the playhead just moved: the video's own frame first, never the one kept on the screen meanwhile)
    while (this.holding()) await new Promise((r) => setTimeout(r, 40));
    const was = gradeView.mode;
    const q = getPreviewScale();
    gradeView.mode = "on";
    // (always the full size, whatever «جودة العرض» the preview uses)
    setPreviewScale(1);
    try {
      this.draw();
      // copied at once into a plain canvas: the picture canvas can be a GPU one that is blank once the draw is over
      const copy = document.createElement("canvas");
      copy.width = this.canvas.width;
      copy.height = this.canvas.height;
      const cx = copy.getContext("2d");
      if (!cx) return null;
      cx.drawImage(this.canvas, 0, 0);
      return await new Promise<Blob | null>((ok) => copy.toBlob(ok, "image/png"));
    } catch {
      return null;
    } finally {
      gradeView.mode = was;
      setPreviewScale(q);
      this.draw();
    }
  }

  /** A still of the current frame (for the project's cover). */
  snapshot(type = "image/jpeg", quality = 0.8) {
    try {
      return this.canvas.toDataURL(type, quality);
    } catch {
      return null;
    }
  }
}

/**
 * Everything the sound depends on, as one string: the heard clips (their place, part, speed, level, fades and sound
 * work) of the tracks that are not muted. Two timelines with the same signature sound the same, so the sound that is
 * playing can go on.
 */
export function soundSignature(tl: Timeline): string {
  const out: unknown[] = [];
  for (const t of tl.tracks) {
    if (t.kind === "text" || t.muted) continue;
    for (const c of t.clips) if (c.assetId && c.volume > 0) out.push([t.id, t.duck ? 1 : t.bed ? 2 : 0, c.id, c.assetId, c.start, c.in, c.out, c.speed, c.volume, c.fadeIn, c.fadeOut, c.ramp ?? 0, c.sound ?? 0]);
  }
  return JSON.stringify(out);
}

function seekTo(m: Media, s: number) {
  const max = Number.isFinite(m.duration) ? Math.max(0, m.duration - 0.01) : s;
  try {
    m.currentTime = Math.min(Math.max(0, s), max);
  } catch {
    /* not ready yet: the next sync tries again */
  }
}

function release(m: Media) {
  m.pause();
  m.removeAttribute("src");
  m.load();
  m.remove();
}
