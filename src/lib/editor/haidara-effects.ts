// «مؤثرات حيدرة» in «حيدرة كت» — the server's side: one piece of work on a clip at a time, its table of moments kept here
// (the page never says what to make, only which moment), each sound a new file of the project. Free: no price, nothing
// held, nothing taken; the costs are written in the site's own. Server only.

import { createHash, randomBytes } from "crypto";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { FX, FX_TEXT, type FxMoment } from "@config/jawad/haidara-effects";
import { fxWindows } from "@/lib/jawad/effects/moments";
import { checkContacts, lookForMoments, makeEffect, type FxSheet } from "@/lib/jawad/server/haidara-effects";
import { addFile } from "./generate";
import type { FxMark } from "./effects-lay";
import { assetViews, isUuid, stillOpen, type AssetView, type EditorProject } from "./server";

const db = () => createAdminClient();
/** Work nobody went on with for this long is over (the page was closed). */
const LOST_MS = 4 * 60_000;

interface Work {
  run: string;
  state: "working" | "partial";
  lengthMs: number;
  hasSound: boolean;
  moments: FxMoment[];
  at: string;
}
type Body = Record<string, unknown>;
const clipOf = (b: Body) => {
  const id = typeof b.clipId === "string" ? b.clipId.slice(0, 60) : "";
  if (!/^[\w-]{1,60}$/.test(id)) throw new UserError(FX_TEXT.pickVideo, 400);
  return id;
};
// (a settings key is 64 characters at most)
const short = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 40);
const keyOf = (p: EditorProject, clip: string) => `haidara-fx:${short(`${p.id}:${clip}`)}`;
const fresh = (w: Work) => Date.now() - new Date(w.at).getTime() < LOST_MS;

async function read(key: string): Promise<Work | null> {
  const { data } = await db().from("jawad_settings").select("value").eq("key", key).maybeSingle();
  return (data?.value as Work | undefined) ?? null;
}
/** Kept only while the row is still this run's. */
async function keep(key: string, w: Work) {
  await db().from("jawad_settings").update({ value: { ...w, at: new Date().toISOString() } }).eq("key", key).eq("value->>run", w.run);
}
async function mine(p: EditorProject, b: Body) {
  const key = keyOf(p, clipOf(b));
  const w = await read(key);
  if (!w || w.run !== b.run) throw new UserError(FX_TEXT.gone, 409);
  return { key, w };
}
const who = (p: EditorProject, run: string) => ({ userId: p.user_id, ref: `haidara-fx:${run}` });

/** Takes the clip: of two presses at the same moment only one gets it, and a second while the first works is told so. */
export async function startEffects(p: EditorProject, b: Body) {
  stillOpen(p);
  const clip = clipOf(b);
  const lengthMs = Math.round(Number(b.lengthMs));
  if (!(lengthMs >= FX.minMs)) throw new UserError(FX_TEXT.short, 400);
  if (lengthMs > FX.maxMs + 50) throw new UserError(FX_TEXT.long, 400);
  const key = keyOf(p, clip);
  const w: Work = { run: randomBytes(9).toString("hex"), state: "working", lengthMs, hasSound: b.hasSound === true, moments: [], at: new Date().toISOString() };
  const { error } = await db().from("jawad_settings").insert({ key, value: w, updated_by: p.user_id });
  if (error) {
    const old = await read(key);
    if (!old || (old.state === "working" && fresh(old))) throw new UserError(FX_TEXT.busy, 409);
    const { data } = await db().from("jawad_settings").update({ value: w }).eq("key", key).eq("value->>run", old.run).eq("value->>at", old.at).select("key");
    if (!data?.length) throw new UserError(FX_TEXT.busy, 409);
  }
  return { run: w.run, windows: fxWindows(lengthMs) };
}

const times = (v: unknown, n: number, max: number) => (Array.isArray(v) ? v.map(Number).filter((x) => Number.isFinite(x) && x >= 0 && x <= max).map(Math.round).slice(0, n) : []);
const jpeg = (v: unknown, max = 900_000): v is string => typeof v === "string" && v.length < max && /^[A-Za-z0-9+/]+=*$/.test(v);

/** One window looked at: its moments join the table. Answers with the table's new part and where it starts in it. */
export async function lookEffects(p: EditorProject, b: Body) {
  const { key, w } = await mine(p, b);
  const win = fxWindows(w.lengthMs)[Number(b.window)];
  if (!win) throw new UserError(FX_TEXT.cantSee, 400);
  const sheets: FxSheet[] = (Array.isArray(b.sheets) ? (b.sheets as Body[]) : []).filter((s) => jpeg(s?.data)).slice(0, Math.ceil(FX.tiles / FX.perSheet)).map((s) => ({ data: String(s.data), times: times(s.times, FX.perSheet, w.lengthMs) }));
  // (the same window asked for again, after a lost answer, takes the place of what it gave before)
  const before = w.moments.filter((m) => m.at < win.from);
  const found = await lookForMoments(who(p, w.run), { sheets, window: win, lengthMs: w.lengthMs, hasSound: w.hasSound, cuts: times(b.cuts, 60, w.lengthMs), note: typeof b.note === "string" ? b.note : "" });
  await keep(key, { ...w, moments: [...before, ...found] });
  return { first: before.length, moments: found.map(({ at, until, kind, name }) => ({ at, until, kind, name })) };
}

