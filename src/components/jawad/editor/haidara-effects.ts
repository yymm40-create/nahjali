// «مؤثرات حيدرة» — the browser's part: the chosen clip is seen as it plays on the timeline (only its trimmed part, at its
// own speed), its frames go up with their times, each moment is looked at closely, and its sounds come back one by one.
// Laying them is src/lib/editor/effects-lay.ts; what they are is decided on the server.

import { postJson } from "@/lib/fetch";
import { FX, FX_TEXT } from "@config/jawad/haidara-effects";
import { closeTimes } from "@/lib/jawad/effects/moments";
import { sourceOf, type MadeEffect } from "@/lib/editor/effects-lay";
import { clipLength, type Clip } from "@/lib/editor/model";
import { rampSource } from "@/lib/editor/ramp";
import { findCuts, pickTimes } from "@/lib/editor/watch";
import type { EditorAsset } from "./types";
import { measure, open, seek, sheetsOf } from "./watch";

const url = (projectId: string) => `/api/jawad/editor/projects/${projectId}`;
const TILE = 180;

interface Listed {
  at: number;
  until?: number;
  kind: string;
  name: string;
  volume: number;
}
/** What one run left: its sounds, and the moments whose sound failed (asked for again with `again`). */
export interface EffectsRun {
  run: string;
  /** the clip as it was seen: its times belong to it */
  clip: Clip;
  moments: Listed[];
  made: MadeEffect[];
  assets: EditorAsset[];
  failed: number[];
}

/** Each moment's eight frames on a row of its own. */
async function closeSheets(v: HTMLVideoElement, clip: Clip, lengthMs: number, moments: Listed[], signal?: AbortSignal) {
  const out: { data: string; rows: { moment: number; times: number[] }[] }[] = [];
  const shown = moments.map((m, i) => ({ m, i })).filter((x) => x.m.kind !== "place");
  for (let s = 0; s < shown.length; s += FX.closeRows) {
    if (signal?.aborted) break;
    const part = shown.slice(s, s + FX.closeRows);
    const c = document.createElement("canvas");
    c.width = FX.closeTiles * TILE;
    c.height = part.length * TILE;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "#111";
    ctx.fillRect(0, 0, c.width, c.height);
    const rows: { moment: number; times: number[] }[] = [];
    for (const [r, x] of part.entries()) {
      const times = closeTimes(x.m.at, lengthMs);
      for (const [i, t] of times.entries()) {
        await seek(v, rampSource(clip, clip.start + t));
        const k = Math.min((TILE - 2) / v.videoWidth, (TILE - 2) / v.videoHeight);
        const [w, h] = [v.videoWidth * k, v.videoHeight * k];
        ctx.drawImage(v, i * TILE + (TILE - w) / 2, r * TILE + (TILE - h) / 2, w, h);
      }
      rows.push({ moment: x.i, times });
    }
    out.push({ data: c.toDataURL("image/jpeg", 0.72).split(",")[1], rows });
  }
  return out;
}

/** The sounds of these moments, a few at a time; one that fails leaves the others alone. */
async function make(projectId: string, w: Pick<EffectsRun, "run" | "clip" | "moments">, which: number[], onStep: (s: string) => void, signal?: AbortSignal) {
  const made: MadeEffect[] = [];
  const assets: EditorAsset[] = [];
  const failed: number[] = [];
  const left = [...which];
  let done = 0;
  onStep(FX_TEXT.making(0, which.length));
  await Promise.all(
    Array.from({ length: Math.min(FX.parallel, left.length) }, async () => {
      while (left.length) {
        const i = left.shift()!;
        if (signal?.aborted) {
          failed.push(i);
          continue;
        }
        const m = w.moments[i];
        try {
          const { asset } = await postJson<{ asset: EditorAsset }>(url(projectId), { action: "effects_make", clipId: w.clip.id, run: w.run, moment: i });
          assets.push(asset);
          made.push({ assetId: asset.id, src: sourceOf(w.clip, m.at), ...(m.until !== undefined ? { srcUntil: sourceOf(w.clip, m.until) } : {}), volume: m.volume, lengthMs: asset.durationMs ?? 1000, mark: asset.fx! });
        } catch {
          failed.push(i);
        }
        onStep(FX_TEXT.making(++done, which.length));
      }
    }),
  );
  return { made, assets, failed: failed.sort((a, b) => a - b) };
}
const end = (projectId: string, w: Pick<EffectsRun, "run" | "clip">, failed: boolean) => postJson(url(projectId), { action: "effects_end", clipId: w.clip.id, run: w.run, failed }).catch(() => null);

