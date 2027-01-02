// «مؤثرات حيدرة» · the arithmetic of it: the windows a clip is read in, the frames looked at, the table of moments put
// right, the close look that gives each its exact instant, and where a made sound really begins. Pure.

import { FX, type FxMoment } from "@config/jawad/haidara-effects";

/** The windows a part `lengthMs` long is read in; a short rest joins the one before it. */
export function fxWindows(lengthMs: number): { from: number; to: number }[] {
  const n = Math.max(1, Math.round(lengthMs / FX.windowMs));
  const step = lengthMs / n;
  return Array.from({ length: n }, (_, i) => ({ from: Math.round(i * step), to: Math.round((i + 1) * step) }));
}

/** The eight instants looked at around a moment (ms), inside 0…lengthMs. */
export function closeTimes(at: number, lengthMs: number): number[] {
  const span = (FX.closeTiles - 1) * FX.closeStep;
  const from = Math.max(0, Math.min(at - span / 2, lengthMs - 1 - span));
  return Array.from({ length: FX.closeTiles }, (_, i) => Math.round(Math.min(Math.max(0, lengthMs - 1), from + i * FX.closeStep)));
}

const clamp = (v: unknown, lo: number, hi: number, or: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : or);
const words = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

/** The table as it came back for one window, put right: inside the window, in order, within the limits. */
export function cleanMoments(raw: unknown, win: { from: number; to: number }): FxMoment[] {
  const list = (Array.isArray(raw) ? raw : [])
    .map((x) => (x ?? {}) as Record<string, unknown>)
    .map((x) => ({ at: Number(x.at) * 1000, until: Number(x.until) * 1000, kind: (x.kind === "place" || x.kind === "move" ? x.kind : "hit") as FxMoment["kind"], seconds: x.seconds, sound: words(x.sound, 400), name: words(x.name, 40), volume: x.volume }))
    .filter((x) => x.sound && Number.isFinite(x.at) && x.at >= win.from - 50 && x.at < win.to - 50)
    .sort((a, b) => a.at - b.at);
  const out: FxMoment[] = [];
  let total = 0;
  for (const x of list) {
    if (out.length >= FX.momentsPerWindow) break;
    const at = Math.round(Math.max(win.from, x.at));
    const place = x.kind === "place";
    const until = place ? Math.round(Math.min(win.to, Math.max(at + 500, Number.isFinite(x.until) ? x.until : win.to))) : undefined;
    const want = place ? (until! - at) / 1000 : clamp(x.seconds, FX.minSec, FX.maxSec, 1.5);
    const seconds = Math.round(Math.min(place ? FX.placeMaxSec : FX.maxSec, Math.max(FX.minSec, want)) * 10) / 10;
    if (total + seconds > FX.secondsPerWindow) continue;
    total += seconds;
    out.push({ at, kind: x.kind, ...(until !== undefined ? { until } : {}), seconds, sound: x.sound, name: x.name || "مؤثر", volume: Math.round(clamp(x.volume, 0.1, 1, place ? 0.3 : 0.75) * 100) / 100 });
  }
  return out;
}

/**
 * The close look's answer on each moment: the tile where the contact is seen gives its instant; a moment that is not
 * there is dropped; one it is not sure of stays where it was. `rows`: the eight instants shown for each.
 */
export function applyContacts(moments: FxMoment[], rows: Map<number, number[]>, raw: unknown): FxMoment[] {
  const said = new Map<number, { tile: unknown; there: unknown }>();
  for (const x of Array.isArray(raw) ? (raw as Record<string, unknown>[]) : []) if (x && typeof x.moment === "number") said.set(x.moment, { tile: x.tile, there: x.there });
  return moments
    .flatMap((m, i) => {
      const times = rows.get(i);
      const s = said.get(i + 1);
      if (!times || !s) return [m];
      if (s.there === false) return [];
      const at = typeof s.tile === "number" ? times[s.tile - 1] : undefined;
      return [at === undefined ? m : { ...m, at }];
    })
    .sort((a, b) => a.at - b.at);
}

/**
 * Where a made sound begins in its file, and where its blow is (ms): the silence before it is not played, and a hit is
 * laid so that its blow — not the breath of sound before it — falls on the contact.
 */
export function soundBeginning(x: Float32Array, rate: number): { in: number; blow: number } {
  const limit = Math.min(x.length, Math.round(rate * 1.5));
  const step = Math.max(1, Math.round(rate * 0.005));
  let top = 0;
  const loud: number[] = [];
  for (let i = 0; i < limit; i += step) {
    let s = 0;
    const end = Math.min(limit, i + step);
    for (let j = i; j < end; j++) s += x[j] * x[j];
    const v = Math.sqrt(s / (end - i));
    loud.push(v);
    top = Math.max(top, v);
  }
  if (top < 1e-4) return { in: 0, blow: 0 };
  const first = loud.findIndex((v) => v >= Math.max(0.006, top * 0.04));
  const blow = loud.findIndex((v) => v >= top * 0.5);
  const a = Math.max(0, first < 0 ? 0 : first * 5 - 5);
  return { in: a, blow: Math.max(a, blow * 5) };
}

/** Where a sound goes on the clock so its blow is on its moment: its place (ms) and how far into its file it starts. */
export function onItsMoment(m: Pick<FxMoment, "at" | "kind">, s: { in: number; blow: number }, from = 0): { start: number; in: number } {
  const lead = m.kind === "hit" ? s.blow - s.in : 0;
  const start = m.at - lead;
  return start >= from ? { start, in: s.in } : { start: from, in: s.in + (from - start) };
}
