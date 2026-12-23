"use client";

// «الطالب الذكي» · «شرح بالكود»: the explainer video DRAWN IN CODE in the student's browser. صادق wrote the scenes and
// ElevenLabs read each one (lib/jawad/student/talk.ts, job «talk_video»); here every scene is drawn on a canvas, moving
// with the time of its own voice, played live, and encoded to an MP4 with its voice (Mediabunny, as the content
// maker's reels) — nothing more is charged for the drawing.

import { AudioBufferSource, BufferTarget, CanvasSource, getFirstEncodableVideoCodec, Mp4OutputFormat, Output } from "mediabunny";
import { soundCodec } from "@/components/jawad/editor/export";
import { dirOf } from "@/lib/jawad/student/drawing";

export interface ExplainerScene {
  layout: "title" | "points" | "steps" | "compare" | "term" | "diagram" | "question" | "end";
  heading: string;
  items: { title: string; text: string }[];
  say: string;
  audio: string | null;
  seconds?: number;
}
export interface Explainer {
  title: string;
  scenes: ExplainerScene[];
}

export const W = 1920;
export const H = 1080;
const FPS = 30;
const RATE = 48000;
const PAD = 0.45;
const FONT = "IBM Plex Sans Arabic";

/** The colours: a deep blue-violet night with warm accents (no beige, no green, no black — the owner's taste). */
const C = { bg1: "#1e2a78", bg2: "#5b21b6", bg3: "#0e7490", card: "rgba(255,255,255,0.10)", cardLine: "rgba(255,255,255,0.22)", ink: "#ffffff", soft: "rgba(255,255,255,0.78)", accent: "#fbbf24", accent2: "#fb7185", accent3: "#38bdf8" };
const ACCENTS = [C.accent, C.accent2, C.accent3, "#a78bfa", "#f97316"];

export interface Timeline {
  scenes: (ExplainerScene & { start: number; dur: number; buffer: AudioBuffer | null })[];
  total: number;
  title: string;
}

let fontReady: Promise<void> | null = null;
/** IBM Plex Sans Arabic from the site (the branch's own font files). */
export function loadFont() {
  fontReady ??= (async () => {
    const faces = [new FontFace(FONT, "url(/api/jawad/student/fonts/plex?i=0)", { weight: "400" }), new FontFace(FONT, "url(/api/jawad/student/fonts/plex?i=1)", { weight: "700" })];
    for (const f of faces) {
      try {
        document.fonts.add(await f.load());
      } catch {}
    }
  })();
  return fontReady;
}

/** Each scene's voice decoded, and the scenes laid end to end on the time of their voice. */
export async function buildTimeline(v: Explainer): Promise<Timeline> {
  await loadFont();
  const ctx = new OfflineAudioContext(2, 1, RATE);
  let at = 0;
  const scenes: Timeline["scenes"] = [];
  for (const s of v.scenes) {
    let buffer: AudioBuffer | null = null;
    if (s.audio) {
      for (let i = 0; i < 3 && !buffer; i++) {
        try {
          const r = await fetch(s.audio, { cache: "no-store" });
          if (!r.ok) throw new Error(String(r.status));
          buffer = await ctx.decodeAudioData(await r.arrayBuffer());
        } catch {
          await new Promise((ok) => setTimeout(ok, 800 * (i + 1)));
        }
      }
    }
    const voice = buffer ? buffer.duration : s.say ? Math.max(2.5, s.say.length / 14) : 3;
    const dur = voice + PAD * 2;
    scenes.push({ ...s, start: at, dur, buffer });
    at += dur;
  }
  return { scenes, total: at, title: v.title };
}

// ───────────────────────────── drawing ─────────────────────────────

const ease = (x: number) => 1 - Math.pow(1 - Math.min(1, Math.max(0, x)), 3);
const clamp = (x: number) => Math.min(1, Math.max(0, x));

function font(size: number, bold = false) {
  return `${bold ? 700 : 400} ${size}px "${FONT}", "Segoe UI", Tahoma, sans-serif`;
}

/** Words wrapped to `width` (right to left). */
function wrap(ctx: CanvasRenderingContext2D, text: string, width: number, max = 4) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const t = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(t).width > width && cur) {
      lines.push(cur);
      cur = w;
    } else cur = t;
  }
  if (cur) lines.push(cur);
  if (lines.length > max) {
    const kept = lines.slice(0, max);
    kept[max - 1] = `${kept[max - 1]}…`;
    return kept;
  }
  return lines;
}