/** The whole of it, from the clip to its sounds. Null: nothing in it needs one. */
export async function effectsOf(projectId: string, src: string, clip: Clip, o: { hasSound: boolean; note?: string; onStep: (s: string) => void; signal?: AbortSignal }): Promise<EffectsRun | null> {
  const { onStep, signal } = o;
  const lengthMs = Math.round(clipLength(clip));
  onStep(FX_TEXT.looking);
  const { run, windows } = await postJson<{ run: string; windows: { from: number; to: number }[] }>(url(projectId), { action: "effects_start", clipId: clip.id, lengthMs, hasSound: o.hasSound });
  const stop = () => {
    if (signal?.aborted) throw Object.assign(new Error("⏹️ وقّفت الطلب."), { name: "AbortError" });
  };
  let v: Awaited<ReturnType<typeof open>> | null = null;
  try {
    v = await open(src).catch(() => {
      throw new Error(FX_TEXT.cantSee);
    });
    const quiet = () => {};
    const stats = await measure(v, clip, quiet, signal);
    const cuts = findCuts(stats);
    for (const [i, win] of windows.entries()) {
      stop();
      onStep(FX_TEXT.looking);
      const [a, b] = [clip.start + win.from, clip.start + win.to];
      const here = cuts.filter((c) => c >= a && c < b);
      const sheets = await sheetsOf(v, clip, pickTimes(a, b, here, FX.tiles), quiet, signal);
      stop();
      const rel = (t: number) => Math.round(t - clip.start);
      const seen = await postJson<{ first: number; moments: Listed[] }>(url(projectId), { action: "effects_look", clipId: clip.id, run, window: i, sheets: sheets.map((s) => ({ data: s.data, times: s.times.map(rel) })), cuts: here.map(rel), note: o.note ?? "" }, signal);
      if (!seen.moments.some((m) => m.kind !== "place")) continue;
      onStep(FX_TEXT.checking);
      const close = await closeSheets(v, clip, lengthMs, seen.moments, signal);
      stop();
      await postJson(url(projectId), { action: "effects_check", clipId: clip.id, run, first: seen.first, sheets: close }, signal);
    }
    stop();
    const { moments } = await postJson<{ moments: Listed[] }>(url(projectId), { action: "effects_list", clipId: clip.id, run });
    const r = await make(projectId, { run, clip, moments }, moments.map((_, i) => i), onStep, signal);
    await end(projectId, { run, clip }, r.failed.length > 0);
    return moments.length ? { run, clip, moments, ...r } : null;
  } catch (e) {
    await end(projectId, { run, clip }, false);
    throw e;
  } finally {
    if (v) {
      v.pause();
      v.removeAttribute("src");
      v.load();
    }
  }
}

/** The moments whose sound failed, asked for again. */
export async function effectsAgain(projectId: string, was: EffectsRun, onStep: (s: string) => void): Promise<EffectsRun> {
  const r = await make(projectId, was, was.failed, onStep);
  await end(projectId, was, r.failed.length > 0);
  return { ...was, ...r };
}

export const redoEffectAsset = (projectId: string, assetId: string) => postJson<{ asset: EditorAsset }>(url(projectId), { action: "effects_redo", assetId }).then((r) => r.asset);
