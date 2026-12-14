"use client";

// «✂️ عدّل قطعة» in the browser (WebCodecs through Mediabunny, like «حيدرة كت»'s export and «التعديل الذكي»'s cut): the
// pieces are cut out of the take before they are sent, and when HappyWan sends them back edited they are laid into the
// take in the exact place and length of the range they replace (src/lib/film/range-edit.ts splicePlan). The site has
// no server-side video cutting, so both happen here.

import { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Input, Mp4OutputFormat, Output, QUALITY_HIGH } from "mediabunny";
import { aacOk, cutClip } from "@/components/jawad/studio/continuity";
import { isR2Url, relayUrl } from "@/lib/r2-relay";
import { splicePlan } from "@/lib/film/range-edit";

const RATE = 48_000;

/** The file behind a signed link (through the site's domain when R2's own can't be reached). */
export async function fetchBlob(url: string): Promise<Blob> {
  const direct = await fetch(url).catch(() => null);
  if (direct?.ok) return direct.blob();
  if (isR2Url(url)) {
    const relayed = await fetch(relayUrl(url)).catch(() => null);
    if (relayed?.ok) return relayed.blob();
  }
  throw new Error("ما قدرنا نقرا الفيديو؛ تأكد من الإنترنت وجرّب.");
}

/** One range of the take as an MP4 (what HappyWan edits). */
export const cutPiece = (take: Blob, from: number, to: number) => cutClip(take, from, to);

export interface SpliceInput {
  source: string;
  videoSec: number;
  /** the take's own sound all through (else each edited piece brings its own) */
  keepSound: boolean;
  edits: { from: number; to: number; url: string }[];
}

/** The new take: the original with every edited piece laid in its range. */
export async function spliceTake(o: SpliceInput, onProgress: (p: number) => void): Promise<Blob> {
  if (!("VideoEncoder" in window)) throw new Error("متصفحك ما يقدر يركّب الفيديو؛ جرّب Chrome على الكمبيوتر.");
  const srcInput = new Input({ source: new BlobSource(await fetchBlob(o.source)), formats: ALL_FORMATS });
  const editInputs = await Promise.all(o.edits.map(async (e) => new Input({ source: new BlobSource(await fetchBlob(e.url)), formats: ALL_FORMATS })));
  try {
    const srcVideo = await srcInput.getPrimaryVideoTrack();
    if (!srcVideo || !(await srcVideo.canDecode())) throw new Error("متصفحك ما يقدر يقرا هذا الفيديو.");
    const width = (await srcVideo.getDisplayWidth()) & ~1;
    const height = (await srcVideo.getDisplayHeight()) & ~1;
    const stats = await srcVideo.computePacketStats(60).catch(() => null);
    const fps = Math.min(60, Math.max(12, Math.round(stats?.averagePacketRate || 24)));
    const total = Math.round(o.videoSec * fps) / fps;
    const plan = splicePlan(total, o.edits);

    const codec = await getFirstEncodableVideoCodec(["avc", "hevc", "vp9", "av1"], { width, height });
    if (!codec) throw new Error(`متصفحك ما يقدر يحفظ فيديو بمقاس ${width}×${height}.`);
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    const video = new CanvasSource(canvas, { codec, bitrate: QUALITY_HIGH });
    output.addVideoTrack(video, { frameRate: fps });

    // the sound, mixed into one buffer first (the edited pieces may come at another sample rate)
    const sound = await mixSound(o, srcInput, editInputs, plan, total);
    const audioCodec = sound ? ((await aacOk()) ? "aac" : await getFirstEncodableAudioCodec(["opus"]).catch(() => null)) : null;
    const audio = sound && audioCodec ? new AudioBufferSource({ codec: audioCodec, bitrate: QUALITY_HIGH }) : null;
    if (audio) output.addAudioTrack(audio);
    await output.start();

    const frames = Math.round(total * fps);
    let done = 0;
    for (const seg of plan) {
      const input = seg.src === "original" ? srcInput : editInputs[seg.index];
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw new Error("قطعة معدّلة بلا صورة.");
      const sink = new CanvasSink(track, { width, height, fit: "cover" });
      const segLen = seg.src === "original" ? seg.to - seg.from : seg.length;
      // the edited piece fills its range exactly: its own length is fitted to it (HappyWan returns the same length, near enough)
      const pieceLen = seg.src === "edit" ? await input.computeDuration().catch(() => segLen) : segLen;
      const first = Math.round(seg.at * fps);
      const last = Math.min(frames, Math.round((seg.at + segLen) * fps));
      const times: number[] = [];
      for (let k = first; k < last; k++) {
        const into = k / fps - seg.at;
        const t = seg.src === "original" ? seg.from + into : (into * pieceLen) / segLen;
        times.push(Math.max(0, Math.min(t, (seg.src === "original" ? o.videoSec : pieceLen) - 0.5 / fps)));
      }
      let k = first;
      for await (const c of sink.canvasesAtTimestamps(times)) {
        if (c) {
          ctx.clearRect(0, 0, width, height);
          ctx.drawImage(c.canvas, 0, 0, width, height);
        }
        await video.add(k / fps, 1 / fps);
        k++;
        done++;
        onProgress(Math.min(0.99, done / frames));
      }
    }
    video.close();
    if (audio && sound) {
      await audio.add(sound);
      audio.close();
    }
    await output.finalize();
    const buf = (output.target as BufferTarget).buffer;
    if (!buf) throw new Error("تعذّر حفظ الفيديو.");
    onProgress(1);
    return new Blob([buf], { type: "video/mp4" });
  } finally {
    srcInput.dispose();
    for (const i of editInputs) i.dispose();
  }
}

async function mixSound(o: SpliceInput, srcInput: Input, editInputs: Input[], plan: ReturnType<typeof splicePlan>, total: number): Promise<AudioBuffer | null> {
  const srcAudio = await srcInput.getPrimaryAudioTrack();
  const parts: { input: Input; at: number; from: number; len: number }[] = o.keepSound
    ? srcAudio ? [{ input: srcInput, at: 0, from: 0, len: total }] : []
    : plan.map((s) => (s.src === "original" ? { input: srcInput, at: s.at, from: s.from, len: s.to - s.from } : { input: editInputs[s.index], at: s.at, from: 0, len: s.length }));
  if (!parts.length) return null;
  const mix = new OfflineAudioContext(2, Math.max(1, Math.ceil(total * RATE)), RATE);
  let any = false;
  for (const p of parts) {
    const track = await p.input.getPrimaryAudioTrack();
    if (!track || !(await track.canDecode())) continue;
    for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(p.from, p.from + p.len)) {
      const node = mix.createBufferSource();
      node.buffer = buffer;
      node.connect(mix.destination);
      const skip = Math.max(0, p.from - timestamp);
      const when = p.at + Math.max(0, timestamp - p.from);
      if (when >= p.at + p.len || skip >= buffer.duration) continue;
      node.start(when, skip);
      node.stop(p.at + p.len);
      any = true;
    }
  }
  return any ? mix.startRendering() : null;
}
