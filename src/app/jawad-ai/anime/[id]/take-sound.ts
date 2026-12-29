"use client";

// «🎚️ مونتاج الصوت» in the browser: a take's own sound taken out of its video, the voices read (their phrases, their loudness),
// and the take played with its montage on it before any of it is laid on «حيدرة كت».

import { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, EncodedPacketSink, EncodedVideoPacketSource, getFirstEncodableAudioCodec, Input, Mp4OutputFormat, Output, QUALITY_HIGH } from "mediabunny";
import { fetchBlob } from "@/app/film/[id]/videos/splice";
import { wavBlob } from "@/components/jawad/editor/audio";
import { stretch } from "@/components/jawad/editor/stretch";
import { soundChain } from "@/components/jawad/editor/voice";
import { aacOk } from "@/components/jawad/studio/continuity";
import { NO_SOUND_FX } from "@/lib/editor/model";
import { activeDb, ambienceOf, levelsOf, ROOMS, voiceBits, type Montage, type NewVoice, type Room } from "@/lib/film/sound-montage";

/** The separation's own rate, so a take's sound and its parts lie sample on sample. */
export const RATE = 44_100;
/** Under this a video's sound is no sound (−60 dB). */
const SILENT = 0.001;
/** The sounds kept for the session (seconds of them), so moving a line does not download anything again. */
const KEEP_S = 240;

const decode = async (b: Blob) => new OfflineAudioContext(1, 1, RATE).decodeAudioData(await b.arrayBuffer());
const channelsOf = (b: AudioBuffer) => Array.from({ length: Math.min(2, b.numberOfChannels) }, (_, i) => b.getChannelData(i));
const peakOf = (chans: Float32Array[]) => {
  let top = 0;
  for (const d of chans) for (let i = 0; i < d.length; i++) if (Math.abs(d[i]) > top) top = Math.abs(d[i]);
  return top;
};
const bufferOf = (ctx: BaseAudioContext, chans: Float32Array[]) => {
  const b = ctx.createBuffer(chans.length, Math.max(1, chans[0].length), RATE);
  chans.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i));
  return b;
};

// ───────────── what is kept ─────────────

// (by the file's own id: its signed link changes each time the page is read)
const sounds = new Map<string, { sound: Promise<AudioBuffer>; seconds: number }>();
/** A file's sound at 44.1 kHz. */
export function soundOf(id: string, url: string): Promise<AudioBuffer> {
  const had = sounds.get(id);
  if (had) {
    sounds.delete(id);
    sounds.set(id, had);
    return had.sound;
  }
  const it = { sound: fetchBlob(url).then(decode), seconds: 0 };
  sounds.set(id, it);
  it.sound.then(
    (b) => {
      it.seconds = b.duration;
      let all = [...sounds.values()].reduce((n, x) => n + x.seconds, 0);
      for (const [k, x] of sounds) {
        if (all <= KEEP_S) break;
        if (k === id || !x.seconds) continue;
        all -= x.seconds;
        sounds.delete(k);
      }
    },
    () => sounds.delete(id),
  );
  return it.sound;
}
const videos = new Map<string, Promise<Blob>>();
export function videoOf(id: string, url: string): Promise<Blob> {
  let p = videos.get(id);
  if (!p) {
    p = fetchBlob(url);
    p.catch(() => videos.delete(id));
    videos.set(id, p);
    while (videos.size > 3) videos.delete(videos.keys().next().value!);
  }
  return p;
}

// ───────────── reading ─────────────

