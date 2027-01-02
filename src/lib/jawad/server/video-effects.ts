// «مؤثرات حيدرة» on a whole video file (the connector's tool): the same looks, table and sounds as in «حيدرة كت»
// (haidara-effects.ts), with the frames taken here and the sounds mixed beside the video's own, which keeps its level. The
// picture is copied as it is. One piece of work for one video at a time; the result joins the person's files. Free.
// Server only.

import { mkdtemp, rm, writeFile, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { FX, FX_TEXT, type FxMoment } from "@config/jawad/haidara-effects";
import { closeTimes, fxWindows, onItsMoment } from "../effects/moments";
import { hasSoundTrack, probeIsoBmff } from "../media";
import { resample } from "./audio-mix";
import { ffmpeg } from "./ffmpeg";
import { checkContacts, lookForMoments, makeEffect, type FxSheet } from "./haidara-effects";
import { JAWAD_BUCKET } from "./runtime";
import { uploadFromBuffer, type UploadRow } from "./uploads";
import { note, type VideoFx } from "./video-effects-state";

const db = () => createAdminClient();
const RATE = 48_000;
const TILE = 300;
const CLOSE = 180;

const box = (px: number) => `scale=${px}:${px}:force_original_aspect_ratio=decrease,pad=${px}:${px}:(ow-iw)/2:(oh-ih)/2:color=0x111111`;
const s = (ms: number) => (ms / 1000).toFixed(3);

/** One window's frames on sheets of twelve, with the instant of each. */
export async function windowSheets(file: string, dir: string, win: { from: number; to: number }): Promise<FxSheet[]> {
  const len = win.to - win.from;
  const step = Math.max(250, len / FX.tiles);
  const n = Math.max(1, Math.floor(len / step));
  const name = `w${win.from}`;
  await ffmpeg(["-ss", s(win.from), "-t", s(len), "-i", file, "-an", "-vf", `fps=${(1000 / step).toFixed(5)},${box(TILE)},tile=4x3`, "-frames:v", String(Math.ceil(n / FX.perSheet)), "-q:v", "4", path.join(dir, `${name}-%d.jpg`)]);
  const out: FxSheet[] = [];
  for (let i = 0; i * FX.perSheet < n; i++) {
    const data = await readFile(path.join(dir, `${name}-${i + 1}.jpg`)).catch(() => null);
    if (!data) break;
    out.push({ data: data.toString("base64"), times: Array.from({ length: Math.min(FX.perSheet, n - i * FX.perSheet) }, (_, k) => Math.round(win.from + (i * FX.perSheet + k) * step)) });
  }
  return out;
}

/** Each moment's eight frames on a row of its own, eight rows a picture. */
export async function closeSheets(file: string, moments: FxMoment[], lengthMs: number) {
  const rows: { moment: number; times: number[]; strip: Buffer }[] = [];
  const left = moments.map((m, i) => ({ m, i })).filter((x) => x.m.kind !== "place");
  await Promise.all(
    Array.from({ length: 2 }, async () => {
      while (left.length) {
        const { m, i } = left.shift()!;
        const times = closeTimes(m.at, lengthMs);
        const strip = await ffmpeg(["-ss", s(times[0]), "-t", s(FX.closeTiles * FX.closeStep + 200), "-i", file, "-an", "-vf", `fps=${(1000 / FX.closeStep).toFixed(5)},${box(CLOSE)},tile=${FX.closeTiles}x1`, "-frames:v", "1", "-f", "image2pipe", "-c:v", "mjpeg", "-q:v", "4", "-"]).catch(() => null);
        if (strip?.length) rows.push({ moment: i, times, strip });
      }
    }),
  );
  rows.sort((a, b) => a.moment - b.moment);
  const out: { data: string; rows: { moment: number; times: number[] }[] }[] = [];
  for (let i = 0; i < rows.length; i += FX.closeRows) {
    const part = rows.slice(i, i + FX.closeRows);
    const pic = await sharp({ create: { width: FX.closeTiles * CLOSE, height: part.length * CLOSE, channels: 3, background: "#111111" } })
      .composite(part.map((r, k) => ({ input: r.strip, left: 0, top: k * CLOSE })))
      .jpeg({ quality: 74 })
      .toBuffer();
    out.push({ data: pic.toString("base64"), rows: part.map(({ moment, times }) => ({ moment, times })) });
  }
  return out;
}

export interface LaidSound {
  samples: Float32Array;
  rate: number;
  /** ms into its file where it starts being heard, and its instant on the video */
  in: number;
  start: number;
  /** a place's sound goes round until here (ms) */
  until?: number;
  volume: number;
}

/**
 * The sounds put over the video's own (`own`: stereo samples, side by side; null = a silent video). The video's sound is
 * never turned down or up: where both together would be too loud, only the effects give way.
 */
export function mixOver(own: Float32Array | null, lengthMs: number, sounds: LaidSound[]): Float32Array {
  const frames = Math.round((lengthMs / 1000) * RATE);
  const fx = new Float32Array(frames);
  for (const x of sounds) {
    const src = resample(x.samples, x.rate, RATE).subarray(Math.round((x.in / 1000) * RATE));
    if (!src.length) continue;
    const from = Math.round((x.start / 1000) * RATE);
    const to = Math.min(frames, x.until === undefined ? from + src.length : Math.round((x.until / 1000) * RATE));
    const fade = Math.round(RATE * (x.until === undefined ? 0.004 : 0.25));
    for (let i = Math.max(0, from); i < to; i++) {
      const k = i - from;
      const g = Math.min(1, k / fade, (to - i) / (x.until === undefined ? Math.min(RATE * 0.03, src.length / 4) : fade));
      fx[i] += src[k % src.length] * x.volume * g;
    }
  }
  const out = new Float32Array(frames * 2);
  if (own) out.set(own.subarray(0, out.length));
  // where both together would pass the top, the effects give way there (in steps of 5 ms, joined by a slope), and only there
  const block = RATE / 200;
  const need = new Float32Array(Math.ceil(frames / block) + 1).fill(1);
  for (let i = 0; i < frames; i++) {
    const f = Math.abs(fx[i]);
    if (f < 0.02) continue;
    const room = 0.97 - Math.max(Math.abs(out[i * 2]), Math.abs(out[i * 2 + 1]));
    const b = Math.floor(i / block);
    need[b] = Math.min(need[b], Math.max(0.3, room / f));
  }
  const gain = need.map((_, b) => Math.min(...[-2, -1, 0, 1, 2].map((d) => need[b + d] ?? 1)));
  for (let i = 0; i < frames; i++) {
    const b = Math.floor(i / block);
    const g = gain[b] + ((gain[b + 1] ?? gain[b]) - gain[b]) * ((i % block) / block);
    out[i * 2] += fx[i] * g;
    out[i * 2 + 1] += fx[i] * g;
  }
  return out;
}

const samplesOf = (b: Buffer) => new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + (b.length - (b.length % 4))));
const bytesOf = (x: Float32Array) => Buffer.from(x.buffer, x.byteOffset, x.byteLength);

