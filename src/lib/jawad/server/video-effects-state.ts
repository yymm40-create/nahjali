// «مؤثرات حيدرة» on a whole video: how each piece of work stands, one row for a person's video. Kept apart from the work
// itself (video-effects.ts) so the connector's route doesn't carry the video tool. Server only.

import { createHash, randomBytes } from "node:crypto";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { FX, FX_TEXT } from "@config/jawad/haidara-effects";

const db = () => createAdminClient();
const LOST_MS = 14 * 60_000;

export interface VideoFx {
  run: string;
  user: string;
  upload: string;
  note: string;
  state: "working" | "done" | "failed";
  step: string;
  /** taken by the route that does the work */
  begun?: boolean;
  at: string;
  effects?: { at: number; name: string }[];
  failed?: number;
  result?: string;
  error?: string;
}
const keyOf = (user: string, upload: string) => `haidara-vfx:${createHash("sha256").update(`${user}:${upload}`).digest("hex").slice(0, 40)}`;
const lost = (w: VideoFx) => w.state === "working" && Date.now() - new Date(w.at).getTime() > LOST_MS;

/** This video's work as it stands (one left behind by a stopped server is said to have failed). */
export async function videoFx(user: string, upload: string): Promise<VideoFx | null> {
  const { data } = await db().from("jawad_settings").select("value").eq("key", keyOf(user, upload)).maybeSingle();
  const w = (data?.value as VideoFx | undefined) ?? null;
  return w && lost(w) ? { ...w, state: "failed", error: FX_TEXT.cantMix } : w;
}

/**
 * The video taken for its effects: `start` is true for the one request that is to begin the work. The same video asked
 * for again is the same work, and answers how it stands — unless `again`, or another wish once it is over.
 */
export async function takeVideoFx(user: string, upload: string, wish: string, again: boolean): Promise<{ work: VideoFx; start: boolean }> {
  const { data: row } = await db().from("jawad_uploads").select("id,kind,duration_ms").eq("id", upload).eq("user_id", user).eq("status", "ready").maybeSingle();
  if (!row || row.kind !== "video") throw new UserError(FX_TEXT.gone, 404);
  if (row.duration_ms && row.duration_ms > FX.maxMs + 500) throw new UserError(FX_TEXT.long, 400);
  const key = keyOf(user, upload);
  const work: VideoFx = { run: randomBytes(9).toString("hex"), user, upload, note: wish.trim().slice(0, 600), state: "working", step: FX_TEXT.looking, at: new Date().toISOString() };
  const { error } = await db().from("jawad_settings").insert({ key, value: work, updated_by: user });
  if (!error) return { work, start: true };
  const { data: kept } = await db().from("jawad_settings").select("value").eq("key", key).maybeSingle();
  const old = kept?.value as VideoFx | undefined;
  if (!old) throw new UserError(FX_TEXT.cantMix, 500);
  if (old.state === "working" && !lost(old)) return { work: old, start: false };
  if (!again && (!work.note || old.note === work.note)) return { work: (await videoFx(user, upload)) ?? old, start: false };
  const { data: taken } = await db().from("jawad_settings").update({ value: work }).eq("key", key).eq("value->>run", old.run).select("key");
  return taken?.length ? { work, start: true } : { work: (await videoFx(user, upload)) ?? old, start: false };
}
/** What it is doing now, kept only while the row is still this run's. */
export const note = (w: VideoFx, patch: Partial<VideoFx>) =>
  db().from("jawad_settings").update({ value: { ...Object.assign(w, patch), at: new Date().toISOString() } }).eq("key", keyOf(w.user, w.upload)).eq("value->>run", w.run).then(() => {}, () => {});

/** The work handed to the one route that does it: the same note sent twice starts nothing. */
export async function claimVideoFx(user: string, upload: string, run: string): Promise<VideoFx | null> {
  const w = await videoFx(user, upload);
  if (!w || w.run !== run || w.state !== "working" || w.begun) return null;
  const mine = { ...w, begun: true };
  const { data } = await db().from("jawad_settings").update({ value: mine }).eq("key", keyOf(user, upload)).eq("value->>run", run).is("value->begun", null).select("key");
  return data?.length ? mine : null;
}