/** The sound of a video on the video's own clock, at 44.1 kHz; null when it has none (or only silence). */
export async function soundOfVideo(video: Blob): Promise<Float32Array[] | null> {
  const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS });
  let chans: Float32Array[] = [];
  try {
    const track = await input.getPrimaryAudioTrack().catch(() => undefined);
    if (track === null) return null;
    if (track && (await track.canDecode().catch(() => false))) {
      const total = await input.computeDuration();
      let rate = RATE;
      for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers()) {
        if (!chans.length) {
          rate = buffer.sampleRate;
          chans = Array.from({ length: Math.min(2, buffer.numberOfChannels) }, () => new Float32Array(Math.ceil(total * rate)));
        }
        const at = Math.round(timestamp * rate);
        const skip = Math.max(0, -at);
        chans.forEach((d, c) => {
          const part = buffer.getChannelData(c).subarray(skip, Math.max(skip, d.length - at));
          if (part.length) d.set(part, at + skip);
        });
      }
      if (chans.length && rate !== RATE) {
        const ctx = new OfflineAudioContext(chans.length, Math.ceil((chans[0].length / rate) * RATE), RATE);
        const src = ctx.createBufferSource();
        const b = ctx.createBuffer(chans.length, chans[0].length, rate);
        chans.forEach((d, i) => b.copyToChannel(d as Float32Array<ArrayBuffer>, i));
        src.buffer = b;
        src.connect(ctx.destination);
        src.start(0);
        chans = channelsOf(await ctx.startRendering());
      }
    } else chans = channelsOf(await decode(video).catch(() => {
      throw new Error("متصفحك ما يقدر يقرا صوت هذا المقطع؛ جرّب Chrome على الكمبيوتر.");
    }));
  } finally {
    input.dispose();
  }
  return chans.length && peakOf(chans) > SILENT ? chans : null;
}
export const wavOf = (chans: Float32Array[]) => wavBlob(chans, RATE);

export interface ReadVoice extends NewVoice {
  lengthMs: number;
}
const reading = new Map<string, Promise<ReadVoice>>();
const readSound = (b: AudioBuffer): ReadVoice => {
  const chans = channelsOf(b);
  const levels = levelsOf(chans, RATE);
  return { bits: voiceBits(levels), db: activeDb(levels), peak: peakOf(chans), lengthMs: Math.round(b.duration * 1000) };
};
/** A voice's phrases, loudness and length (its numbers are kept; its sound may be let go). */
export function voiceOf(id: string, url: string): Promise<ReadVoice> {
  let p = reading.get(id);
  if (!p) {
    p = soundOf(id, url).then(readSound);
    p.catch(() => reading.delete(id));
    reading.set(id, p);
  }
  return p;
}

const isMp3OrWav = (f: File) => /\.(mp3|wav)$/i.test(f.name) || ["audio/mpeg", "audio/mp3", "audio/wav", "audio/x-wav", "audio/wave"].includes(f.type);
export interface Brought extends ReadVoice {
  file: File;
  sound: AudioBuffer;
}
/** A sound file the person chose, read here. */
export async function bring(file: File): Promise<Brought> {
  const sound = await decode(file).catch(() => {
    throw new Error(`ما قدرنا نقرا «${file.name}»؛ ارفعه MP3 أو WAV أو M4A.`);
  });
  return { file, sound, ...readSound(sound) };
}
/** What goes up for it: the file as it is, or (another kind of file, or one line of a long one) a WAV of that part. */
export function toSend(b: Brought, part?: [number, number]): Blob {
  if (!part && isMp3OrWav(b.file)) return new Blob([b.file], { type: /\.wav$/i.test(b.file.name) || b.file.type.includes("wav") ? "audio/wav" : "audio/mpeg" });
  const [a, z] = (part ?? [0, b.lengthMs]).map((t) => Math.round((t / 1000) * RATE));
  return wavOf(channelsOf(b.sound).map((d) => d.subarray(a, z)));
}

/** Files are heard together, this long at most in one go (a light sound of them stays under the server's 15 MB). */
const HEAR_S = 400;
const HEAR_RATE = 16_000;
/**
 * The files one after the other with a second of silence between, as light sounds to be heard: many short lines are one
 * hearing, not one each. `files`: which file is where in it (ms).
 */
