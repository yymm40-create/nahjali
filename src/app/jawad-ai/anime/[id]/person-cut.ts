"use client";

// «🎥 فيديو الشخص» in the browser (WebCodecs through Mediabunny, like «حيدرة كت»'s export): a phone's video (HEVC .MOV, 4K,
// tens of megabytes) is read on the device and never uploaded. What goes up is a few clear still frames of the person and
// a short piece of it, made again as a small H.264 MP4 that every generator takes.

import { ALL_FORMATS, AudioBufferSink, AudioBufferSource, BlobSource, BufferTarget, CanvasSink, CanvasSource, getFirstEncodableVideoCodec, Input, type InputAudioTrack, type InputVideoTrack, Mp4OutputFormat, Output } from "mediabunny";
import type { FaceLandmarker } from "@mediapipe/tasks-vision";
import { aacOk } from "@/components/jawad/studio/continuity";
import { postJson } from "@/lib/fetch";
import { putSigned } from "@/lib/r2-relay";
import { PERSON_SOURCE_MAX_SEC, PERSON_VIDEO } from "@/lib/film/person-video";
import type { StillFrame } from "@/lib/film/person-stills";

const UNREADABLE = "متصفحك ما يقدر يقرا هذا الفيديو (غالبًا بصيغة HEVC من الآيفون). افتح الصفحة من Safari أو من الآيفون نفسه، أو صوّر من جديد بعد ما تختار: الإعدادات ← الكاميرا ← التنسيقات ← «الأكثر توافقًا».";

export interface PersonSource {
  file: File;
  input: Input;
  video: InputVideoTrack;
  audio: InputAudioTrack | null;
  /** the video's first moment and its length, in seconds */
  start: number;
  seconds: number;
  width: number;
  height: number;
  close: () => void;
}

/** The person's file, read: refused with what to do about it when this browser cannot. */
export async function openPerson(file: File): Promise<PersonSource> {
  if (!("VideoDecoder" in window) || !("VideoEncoder" in window)) throw new Error("متصفحك قديم وما يقدر يجهّز الفيديو. حدّثه، أو افتح الصفحة من Chrome أو Safari الجديد.");
  const input = new Input({ source: new BlobSource(file), formats: ALL_FORMATS });
  try {
    const video = await input.getPrimaryVideoTrack().catch(() => null);
    if (!video) throw new Error("هذا الملف مب فيديو نقدر نقراه. اختر فيديو من الجوال (MOV أو MP4).");
    if (!(await video.canDecode().catch(() => false))) throw new Error(UNREADABLE);
    const start = Math.max(0, await video.getFirstTimestamp());
    const seconds = (await video.computeDuration()) - start;
    if (!(seconds >= PERSON_VIDEO.minSec)) throw new Error(`الفيديو قصير. صوّر ${PERSON_VIDEO.minSec} ثواني أو أكثر.`);
    if (seconds > PERSON_SOURCE_MAX_SEC) throw new Error(`الفيديو طويل. اختر فيديو أقصر من ${PERSON_SOURCE_MAX_SEC / 60} دقايق.`);
    const audio = await input.getPrimaryAudioTrack().catch(() => null);
    return { file, input, video, audio, start, seconds, width: await video.getDisplayWidth(), height: await video.getDisplayHeight(), close: () => input.dispose() };
  } catch (e) {
    input.dispose();
    throw e;
  }
}

/** The size that fits `side` on the short side (even numbers, as H.264 wants). */
export function shortSide(width: number, height: number, side: number): { width: number; height: number } {
  const k = side / Math.min(width, height);
  const even = (n: number) => Math.max(2, Math.round((n * k) / 2) * 2);
  return { width: even(width), height: even(height) };
}

// ───────────── the still frames ─────────────

