// «الكاميرا على الفيديو» (the owner, 15 Dec 2026: «لازم يرندر المقطع كامل ما ينزله فالمونتاج… كل شي بحيدرا ماكس»): the
// jump cuts and the slow zooms of a talking video are NOT drawn by the lab any more — حيدرا ماكس plans them as camera
// cuts, and they land on the person's own clips in the timeline as real keyframes (editable by hand), while the lab draws
// only the graphics, on a transparent layer over the clips. The kit has the same math (K.footage.cam), checked against
// this one by tests/editor/scene/camera.test.ts. Pure.

import type { Key } from "@/lib/editor/model";

/** One camera shot: it starts with a hard cut at `at` seconds at zoom `zoom`, and drifts to `push` before the next cut. */
export interface CameraCut {
  at: number;
  zoom: number;
  push: number;
}
export interface FacePoint {
  t: number;
  x: number;
  y: number;
  w?: number;
  h?: number;
}
export interface Cam {
  zoom: number;
  /** the clip's centre as a fraction of the frame (what a clip's transform holds) */
  x: number;
  y: number;
}

export const ZOOM_MAX = 2.6;
const MIN_GAP = 0.4;
const HIT = 1.07;
const HIT_S = 0.2;
const STEP_S = 0.6;

const num = (v: unknown, a: number, b: number, d: number) => {
  const n = typeof v === "number" ? v : Number(v);
  return Number.isFinite(n) ? Math.min(b, Math.max(a, n)) : d;
};

/** The camera cuts of a plan made safe: sorted, the first at 0, no two closer than 0.4 s, zooms 1–2.6. */
export function readCuts(raw: unknown, secs: number): CameraCut[] {
  const cuts = (Array.isArray(raw) ? raw : [])
    .slice(0, 400)
    .map((x) => {
      const o = (x ?? {}) as Record<string, unknown>;
      const zoom = num(o.zoom, 1, ZOOM_MAX, 1);
      return { at: num(o.at, 0, Math.max(0, secs - 0.2), 0), zoom, push: num(o.push, 1, ZOOM_MAX, zoom) };
    })
    .sort((a, b) => a.at - b.at);
  const out: CameraCut[] = [];
  for (const c of cuts) if (!out.length || c.at - out[out.length - 1].at >= MIN_GAP) out.push(c);
  if (out.length && out[0].at > 0) out[0] = { ...out[0], at: 0 };
  return out;
}

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const smooth = (e0: number, e1: number, x: number) => {
  const t = clamp((x - e0) / (e1 - e0 || 1e-9), 0, 1);
  return t * t * (3 - 2 * t);
};

/** Where the face is at `t` (seconds), glided between the measured moments; the middle-upper when none were measured. */
export function faceAt(faces: FacePoint[], t: number): { x: number; y: number } {
  if (!faces.length) return { x: 0.5, y: 0.36 };
  if (t <= faces[0].t) return faces[0];
  const last = faces[faces.length - 1];
  if (t >= last.t) return last;
  for (let i = 1; i < faces.length; i++) {
    if (faces[i].t >= t) {
      const a = faces[i - 1], b = faces[i], k = smooth(a.t, b.t, t);
      return { x: a.x + (b.x - a.x) * k, y: a.y + (b.y - a.y) * k };
    }
  }
  return last;
}

/** The camera at `t` seconds (the hit: a shot starts 7% bigger for 0.2 s). A hard cut at every `at`, a slow drift inside. */
export function camAt(cuts: CameraCut[], faces: FacePoint[], t: number, secs: number): Cam {
  if (!cuts.length) return { zoom: 1, x: 0.5, y: 0.5 };
  let i = 0;
  while (i + 1 < cuts.length && cuts[i + 1].at <= t) i++;
  const c = cuts[i];
  const end = i + 1 < cuts.length ? cuts[i + 1].at : secs;
  const k = clamp((t - c.at) / Math.max(0.05, end - c.at), 0, 1);
  let z = c.zoom + (c.push - c.zoom) * k;
  if (i > 0 && t - c.at < HIT_S) z *= 1 + (HIT - 1) * (1 - (t - c.at) / HIT_S);
  const f = faceAt(faces, t);
  const ty = 0.5 - 0.14 * clamp((z - 1) / 0.8, 0, 1);
  const lo = 1 - z / 2, hi = z / 2;
  return { zoom: z, x: clamp(0.5 - (f.x - 0.5) * z, Math.min(lo, hi), Math.max(lo, hi)), y: clamp(ty - (f.y - 0.5) * z, Math.min(lo, hi), Math.max(lo, hi)) };
}

/** A clip as the timeline holds it (ms): where it starts, its source in/out and its speed. */
export interface CamClip {
  id: string;
  start: number;
  in: number;
  out: number;
  speed: number;
  /** the clip's rotation and opacity are kept; the camera sets x, y and scale */
  rotate?: number;
  opacity?: number;
}

/**
 * The keyframes that make the camera on the person's own clips. `originMs` is the timeline time of the piece's second 0
 * (the first clip's start). Each clip gets keys only for the shots that fall on it: a key at its entry and exit, at every
 * cut (the old shot's last value just before, the new one's first at the cut), the hit's settle, and a step every 0.6 s so
 * the push follows the face.
 */
export function cameraKeys(clips: CamClip[], originMs: number, cuts: CameraCut[], faces: FacePoint[], secs: number): { clipId: string; keys: Key[] }[] {
  if (!cuts.length) return [];
  const out: { clipId: string; keys: Key[] }[] = [];
  for (const c of clips) {
    const speed = c.speed > 0 ? c.speed : 1;
    const len = Math.max(0, (c.out - c.in) / speed);
    const p0 = (c.start - originMs) / 1000, p1 = (c.start + len - originMs) / 1000;
    const times = new Set<number>([p0, p1 - 0.001]);
    for (const [i, k] of cuts.entries()) {
      const end = i + 1 < cuts.length ? cuts[i + 1].at : secs;
      if (end <= p0 || k.at >= p1) continue;
      times.add(k.at);
      if (k.at - 0.02 > p0) times.add(k.at - 0.02);
      times.add(k.at + HIT_S);
      for (let t = k.at + STEP_S; t < end - 0.05; t += STEP_S) times.add(t);
      times.add(end - 0.02);
    }
    const keys: Key[] = [...times]
      .filter((t) => t >= p0 - 1e-6 && t < p1)
      .sort((a, b) => a - b)
      .map((t) => {
        const cam = camAt(cuts, faces, t, secs);
        return { t: Math.round(c.in + (t - p0) * 1000 * speed), x: Math.round(cam.x * 1e4) / 1e4, y: Math.round(cam.y * 1e4) / 1e4, scale: Math.round(cam.zoom * 1e4) / 1e4, rotate: c.rotate ?? 0, opacity: c.opacity ?? 1 };
      })
      .filter((k, i, all) => i === 0 || k.t !== all[i - 1].t)
      .slice(0, 190);
    if (keys.length) out.push({ clipId: c.id, keys });
  }
  return out;
}