/** The close look at the moments a window gave. */
export async function checkEffects(p: EditorProject, b: Body) {
  const { key, w } = await mine(p, b);
  const first = Math.max(0, Math.round(Number(b.first)) || 0);
  const part = w.moments.slice(first);
  const sheets = (Array.isArray(b.sheets) ? (b.sheets as Body[]) : [])
    .filter((s) => jpeg(s?.data))
    .slice(0, Math.ceil(FX.momentsPerWindow / FX.closeRows))
    .map((s) => ({
      data: String(s.data),
      rows: (Array.isArray(s.rows) ? (s.rows as Body[]) : []).slice(0, FX.closeRows).map((r) => ({ moment: Number(r.moment), times: times(r.times, FX.closeTiles, w.lengthMs) })).filter((r) => r.times.length === FX.closeTiles),
    }));
  const checked = await checkContacts(who(p, w.run), part, sheets, `close-${first}`);
  await keep(key, { ...w, moments: [...w.moments.slice(0, first), ...checked] });
  return { moments: checked.length };
}

/** What is to be made, once every window was looked at. */
export async function listEffects(p: EditorProject, b: Body) {
  const { w } = await mine(p, b);
  return { moments: w.moments.map(({ at, until, kind, name, volume }) => ({ at, until, kind, name, volume })) };
}

async function file(p: EditorProject, clip: string, m: Pick<FxMoment, "kind" | "sound" | "seconds" | "name">, run: string, step: string, more: Record<string, unknown> = {}) {
  const s = await makeEffect(who(p, run), m, step);
  const mark: FxMark = { clip, kind: m.kind, in: s.in, blow: s.blow };
  return addFile(p, { bytes: s.file(), mime: "audio/wav", ext: "wav", kind: "audio", name: `مؤثر حيدرة: ${m.name}`, durationMs: s.lengthMs, meta: { made: "haidara-effects", fx: mark, sound: m.sound, seconds: m.seconds, label: m.name, run, ...more } });
}

/** `make` once for `claim` at a time: a second press of the same one while it is being made is told so. */
async function once<T>(claim: string, userId: string, make: () => Promise<T>): Promise<T> {
  const key = `haidara-fx-one:${short(claim)}`;
  const row = { key, value: { at: new Date().toISOString() }, updated_by: userId };
  const { error } = await db().from("jawad_settings").insert(row);
  if (error) {
    const { data } = await db().from("jawad_settings").update({ value: row.value }).eq("key", key).lt("value->>at", new Date(Date.now() - LOST_MS).toISOString()).select("key");
    if (!data?.length) throw new UserError(FX_TEXT.busy, 409);
  }
  try {
    return await make();
  } finally {
    await db().from("jawad_settings").delete().eq("key", key);
  }
}

const madeBefore = async (p: EditorProject, match: Record<string, unknown>): Promise<AssetView | null> => {
  const { data } = await db().from("editor_assets").select("id").eq("project_id", p.id).contains("meta", match).limit(1);
  const id = (data as { id: string }[] | null)?.[0]?.id;
  return id ? ((await assetViews(p.id)).find((a) => a.id === id) ?? null) : null;
};

/** One moment's sound: a file of the project. Asked for twice, it is the same file. */
export async function makeOneEffect(p: EditorProject, b: Body) {
  stillOpen(p);
  const { key, w } = await mine(p, b);
  const i = Number(b.moment);
  const m = w.moments[i];
  if (!Number.isInteger(i) || !m) throw new UserError(FX_TEXT.gone, 409);
  return once(`${w.run}:${i}`, p.user_id, async () => {
    const had = await madeBefore(p, { run: w.run, moment: i });
    if (had) return { asset: had };
    if (i % FX.parallel === 0) await keep(key, w);
    return { asset: await file(p, clipOf(b), m, w.run, `make-${i}`, { moment: i }) };
  });
}

/** A laid effect made again from its own words (a new take of it). */
export async function redoEffect(p: EditorProject, b: Body) {
  stillOpen(p);
  if (!isUuid(b.assetId)) throw new UserError(FX_TEXT.notOurs, 400);
  const { data } = await db().from("editor_assets").select("meta").eq("project_id", p.id).eq("id", b.assetId).maybeSingle();
  const meta = (data?.meta ?? {}) as { made?: string; fx?: FxMark; sound?: string; seconds?: number; label?: string };
  if (meta.made !== "haidara-effects" || !meta.fx || !meta.sound) throw new UserError(FX_TEXT.notOurs, 400);
  const fx = meta.fx;
  return once(`redo:${String(b.assetId)}`, p.user_id, async () => ({
    asset: await file(p, fx.clip, { kind: fx.kind, sound: meta.sound!, seconds: Number(meta.seconds) || 1.5, name: meta.label ?? "مؤثر" }, `redo-${randomBytes(6).toString("hex")}`, "make"),
  }));
}

/** The work is over: forgotten, or kept for the moments that failed (each can be asked for again). */
export async function endEffects(p: EditorProject, b: Body) {
  const { key, w } = await mine(p, b);
  if (b.failed === true) await keep(key, { ...w, state: "partial" });
  else await db().from("jawad_settings").delete().eq("key", key).eq("value->>run", w.run);
  return { ok: true };
}