/** The video's own sound as it is heard from its first picture on. */
export const ownSound = async (file: string) => samplesOf(await ffmpeg(["-i", file, "-vn", "-af", "aresample=async=1:first_pts=0", "-ac", "2", "-ar", String(RATE), "-f", "f32le", "-"]));
/** The same picture, untouched, with this sound. */
export const withSound = (file: string, sound: Float32Array, out: string) =>
  ffmpeg(["-f", "f32le", "-ar", String(RATE), "-ac", "2", "-i", "pipe:0", "-i", file, "-map", "1:v:0", "-map", "0:a:0", "-c:v", "copy", "-c:a", "aac", "-b:a", "256k", "-movflags", "+faststart", "-y", out], { input: bytesOf(sound) });

/** The work itself, from the stored video to the finished one. Never throws: its end is in its note. */
export async function runVideoFx(w: VideoFx): Promise<void> {
  const dir = await mkdtemp(path.join(tmpdir(), "hfx-"));
  try {
    const { data: row } = await db().from("jawad_uploads").select("*").eq("id", w.upload).eq("user_id", w.user).maybeSingle();
    const up = row as UploadRow | null;
    const dl = up ? await storage.from(JAWAD_BUCKET).download(up.storage_path) : null;
    if (!up || !dl?.data) throw new UserError(FX_TEXT.gone, 404);
    const bytes = new Uint8Array(await dl.data.arrayBuffer());
    const lengthMs = probeIsoBmff(bytes).durationMs ?? up.duration_ms ?? 0;
    if (lengthMs < FX.minMs) throw new UserError(FX_TEXT.short, 400);
    if (lengthMs > FX.maxMs + 500) throw new UserError(FX_TEXT.long, 400);
    const hasSound = hasSoundTrack(bytes);
    const file = path.join(dir, up.mime === "video/quicktime" ? "in.mov" : "in.mp4");
    await writeFile(file, bytes);

    const who = { userId: w.user, ref: `haidara-vfx:${w.run}` };
    const table: FxMoment[] = [];
    for (const win of fxWindows(lengthMs)) {
      await note(w, { step: FX_TEXT.looking });
      const found = await lookForMoments(who, { sheets: await windowSheets(file, dir, win), window: win, lengthMs, hasSound, note: w.note });
      if (!found.length) continue;
      await note(w, { step: FX_TEXT.checking });
      table.push(...(await checkContacts(who, found, await closeSheets(file, found, lengthMs), `close-${win.from}`)));
    }
    if (!table.length) return void (await note(w, { state: "done", step: "", effects: [], failed: 0 }));

    const sounds: LaidSound[] = [];
    const made: { at: number; name: string }[] = [];
    let done = 0;
    let failed = 0;
    const left = table.map((m, i) => ({ m, i }));
    await note(w, { step: FX_TEXT.making(0, table.length) });
    await Promise.all(
      Array.from({ length: FX.parallel }, async () => {
        while (left.length) {
          const { m, i } = left.shift()!;
          try {
            const x = await makeEffect(who, m, `make-${i}`);
            const on = m.kind === "place" ? { start: m.at, in: 0 } : onItsMoment(m, x);
            sounds.push({ samples: x.samples, rate: x.rate, ...on, ...(m.kind === "place" ? { until: m.until } : {}), volume: m.volume });
            made.push({ at: Math.round(m.at) / 1000, name: m.name });
          } catch {
            failed++;
          }
          await note(w, { step: FX_TEXT.making(++done, table.length) });
        }
      }),
    );
    if (!sounds.length) throw new UserError(FX_TEXT.cantMake, 502);
    await note(w, { step: FX_TEXT.mixing });
    const out = path.join(dir, "out.mp4");
    await withSound(file, mixOver(hasSound ? await ownSound(file) : null, lengthMs, sounds), out);
    const name = (up.file_name ?? "video").replace(/\.[a-z0-9]{2,4}$/i, "");
    const result = await uploadFromBuffer(w.user, new Uint8Array(await readFile(out)), `${name} - مؤثرات حيدرة.mp4`);
    await note(w, { state: "done", step: "", effects: made.sort((a, b) => a.at - b.at), failed, result: result.id });
  } catch (e) {
    if (!(e instanceof UserError)) console.error("haidara video effects", e);
    await note(w, { state: "failed", step: "", error: e instanceof UserError ? e.message : FX_TEXT.cantMix });
  } finally {
    await rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}