const VERSION = "1.0.1";
const WASM = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}/wasm`;
const MODEL = "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task";
let loading: Promise<FaceLandmarker | null> | null = null;
/** The face finder (null: it could not be loaded, and the frames are chosen by how sharp they are). */
function finder() {
  loading ??= (async () => {
    const { FilesetResolver, FaceLandmarker } = await import("@mediapipe/tasks-vision");
    const files = await FilesetResolver.forVisionTasks(WASM);
    return FaceLandmarker.createFromOptions(files, { baseOptions: { modelAssetPath: MODEL, delegate: "CPU" }, runningMode: "IMAGE", numFaces: 1, outputFaceBlendshapes: true, outputFacialTransformationMatrixes: true });
  })().catch(() => {
    loading = null;
    return null;
  });
  // (a slow network never holds the page)
  return Promise.race([loading, new Promise<null>((r) => setTimeout(() => r(null), 25_000))]);
}

function faceIn(det: FaceLandmarker | null, canvas: HTMLCanvasElement | OffscreenCanvas): { face: StillFrame["face"]; box?: [number, number, number, number] } {
  if (!det) return { face: undefined };
  try {
    const r = det.detect(canvas as HTMLCanvasElement);
    const pts = r.faceLandmarks[0];
    if (!pts?.length) return { face: undefined };
    const xs = pts.map((p) => p.x), ys = pts.map((p) => p.y);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const m = r.facialTransformationMatrixes[0]?.data;
    const blinks = (r.faceBlendshapes[0]?.categories ?? []).filter((c) => /^eyeBlink/.test(c.categoryName)).map((c) => c.score);
    return { face: { size: y1 - y0, yaw: m ? (Math.atan2(m[8], m[10]) * 180) / Math.PI : 0, blink: blinks.length ? blinks.reduce((a, b) => a + b, 0) / blinks.length : 0 }, box: [x0, y0, x1, y1] };
  } catch {
    return { face: undefined };
  }
}

const small = typeof document === "undefined" ? null : document.createElement("canvas");
/** How sharp a part of the picture is: the spread of its edges, on a picture of one size so that frames compare. */
function sharpness(src: HTMLCanvasElement | OffscreenCanvas, box: [number, number, number, number]) {
  const N = 160;
  small!.width = small!.height = N;
  const ctx = small!.getContext("2d", { willReadFrequently: true })!;
  const [x0, y0, x1, y1] = [box[0] * src.width, box[1] * src.height, box[2] * src.width, box[3] * src.height];
  ctx.drawImage(src, x0, y0, Math.max(8, x1 - x0), Math.max(8, y1 - y0), 0, 0, N, N);
  const d = ctx.getImageData(0, 0, N, N).data;
  const g = new Float32Array(N * N);
  for (let i = 0; i < g.length; i++) g[i] = 0.3 * d[i * 4] + 0.59 * d[i * 4 + 1] + 0.11 * d[i * 4 + 2];
  let sum = 0, sq = 0, n = 0;
  for (let y = 1; y < N - 1; y++)
    for (let x = 1; x < N - 1; x++) {
      const v = 4 * g[y * N + x] - g[y * N + x - 1] - g[y * N + x + 1] - g[(y - 1) * N + x] - g[(y + 1) * N + x];
      sum += v;
      sq += v * v;
      n++;
    }
  return sq / n - (sum / n) ** 2;
}

export type SeenFrame = StillFrame & { thumb: string };

/** Moments spread over the video, each looked at: its face, how sharp it is, and a small picture for the page. */
export async function lookAt(s: PersonSource, onProgress: (p: number) => void): Promise<SeenFrame[]> {
  const n = Math.max(8, Math.min(24, Math.round(s.seconds * 2.5)));
  const times = Array.from({ length: n }, (_, i) => s.start + ((i + 0.5) * s.seconds) / n);
  const det = await finder();
  const sink = new CanvasSink(s.video, { ...shortSide(s.width, s.height, 480), fit: "cover", poolSize: 2 });
  const out: SeenFrame[] = [];
  const thumb = document.createElement("canvas");
  let i = 0;
  for await (const c of sink.canvasesAtTimestamps(times)) {
    const t = times[i++];
    onProgress(i / n);
    if (!c) continue;
    const { face, box } = faceIn(det, c.canvas);
    const size = shortSide(s.width, s.height, 160);
    thumb.width = size.width;
    thumb.height = size.height;
    thumb.getContext("2d")!.drawImage(c.canvas, 0, 0, size.width, size.height);
    out.push({ t, sharp: sharpness(c.canvas, box ?? [0.2, 0.15, 0.8, 0.85]), ...(face ? { face } : {}), thumb: thumb.toDataURL("image/jpeg", 0.8) });
    // (the page breathes between two looks)
    await new Promise((r) => setTimeout(r));
  }
  if (!out.length) throw new Error(UNREADABLE);
  return out;
}

/** The chosen moments as full pictures (2,048 at most on the long side), in the order they were asked for. */
export async function stillFiles(s: PersonSource, times: number[]): Promise<File[]> {
  const k = Math.min(1, 2048 / Math.max(s.width, s.height));
  const sink = new CanvasSink(s.video, { ...shortSide(s.width, s.height, Math.min(s.width, s.height) * k), fit: "cover" });
  const out: File[] = [];
  for (const t of times) {
    const c = await sink.getCanvas(t);
    if (!c) continue;
    const blob = c.canvas instanceof HTMLCanvasElement ? await new Promise<Blob | null>((r) => (c.canvas as HTMLCanvasElement).toBlob(r, "image/jpeg", 0.93)) : await c.canvas.convertToBlob({ type: "image/jpeg", quality: 0.93 });
    if (blob) out.push(new File([blob], `person-${Math.round(t * 1000)}.jpg`, { type: "image/jpeg" }));
  }
  return out;
}

// ───────────── the piece ─────────────

/** `seconds` of the video from `from`, as a small MP4 (H.264, 30 frames a second); his voice only when it was asked for. */
export async function cutPerson(s: PersonSource, o: { from: number; seconds: number; sound: boolean }, onProgress: (p: number) => void): Promise<File> {
  const { fps } = PERSON_VIDEO;
  const size = shortSide(s.width, s.height, PERSON_VIDEO.side);
  const codec = await getFirstEncodableVideoCodec(["avc"], size);
  if (!codec) throw new Error("متصفحك ما يقدر يجهّز الفيديو؛ جرّب Safari أو Chrome.");
  const frames = Math.round(o.seconds * fps);
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const ctx = canvas.getContext("2d")!;
  // (30 megabits in all: small enough to go up through the site's own domain where the storage's is blocked)
  const video = new CanvasSource(canvas, { codec, bitrate: Math.min(4_000_000, Math.floor(30_000_000 / o.seconds)) });
  output.addVideoTrack(video, { frameRate: fps });
  const sound = o.sound && s.audio ? await soundOf(s.audio, s.start + o.from, frames / fps) : null;
  if (o.sound && s.audio && (!sound || !(await aacOk()))) throw new Error("ما قدرنا ناخذ صوته من الفيديو. شيل «خذ صوته بعد» وجرّب.");
  const audio = sound ? new AudioBufferSource({ codec: "aac", bitrate: 128_000 }) : null;
  if (audio) output.addAudioTrack(audio);
  await output.start();
  const sink = new CanvasSink(s.video, { ...size, fit: "cover", poolSize: 3 });
  const last = s.start + s.seconds - 0.5 / fps;
  let i = 0;
  for await (const c of sink.canvasesAtTimestamps(Array.from({ length: frames }, (_, k) => Math.min(last, s.start + o.from + k / fps)))) {
    // (a frame that cannot be read holds the one before it)
    if (c) ctx.drawImage(c.canvas, 0, 0, size.width, size.height);
    await video.add(i / fps, 1 / fps);
    onProgress(++i / frames);
  }
  video.close();
  if (audio && sound) {
    await audio.add(sound);
    audio.close();
  }
  await output.finalize();
  const buf = (output.target as BufferTarget).buffer;
  if (!buf) throw new Error("تعذّر تجهيز الفيديو؛ جرّب مرة ثانية.");
  return new File([buf], "person.mp4", { type: "video/mp4" });
}

async function soundOf(track: InputAudioTrack, from: number, seconds: number): Promise<AudioBuffer | null> {
  if (!(await track.canDecode().catch(() => false))) return null;
  const RATE = 48_000;
  const mix = new OfflineAudioContext(1, Math.ceil(seconds * RATE), RATE);
  let any = false;
  for await (const { buffer, timestamp } of new AudioBufferSink(track).buffers(from, from + seconds)) {
    const skip = Math.max(0, from - timestamp);
    if (skip >= buffer.duration) continue;
    const node = mix.createBufferSource();
    node.buffer = buffer;
    node.connect(mix.destination);
    node.start(Math.max(0, timestamp - from), skip);
    any = true;
  }
  return any ? mix.startRendering() : null;
}

/** The piece, uploaded and checked by the server; its upload id. */
export async function uploadPiece(file: File): Promise<string> {
  const signed = await postJson<{ id: string; signedUrl: string }>("/api/jawad/uploads", { kind: "video", mime: "video/mp4", bytes: file.size, fileName: file.name });
  const put = await putSigned(signed.signedUrl, file, "video/mp4");
  if (!put?.ok) throw new Error("انقطع رفع الفيديو؛ تأكد من الإنترنت وجرّب.");
  const conf = await postJson<{ upload: { id: string; status: string; error: string | null } }>("/api/jawad/uploads/confirm", { id: signed.id });
  if (conf.upload.status !== "ready") throw new Error(conf.upload.error ?? "الفيديو ما انقبل.");
  return conf.upload.id;
}