export async function joinToHear(list: Brought[]): Promise<{ sound: Blob; files: { i: number; part: [number, number] }[] }[]> {
  const groups: { files: { i: number; part: [number, number] }[]; seconds: number }[] = [];
  list.forEach((b, i) => {
    const long = b.sound.duration;
    if (long > HEAR_S) throw new Error(`«${b.file.name}» طويل؛ قسّمه لملفات أقل من ٦ دقايق.`);
    let g = groups.at(-1);
    if (!g || g.seconds + long > HEAR_S) groups.push((g = { files: [], seconds: 0 }));
    g.files.push({ i, part: [Math.round(g.seconds * 1000), Math.round((g.seconds + long) * 1000)] });
    g.seconds += long + 1;
  });
  return Promise.all(
    groups.map(async (g) => {
      const ctx = new OfflineAudioContext(1, Math.ceil(g.seconds * HEAR_RATE), HEAR_RATE);
      for (const f of g.files) {
        const src = ctx.createBufferSource();
        src.buffer = list[f.i].sound;
        src.connect(ctx.destination);
        src.start(f.part[0] / 1000);
      }
      return { sound: wavBlob(channelsOf(await ctx.startRendering()), HEAR_RATE), files: g.files };
    }),
  );
}

// ───────────── playing ─────────────

export interface Mix {
  lengthMs: number;
  /** the take's own sound, and the same with no dialogue (null: a silent take) */
  own: AudioBuffer | null;
  bed: AudioBuffer | null;
  montage: Montage;
  voice: (key: string) => Promise<AudioBuffer> | null;
  room: Room;
  /** the ambience alone */
  bare?: boolean;
}
/** The take's sound as it will be on «حيدرة كت»: its ambience, and the new voices on their places. */
export async function mixTake({ lengthMs, own, bed, montage: m, voice, room, bare }: Mix): Promise<AudioBuffer> {
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil((lengthMs / 1000) * RATE)), RATE);
  if (own) {
    const src = ctx.createBufferSource();
    src.buffer = bufferOf(ctx, ambienceOf(channelsOf(own), channelsOf(bed ?? own), RATE, m.quiet, m.cuts, m.ambience));
    src.connect(ctx.destination);
    src.start(0);
  }
  if (!bare && m.voices.length) {
    const said = ctx.createGain();
    const { effect, mix } = ROOMS[room];
    soundChain(ctx, { ...NO_SOUND_FX, effect, mix }, said, ctx.destination);
    for (const p of m.voices) {
      const b = await voice(p.key);
      if (!b) continue;
      const at = p.at / 1000;
      const long = (p.to - p.from) / 1000 / p.speed;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0, at);
      g.gain.linearRampToValueAtTime(p.gain, at + 0.008);
      g.gain.setValueAtTime(p.gain, Math.max(at + 0.008, at + long - 0.04));
      g.gain.linearRampToValueAtTime(0, at + long);
      g.connect(said);
      const src = ctx.createBufferSource();
      const from = p.from / 1000;
      if (p.speed === 1) src.buffer = b;
      else src.buffer = bufferOf(ctx, stretch(channelsOf(b), Math.round(from * RATE), p.speed, Math.max(1, Math.round(long * RATE)), RATE));
      src.connect(g);
      src.start(at, p.speed === 1 ? from : 0, long);
    }
  }
  return ctx.startRendering();
}

/** The take's picture, copied as it is, with `sound` on it: a video the browser plays in step. */
export async function videoWith(video: Blob, sound: AudioBuffer): Promise<Blob> {
  const input = new Input({ source: new BlobSource(video), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    const codec = (await aacOk()) ? "aac" : await getFirstEncodableAudioCodec(["opus"]).catch(() => null);
    if (!track?.codec || !codec) throw new Error("متصفحك ما يقدر يشغّل المونتاج؛ جرّب Chrome على الكمبيوتر.");
    const target = new BufferTarget();
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target });
    const picture = new EncodedVideoPacketSource(track.codec);
    const heard = new AudioBufferSource({ codec, bitrate: QUALITY_HIGH });
    output.addVideoTrack(picture, { rotation: track.rotation });
    output.addAudioTrack(heard);
    await output.start();
    const decoderConfig = await track.getDecoderConfig();
    let first = true;
    for await (const p of new EncodedPacketSink(track).packets()) {
      await picture.add(p, first && decoderConfig ? { decoderConfig } : undefined);
      first = false;
    }
    picture.close();
    await heard.add(sound);
    heard.close();
    await output.finalize();
    return new Blob([target.buffer!], { type: "video/mp4" });
  } finally {
    input.dispose();
  }
}