function text(ctx: CanvasRenderingContext2D, s: string, x: number, y: number, o: { size: number; bold?: boolean; color?: string; align?: CanvasTextAlign; width?: number; lineH?: number; alpha?: number; max?: number }) {
  ctx.save();
  ctx.font = font(o.size, o.bold);
  ctx.fillStyle = o.color ?? C.ink;
  ctx.textAlign = o.align ?? "center";
  ctx.textBaseline = "middle";
  ctx.direction = dirOf(s);
  ctx.globalAlpha *= o.alpha ?? 1;
  const lines = o.width ? wrap(ctx, s, o.width, o.max) : [s];
  const lh = o.lineH ?? o.size * 1.45;
  const top = y - ((lines.length - 1) * lh) / 2;
  lines.forEach((l, i) => ctx.fillText(l, x, top + i * lh));
  ctx.restore();
  return lines.length * lh;
}

function card(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r = 28, fill = C.card, line = C.cardLine) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = line;
  ctx.stroke();
}

function background(ctx: CanvasRenderingContext2D, t: number, k: number) {
  const g = ctx.createLinearGradient(0, 0, W, H);
  g.addColorStop(0, C.bg1);
  g.addColorStop(0.6, C.bg2);
  g.addColorStop(1, C.bg3);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, W, H);
  // soft lights drifting (each scene shifts them a little)
  const blobs = [
    { x: 0.18, y: 0.25, r: 420, c: "rgba(251,113,133,0.22)" },
    { x: 0.82, y: 0.7, r: 520, c: "rgba(56,189,248,0.20)" },
    { x: 0.55, y: 0.1, r: 360, c: "rgba(251,191,36,0.14)" },
  ];
  blobs.forEach((b, i) => {
    const x = (b.x + 0.04 * Math.sin(t * 0.35 + i * 2 + k)) * W;
    const y = (b.y + 0.05 * Math.cos(t * 0.3 + i * 1.7 + k)) * H;
    const rg = ctx.createRadialGradient(x, y, 0, x, y, b.r);
    rg.addColorStop(0, b.c);
    rg.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = rg;
    ctx.fillRect(0, 0, W, H);
  });
  // a light grid, like a notebook of light
  ctx.save();
  ctx.globalAlpha = 0.06;
  ctx.strokeStyle = "#fff";
  ctx.lineWidth = 1;
  const off = (t * 12) % 80;
  for (let x = -80 + off; x < W; x += 80) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  for (let y = -80 + off; y < H; y += 80) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(W, y);
    ctx.stroke();
  }
  ctx.restore();
}

/** The scene's heading, sliding in with an underline that draws itself. */
function heading(ctx: CanvasRenderingContext2D, s: string, t: number, y = 150, size = 72) {
  const a = ease(t / 0.6);
  ctx.save();
  ctx.globalAlpha = a;
  ctx.translate(0, (1 - a) * 40);
  text(ctx, s, W / 2, y, { size, bold: true, width: W - 300, max: 2 });
  ctx.font = font(size, true);
  const w = Math.min(W - 300, ctx.measureText(s).width);
  const u = ease((t - 0.3) / 0.7);
  ctx.strokeStyle = C.accent;
  ctx.lineWidth = 8;
  ctx.lineCap = "round";
  ctx.beginPath();
  ctx.moveTo(W / 2 + w / 2, y + size * 0.75);
  ctx.lineTo(W / 2 + w / 2 - w * u, y + size * 0.75);
  ctx.stroke();
  ctx.restore();
}

/** When item i of n appears: spread over the first 70% of the voice. */
const showAt = (i: number, n: number, dur: number) => PAD + 0.4 + (i * (dur - PAD * 2) * 0.7) / Math.max(1, n);

