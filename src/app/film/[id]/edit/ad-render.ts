"use client";

// «✨ لمسات الإعلان» — the render, made in the person's browser like «حيدرة كت»'s export (WebCodecs through Mediabunny):
// the ad's video (its saved scene, or its takes one after the other) frame by frame with the layers drawn by the same
// code as the preview, and one mixed sound — the ad's own, the voice-over, the music ducked under the voice, the sound
// touches — brought to about -14 LUFS with a -1 dB ceiling.

import { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, QUALITY_HIGH } from "mediabunny";
import { aacOk } from "@/components/jawad/studio/continuity";
import { duckPlan, integratedLufs, loudnessGain, placeLines, sfxCues, voiceSpans, type AdFinish, type MediaRef } from "@/lib/film/ad-finish";
import { fetchBlob } from "../videos/splice";
import { drawFrame, drawLayers, loadFinishFonts, loadPictures, mediaKey } from "./ad-draw";

const RATE = 48_000;

export interface RenderSources {
  videos: { url: string; duration: number }[];
  links: Record<string, string>;
  sfx: Record<"whoosh" | "pop" | "glint", string>;
}

export const startsOf = (videos: { duration: number }[]) => videos.reduce<number[]>((a, v, i) => [...a, i ? a[i - 1] + videos[i - 1].duration : 0], []);

async function decodeUrl(ctx: BaseAudioContext, url: string): Promise<AudioBuffer | null> {
  if (!url) return null;
  const blob = await fetchBlob(url).catch(() => null);
  if (!blob) return null;
  return ctx.decodeAudioData(await blob.arrayBuffer()).catch(() => null);
}

const linkOf = (links: Record<string, string>, m: MediaRef | null | undefined) => (m ? links[mediaKey(m)] ?? "" : "");

/** The voice-over lines that have sound, each at its place on the timeline. */
export function placedLines(f: AdFinish, cuts: number[], total: number) {
  const made = f.vo.lines.filter((l) => l.audio && (l.durationSec ?? 0) > 0);
  const at = placeLines(made, cuts, total);
  return made.map((l, i) => ({ ...l, at: at[i], durationSec: l.durationSec ?? 0 }));
}

/** The whole sound of the ad, mixed and brought to the loudness target. `inputs` = the video sources, opened. */
export async function mixSound(f: AdFinish, src: RenderSources, inputs: Input[] | null, total: number): Promise<AudioBuffer> {
  const mix = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * RATE)), RATE);
  const starts = startsOf(src.videos);
  const play = (buf: AudioBuffer, at: number, gain: number | ((g: GainNode) => void), o: { loop?: boolean; stop?: number } = {}) => {
    const node = mix.createBufferSource();
    node.buffer = buf;
    node.loop = !!o.loop;
    const g = mix.createGain();
    if (typeof gain === "number") g.gain.value = gain;
    else gain(g);
    node.connect(g).connect(mix.destination);
    node.start(Math.max(0, at));
    if (o.stop !== undefined) node.stop(o.stop);
  };
  // the ad's own sound
  if (f.original > 0) {
    for (const [i, v] of src.videos.entries()) {
      if (inputs) {
        const track = await inputs[i].getPrimaryAudioTrack();
        if (!track || !(await track.canDecode())) continue;
        for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(0, v.duration)) play(buffer, starts[i] + timestamp, f.original, { stop: starts[i] + v.duration });
      } else {
        const buf = await decodeUrl(mix, v.url);
        if (buf) play(buf, starts[i], f.original, { stop: starts[i] + v.duration });
      }
    }
  }
  // the voice-over (its lines, or the person's own recording from the start)
  const spans: { from: number; to: number }[] = [];
  if (f.vo.on) {
    if (f.vo.own) {
      const buf = await decodeUrl(mix, linkOf(src.links, f.vo.own));
      if (buf) {
        play(buf, 0, f.vo.volume);
        spans.push({ from: 0, to: Math.min(total, buf.duration) });
      }
    } else {
      const lines = placedLines(f, starts, total);
      for (const l of lines) {
        const buf = await decodeUrl(mix, linkOf(src.links, l.audio));
        if (buf) play(buf, l.at, f.vo.volume);
      }
      spans.push(...voiceSpans(lines));
    }
  }
  // the music bed, looped to the end, ducked under the voice, faded out at the end
  if (f.music.on && f.music.audio) {
    const buf = await decodeUrl(mix, linkOf(src.links, f.music.audio));
    if (buf) {
      const pts = f.music.duck ? duckPlan(spans, total, { bed: f.music.volume }) : [{ t: 0, g: f.music.volume }, { t: total, g: f.music.volume }];
      play(buf, 0, (g) => {
        g.gain.setValueAtTime(pts[0].g, 0);
        for (const p of pts.slice(1)) g.gain.linearRampToValueAtTime(p.g, p.t);
        const fade = Math.max(0, total - 1.2);
        g.gain.setValueAtTime(pts.filter((p) => p.t <= fade).at(-1)?.g ?? f.music.volume, fade);
        g.gain.linearRampToValueAtTime(0.0001, total);
      }, { loop: true, stop: total });
    }
  }
  // the sound touches
  const cues = sfxCues(f, starts, total);
  if (cues.length) {
    const bufs = Object.fromEntries(await Promise.all((["whoosh", "pop", "glint"] as const).map(async (k) => [k, cues.some((c) => c.id === k) ? await decodeUrl(mix, src.sfx[k]) : null] as const)));
    for (const c of cues) if (bufs[c.id]) play(bufs[c.id]!, c.t, f.sfx.volume);
  }
  const out = await mix.startRendering();
  // loudness: about -14 LUFS, never past -1 dBFS
  const chans = [out.getChannelData(0), out.getChannelData(1)];
  let peak = 0;
  for (const c of chans) for (let i = 0; i < c.length; i++) peak = Math.max(peak, Math.abs(c[i]));
  const gain = loudnessGain(integratedLufs(chans, RATE), peak);
  if (gain !== 1) for (const c of chans) for (let i = 0; i < c.length; i++) c[i] *= gain;
  return out;
}

