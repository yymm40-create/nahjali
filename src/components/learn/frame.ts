// A picture for an episode, taken from its own video in the owner's browser: from the file he is uploading, or (a lesson uploaded
// before) from two of its locked pieces, asked for the way the player asks. The brightest, richest of a few moments wins, so it is not
// a black opening or an empty wall.

import { ALL_FORMATS, BlobSource, CanvasSink, Input } from "mediabunny";
import { aad, fromB64, importKey, open } from "@/lib/learn/crypto";
import { frameScore } from "@config/learn";
import type { PlayInfo } from "./stream";

type Canvas = HTMLCanvasElement | OffscreenCanvas;
interface Shot {
  canvas: Canvas;
  score: number;
}

const WIDTH = 1280;

function score(c: Canvas): number {
  const s = document.createElement("canvas");
  s.width = 32;
  s.height = 18;
  const g = s.getContext("2d", { willReadFrequently: true });
  if (!g) return 0;
  g.drawImage(c, 0, 0, 32, 18);
  return frameScore(g.getImageData(0, 0, 32, 18).data);
}

/** The best frame of this blob among these moments (parts of its length, 0–1). */
async function best(blob: Blob, parts: number[]): Promise<Shot | null> {
  const input = new Input({ source: new BlobSource(blob), formats: ALL_FORMATS });
  try {
    const track = await input.getPrimaryVideoTrack();
    if (!track || !(await track.canDecode())) return null;
    const from = await track.getFirstTimestamp();
    const to = await track.computeDuration();
    const sink = new CanvasSink(track, { width: WIDTH });
    let top: Shot | null = null;
    for (const p of parts) {
      const f = await sink.getCanvas(from + (to - from) * p);
      if (!f) continue;
      const n = score(f.canvas);
      if (!top || n > top.score) top = { canvas: f.canvas, score: n };
    }
    return top;
  } finally {
    input.dispose();
  }
}

async function jpeg(shot: Shot | null): Promise<File | null> {
  if (!shot) return null;
  const c = document.createElement("canvas");
  c.width = shot.canvas.width;
  c.height = shot.canvas.height;
  c.getContext("2d")!.drawImage(shot.canvas, 0, 0);
  const blob = await new Promise<Blob | null>((r) => c.toBlob(r, "image/jpeg", 0.86));
  return blob ? new File([blob], "thumb.jpg", { type: "image/jpeg" }) : null;
}

/** From the file being uploaded. null = this browser can't open its pictures (the upload itself is not touched). */
export const frameOfFile = async (file: Blob) => jpeg(await best(file, [0.06, 0.18, 0.32, 0.5, 0.7]).catch(() => null));

/** From a lesson that is already up: nothing of it is changed. */
export async function frameOfLesson(lessonId: string): Promise<File | null> {
  const post = (url: string, body: unknown) => fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const res = await post("/api/learn/play", { lessonId });
  if (!res.ok) return null;
  const info = (await res.json()) as PlayInfo;
  try {
    const key = await importKey(fromB64(info.key));
    const piece = async (n: number) => {
      const r = await fetch(`/api/learn/seg?s=${info.session}&n=${n}`, { headers: { "x-learn": "1" }, cache: "no-store" });
      if (!r.ok) throw new Error(`piece ${n}`);
      return open(key, new Uint8Array(await r.arrayBuffer()), aad("s", info.session, lessonId, n));
    };
    const segs = info.manifest.segments;
    const init = await piece(0);
    let top: Shot | null = null;
    for (const i of new Set([0.15, 0.45].map((p) => Math.min(segs.length - 1, Math.floor(segs.length * p))))) {
      const shot = await best(new Blob([init as BlobPart, (await piece(segs[i].n)) as BlobPart]), [0.2, 0.7]).catch(() => null);
      if (shot && (!top || shot.score > top.score)) top = shot;
    }
    return await jpeg(top);
  } catch {
    return null;
  } finally {
    void post("/api/learn/beat", { session: info.session, end: true }).catch(() => null);
  }
}