function drawScene(ctx: CanvasRenderingContext2D, s: Timeline["scenes"][number], t: number, k: number, title: string) {
  const items = s.items.filter((x) => x.title || x.text);
  switch (s.layout) {
    case "title": {
      const a = ease(t / 0.8);
      ctx.save();
      ctx.globalAlpha = a;
      // a ring that turns
      ctx.strokeStyle = C.accent;
      ctx.lineWidth = 10;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(W / 2, H / 2 - 40, 330, -Math.PI / 2 + t * 0.6, -Math.PI / 2 + t * 0.6 + Math.PI * 2 * ease(t / 1.4) * 0.8);
      ctx.stroke();
      ctx.restore();
      text(ctx, s.heading || title, W / 2, H / 2 - 60, { size: 96, bold: true, width: 1100, alpha: a, max: 3 });
      text(ctx, "صادق · الطالب الذكي", W / 2, H / 2 + 170, { size: 36, color: C.accent, alpha: ease((t - 0.6) / 0.6) });
      return;
    }
    case "end": {
      const a = ease(t / 0.7);
      const pulse = 1 + 0.03 * Math.sin(t * 4);
      ctx.save();
      ctx.translate(W / 2, H / 2 - 60);
      ctx.scale(pulse, pulse);
      ctx.globalAlpha = a;
      ctx.fillStyle = "rgba(251,191,36,0.18)";
      ctx.beginPath();
      ctx.arc(0, -150, 90, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = C.accent;
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      const c = ease((t - 0.3) / 0.6);
      ctx.beginPath();
      ctx.moveTo(-40, -150);
      ctx.lineTo(-40 + 30 * Math.min(1, c * 2), -150 + 30 * Math.min(1, c * 2));
      if (c > 0.5) ctx.lineTo(-10 + 60 * ((c - 0.5) * 2), -120 - 60 * ((c - 0.5) * 2));
      ctx.stroke();
      ctx.restore();
      text(ctx, s.heading, W / 2, H / 2 + 60, { size: 76, bold: true, width: 1400, alpha: a, max: 3 });
      if (items[0]) text(ctx, items[0].text || items[0].title, W / 2, H / 2 + 230, { size: 40, color: C.soft, width: 1300, alpha: ease((t - 0.8) / 0.6), max: 2 });
      return;
    }
    case "term": {
      heading(ctx, dirOf(s.heading) === "ltr" && dirOf(items[0]?.text ?? "") === "ltr" ? "Term" : "مصطلح", t, 140, 48);
      const a = ease((t - 0.2) / 0.6);
      ctx.save();
      ctx.globalAlpha = a;
      card(ctx, 260, 260, W - 520, 520, 40);
      ctx.restore();
      text(ctx, s.heading, W / 2, 380, { size: 92, bold: true, color: C.accent, alpha: a });
      const def = items[0]?.text || items[0]?.title || "";
      // the definition writes itself as the voice goes
      const shown = Math.round(def.length * clamp((t - 0.9) / Math.max(1, s.dur * 0.6)));
      text(ctx, def.slice(0, shown), W / 2, 590, { size: 46, width: W - 700, max: 4 });
      return;
    }
    case "question": {
      heading(ctx, s.heading, t, 260, 68);
      const at = s.dur * 0.6;
      const a = ease((t - at) / 0.6);
      text(ctx, dirOf(s.heading) === "ltr" ? "?" : "؟", W / 2, 520, { size: 200, bold: true, color: C.accent2, alpha: 1 - a });
      if (a > 0) {
        ctx.save();
        ctx.globalAlpha = a;
        card(ctx, 360, 470, W - 720, 260, 36, "rgba(251,191,36,0.16)", C.accent);
        ctx.restore();
        text(ctx, items[0]?.text || items[0]?.title || "", W / 2, 600, { size: 48, bold: true, width: W - 860, alpha: a, max: 3 });
      }
      return;
    }
    case "compare": {
      heading(ctx, s.heading, t);
      const two = items.slice(0, 2);
      two.forEach((it, i) => {
        const a = ease((t - showAt(i, 2, s.dur)) / 0.6);
        // right first (Arabic reads right to left)
        const x = i === 0 ? W / 2 + 60 : 200;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate((i === 0 ? 1 : -1) * (1 - a) * 80, 0);
        card(ctx, x, 300, W / 2 - 260, 560, 40, "rgba(255,255,255,0.10)", ACCENTS[i]);
        text(ctx, it.title, x + (W / 2 - 260) / 2, 400, { size: 60, bold: true, color: ACCENTS[i] });
        text(ctx, it.text, x + (W / 2 - 260) / 2, 620, { size: 42, width: W / 2 - 360, max: 5 });
        ctx.restore();
      });
      const v = ease((t - 0.6) / 0.5);
      ctx.save();
      ctx.globalAlpha = v;
      ctx.fillStyle = C.accent;
      ctx.beginPath();
      ctx.arc(W / 2 - 10, 580, 62 * v, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
      text(ctx, dirOf(s.heading) === "ltr" ? "vs" : "مقابل", W / 2 - 10, 580, { size: 30, bold: true, color: "#1e1b4b", alpha: v });
      return;
    }
    case "steps":
    case "diagram": {
      heading(ctx, s.heading, t);
      const n = Math.max(1, Math.min(5, items.length));
      const list = items.slice(0, n);
      const cy = s.layout === "steps" ? 560 : 590;
      // the points: right to left in a line (steps), or round (diagram)
      const pts = list.map((_, i) => {
        if (s.layout === "steps") return { x: W - 260 - (i * (W - 520)) / Math.max(1, n - 1 || 1) - (n === 1 ? (W - 520) / 2 : 0), y: cy };
        const ang = -Math.PI / 2 + (i * Math.PI * 2) / n;
        return { x: W / 2 + Math.cos(ang) * 520 * (n > 2 ? 1 : 0.8), y: cy + Math.sin(ang) * 270 };
      });
      // the joining lines draw themselves between points as they appear
      for (let i = 0; i < n - (s.layout === "steps" ? 1 : n > 2 ? 0 : 1); i++) {
        const a = pts[i];
        const b = pts[(i + 1) % n];
        const p = ease((t - showAt(i + 1, n, s.dur) + 0.3) / 0.6);
        if (p <= 0) continue;
        ctx.save();
        ctx.strokeStyle = "rgba(255,255,255,0.55)";
        ctx.lineWidth = 6;
        ctx.setLineDash([18, 14]);
        ctx.lineDashOffset = -t * 40;
        ctx.beginPath();
        ctx.moveTo(a.x, a.y);
        ctx.lineTo(a.x + (b.x - a.x) * p, a.y + (b.y - a.y) * p);
        ctx.stroke();
        ctx.restore();
      }
      list.forEach((it, i) => {
        const a = ease((t - showAt(i, n, s.dur)) / 0.5);
        if (a <= 0) return;
        const { x, y } = pts[i];
        const r = s.layout === "steps" ? 86 : 96;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate(x, y);
        ctx.scale(0.6 + 0.4 * a, 0.6 + 0.4 * a);
        ctx.fillStyle = ACCENTS[i % ACCENTS.length];
        ctx.beginPath();
        ctx.arc(0, 0, r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        text(ctx, s.layout === "steps" ? String(i + 1) : it.title.slice(0, 14), x, y, { size: s.layout === "steps" ? 64 : 34, bold: true, color: "#1e1b4b", alpha: a, width: r * 1.7, max: 2 });
        const label = s.layout === "steps" ? [it.title, it.text].filter(Boolean).join(": ") : it.text;
        if (label) text(ctx, label, x, y + r + 70, { size: 32, width: s.layout === "steps" ? Math.min(380, (W - 300) / n) : 420, alpha: a, max: 3, color: C.soft });
      });
      return;
    }
    default: {
      // points: cards one under the other, each arriving with the voice
      heading(ctx, s.heading, t);
      const list = items.slice(0, 4);
      const n = Math.max(1, list.length);
      const h = Math.min(150, (H - 420) / n - 24);
      list.forEach((it, i) => {
        const a = ease((t - showAt(i, n, s.dur)) / 0.5);
        if (a <= 0) return;
        const y = 290 + i * (h + 24);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.translate((1 - a) * -60, 0);
        card(ctx, 260, y, W - 520, h, 30);
        ctx.fillStyle = ACCENTS[i % ACCENTS.length];
        ctx.beginPath();
        ctx.arc(W - 330, y + h / 2, 44, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        text(ctx, String(i + 1), W - 330, y + h / 2, { size: 44, bold: true, color: "#1e1b4b", alpha: a });
        const line = it.title && it.text ? `${it.title}: ${it.text}` : it.title || it.text;
        text(ctx, line, W - 420, y + h / 2, { size: 42, align: "right", width: W - 800, alpha: a, max: 2 });
      });
    }
  }
  void k;
}

/** One frame of the whole video at time `t` (seconds). */
export function drawFrame(ctx: CanvasRenderingContext2D, tl: Timeline, t: number) {
  const i = Math.max(0, tl.scenes.findIndex((s) => t < s.start + s.dur));
  const k = i < 0 ? tl.scenes.length - 1 : i;
  const s = tl.scenes[k] ?? tl.scenes[tl.scenes.length - 1];
  const local = t - s.start;
  background(ctx, t, k);
  // a short fade between scenes
  const fade = Math.min(clamp(local / 0.35), clamp((s.dur - local) / 0.35));
  ctx.save();
  ctx.globalAlpha = k === tl.scenes.length - 1 && local > s.dur - 0.35 ? 1 : fade;
  drawScene(ctx, s, local, k, tl.title);
  ctx.restore();
  // the narration as a caption, and the time line
  if (s.say && s.layout !== "title") {
    ctx.save();
    ctx.font = font(34);
    ctx.direction = "rtl";
    const lines = wrap(ctx, s.say, W - 420, 2);
    const bh = lines.length * 50 + 36;
    ctx.globalAlpha = 0.92 * fade;
    card(ctx, 180, H - 70 - bh, W - 360, bh, 22, "rgba(15,23,72,0.72)", "rgba(255,255,255,0.12)");
    ctx.restore();
    ctx.save();
    ctx.globalAlpha = fade;
    text(ctx, s.say, W / 2, H - 70 - bh / 2, { size: 34, width: W - 420, max: 2, lineH: 50 });
    ctx.restore();
  }
  ctx.fillStyle = "rgba(255,255,255,0.15)";
  ctx.fillRect(0, H - 10, W, 10);
  ctx.fillStyle = C.accent;
  ctx.fillRect(W - (W * t) / tl.total, H - 10, (W * t) / tl.total, 10);
}

/** All the voices on one track, each at its scene's start (after the scene's short lead-in). */
function soundtrack(tl: Timeline) {
  const out = new AudioBuffer({ length: Math.max(1, Math.ceil(tl.total * RATE)), numberOfChannels: 2, sampleRate: RATE });
  for (const s of tl.scenes) {
    if (!s.buffer) continue;
    const at = Math.round((s.start + PAD) * RATE);
    for (let c = 0; c < 2; c++) {
      const src = s.buffer.getChannelData(Math.min(c, s.buffer.numberOfChannels - 1));
      // the voice was decoded at the context's rate (48 kHz), so samples line up
      out.copyToChannel(src.subarray(0, Math.max(0, out.length - at)), c, at);
    }
  }
  return out;
}

/** Plays the video live on a canvas with its voice; returns a stop function. */
export function play(canvas: HTMLCanvasElement, tl: Timeline, onEnd: () => void, from = 0) {
  const ctx = canvas.getContext("2d")!;
  const audio = new AudioContext({ sampleRate: RATE });
  const src = audio.createBufferSource();
  src.buffer = soundtrack(tl);
  src.connect(audio.destination);
  const t0 = audio.currentTime + 0.05;
  src.start(t0, from);
  let raf = 0;
  const tick = () => {
    const t = from + audio.currentTime - t0;
    drawFrame(ctx, tl, Math.max(0, Math.min(tl.total, t)));
    if (t >= tl.total) {
      stop();
      onEnd();
      return;
    }
    raf = requestAnimationFrame(tick);
  };
  const stop = () => {
    cancelAnimationFrame(raf);
    try {
      src.stop();
    } catch {}
    void audio.close();
  };
  raf = requestAnimationFrame(tick);
  return stop;
}

/** The whole video as an MP4 with its voice (in this browser). */
export async function exportMp4(tl: Timeline, onProgress: (p: number) => void, signal?: AbortSignal): Promise<Blob> {
  const bitrate = 6_000_000;
  const codec = await getFirstEncodableVideoCodec(["avc", "vp9", "av1"], { width: W, height: H, bitrate });
  if (!codec) throw new Error("متصفحك ما يقدر يطلّع فيديو. جرّب Chrome أو Edge أو Safari الحديث.");
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const output = new Output({ format: new Mp4OutputFormat({ fastStart: "in-memory" }), target: new BufferTarget() });
  const source = new CanvasSource(canvas, { codec, bitrate, keyFrameInterval: 2 });
  output.addVideoTrack(source, { frameRate: FPS });
  const aCodec = await soundCodec(160_000);
  const sound = aCodec ? new AudioBufferSource({ codec: aCodec.codec, bitrate: aCodec.bitrate }) : null;
  if (sound) output.addAudioTrack(sound);
  await output.start();
  const frames = Math.ceil(tl.total * FPS);
  try {
    for (let f = 0; f < frames; f++) {
      if (signal?.aborted) throw new DOMException("cancelled", "AbortError");
      drawFrame(ctx, tl, f / FPS);
      await source.add(f / FPS, 1 / FPS);
      if (f % 15 === 0) onProgress(Math.min(0.97, f / frames));
    }
    if (sound) await sound.add(soundtrack(tl));
  } catch (e) {
    await output.cancel().catch(() => undefined);
    throw e;
  }
  source.close();
  sound?.close();
  await output.finalize();
  onProgress(1);
  return new Blob([(output.target as BufferTarget).buffer!], { type: "video/mp4" });
}