/** The final ad as an MP4. */
export async function renderAd(f: AdFinish, src: RenderSources, onProgress: (p: number) => void): Promise<{ blob: Blob; duration: number }> {
  if (!("VideoEncoder" in window)) throw new Error("متصفحك ما يقدر يصدّر الفيديو؛ جرّب Chrome على الكمبيوتر.");
  await loadFinishFonts();
  const inputs = await Promise.all(src.videos.map(async (v) => new Input({ source: new BlobSource(await fetchBlob(v.url)), formats: ALL_FORMATS })));
  try {
    const first = await inputs[0].getPrimaryVideoTrack();
    if (!first || !(await first.canDecode())) throw new Error("متصفحك ما يقدر يقرا فيديو الإعلان.");
    const W = (await first.getDisplayWidth()) & ~1;
    const H = (await first.getDisplayHeight()) & ~1;
    const stats = await first.computePacketStats(60).catch(() => null);
    const fps = Math.min(60, Math.max(12, Math.round(stats?.averagePacketRate || 24)));
    const total = src.videos.reduce((a, v) => a + v.duration, 0);
    const starts = startsOf(src.videos);
    const pics = await loadPictures(f, src.links);

    const codec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width: W, height: H });
    if (!codec) throw new Error(`متصفحك ما يقدر يحفظ فيديو بمقاس ${W}×${H}.`);
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const canvas = document.createElement("canvas");
    canvas.width = W;
    canvas.height = H;
    const ctx = canvas.getContext("2d")!;
    const video = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH });
    output.addVideoTrack(video, { frameRate: fps });
    onProgress(0.02);
    const sound = await mixSound(f, src, inputs, total);
    const audioCodec = (await aacOk()) ? "aac" : await getFirstEncodableAudioCodec(["opus"]).catch(() => null);
    const audio = audioCodec ? new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    const frames = Math.round(total * fps);
    let k = 0;
    for (const [i, v] of src.videos.entries()) {
      const track = await inputs[i].getPrimaryVideoTrack();
      if (!track) continue;
      const sink = new CanvasSink(track, { width: W, height: H, fit: "cover" });
      const last = Math.min(frames, Math.round((starts[i] + v.duration) * fps));
      const times: number[] = [];
      for (let n = k; n < last; n++) times.push(Math.max(0, Math.min(v.duration - 0.5 / fps, n / fps - starts[i])));
      for await (const c of sink.canvasesAtTimestamps(times)) {
        const t = k / fps;
        ctx.clearRect(0, 0, W, H);
        drawFrame(ctx, c?.canvas ?? null, W, H, f, t, total);
        drawLayers(ctx, f, t, W, H, pics);
        await video.add(t, 1 / fps);
        k++;
        onProgress(0.05 + 0.93 * (k / frames));
      }
    }
    video.close();
    if (audio) {
      await audio.add(sound);
      audio.close();
    }
    await output.finalize();
    const buf = (output.target as BufferTarget).buffer;
    if (!buf) throw new Error("تعذّر حفظ الفيديو.");
    onProgress(1);
    return { blob: new Blob([buf], { type: "video/mp4" }), duration: total };
  } finally {
    for (const i of inputs) i.dispose();
  }
}
