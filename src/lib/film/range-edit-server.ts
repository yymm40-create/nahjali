// «✂️ عدّل قطعة» (src/lib/film/range-edit.ts) on the server: the pieces the browser cut out are sent to HappyWan's «تعديل
// فيديو» on fal, followed until each comes back, copied to our storage and paid in ONE film job (the film maker's video
// path: reserved at the start, settled when every piece is back, refunded if any fails). The browser then lays the
// pieces back into the take (mediabunny, the same as «حيدرة كت»'s export: there is no server-side video cutting) and
// uploads the new take, which becomes a new version of the generation, beside the others. Server only.

import { after } from "next/server";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { maskPlatformFault } from "@/lib/platform-fault";
import { falSubmit, falTask, falReady } from "@/lib/jawad/server/providers/fal";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { DEFAULT_VIDEO_RESOLUTION, VIDEO_OPEN_RESOLUTIONS, type VideoResolution } from "@config/film";
import { failJob, startJob, succeedJob } from "./usage";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmJob, type FilmProject } from "./types";
import { pieceSeconds, planRanges, RANGE_EDIT, rangeEditPrompt, rangeEditUsd } from "./range-edit";

type User = { id: string; email?: string | null };
const db = () => createAdminClient();
const VIDEO_OP = "director_video";
/** How long the request that sent the pieces keeps watching them; the page's polling finishes the rest. */
const WATCH_MS = 240_000;
const IMAGE_EXT: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

export interface RangeEditPiece {
  from: number;
  to: number;
  note: string;
  padded: boolean;
  /** the cut piece of the original (uploaded by the browser) */
  piece: string;
  /** its pictures */
  refs: string[];
  /** fal's request id */
  task?: string;
  /** the edited piece, copied to our storage */
  out?: string;
}
export interface RangeEditMeta {
  sourceId: string;
  videoSec: number;
  keepSound: boolean;
  edits: RangeEditPiece[];
  /** the generation's own approved references (its sheets), sent after the person's pictures so faces and places stay */
  sheets?: string[];
  /** every piece is back: the browser lays them into the take */
  splice?: boolean;
  /** when the browser's own put-together failed (shown with «ركّب من جديد») */
  spliceError?: string;
}

export const rangeEditOf = (a: Pick<FilmAsset, "meta"> | null | undefined) => (a?.meta?.rangeEdit as RangeEditMeta | undefined) ?? null;

const dirOf = (project: FilmProject) => `${projectDir(project)}/director`;

/** Signed upload links for the cut pieces and their pictures (paths fixed here, checked again at «range_edit»). */
export async function rangeEditUploads(project: FilmProject, sourceId: string, pieces: number, pictures: string[]) {
  if (!/^[0-9a-f-]{36}$/i.test(sourceId)) throw new UserError("ما لقينا الفيديو.", 404);
  if (!(pieces >= 1 && pieces <= RANGE_EDIT.maxEdits)) throw new UserError(`من ١ إلى ${RANGE_EDIT.maxEdits} قطع.`, 400);
  if (pictures.length > RANGE_EDIT.maxEdits * RANGE_EDIT.maxRefs) throw new UserError("صور واجد.", 400);
  const stamp = Date.now();
  const base = `${dirOf(project)}/range-${sourceId}-${stamp}`;
  const paths = [
    ...Array.from({ length: pieces }, (_, i) => `${base}-p${i}.mp4`),
    ...pictures.map((mime, i) => {
      const ext = IMAGE_EXT[mime];
      if (!ext) throw new UserError("الصور JPG أو PNG أو WEBP بس.", 400);
      return `${base}-r${i}.${ext}`;
    }),
  ];
  const out: { path: string; token: string }[] = [];
  for (const p of paths) {
    const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(p);
    if (error || !data) throw error ?? new Error("upload link");
    out.push({ path: data.path, token: data.token });
  }
  return { pieces: out.slice(0, pieces), pictures: out.slice(pieces) };
}

/** «أرسل التعديلات»: one new take (generating) + one paid job; the pieces go to HappyWan in the background. */
export async function startRangeEdit(
  project: FilmProject,
  user: User,
  source: FilmAsset,
  input: { videoSec: number; keepSound?: boolean; edits: { from: number; to: number; note: string; piece: string; refs?: string[] }[] },
  sheets: string[] = [],
) {
  if (!falReady()) throw new UserError("تعديل القطع مو متاح الحين.", 409);
  if (source.kind !== "video" || !source.storage_path || !["generated", "approved"].includes(source.status)) throw new UserError("هذا الفيديو ما يتعدّل.", 409);
  if (!Array.isArray(input.edits)) throw new UserError("حدّد قطعة وحدة على الأقل.", 400);
  const videoSec = Number(input.videoSec);
  const plan = planRanges(input.edits.map((e) => ({ from: Number(e.from), to: Number(e.to), note: String(e.note ?? "") })), videoSec);
  if (!plan.ok) throw new UserError(plan.error, 400);
  // each planned range keeps its own uploads (the plan is sorted by time)
  const prefix = `${dirOf(project)}/range-${source.id}-`;
  const okPath = (p: unknown) => typeof p === "string" && p.startsWith(prefix) && !p.includes("..");
  const byFrom = [...input.edits].sort((a, b) => Number(a.from) - Number(b.from));
  const edits: RangeEditPiece[] = plan.ranges.map((r, i) => {
    const e = byFrom[i];
    const refs = (Array.isArray(e.refs) ? e.refs : []).slice(0, RANGE_EDIT.maxRefs);
    if (!okPath(e.piece) || !String(e.piece).endsWith(".mp4") || !refs.every(okPath)) throw new UserError("ملف غير صحيح.", 400);
    return { from: r.from, to: r.to, note: r.note, padded: r.padded, piece: String(e.piece), refs: refs.map(String) };
  });
  const resolution: VideoResolution = VIDEO_OPEN_RESOLUTIONS.includes(source.meta?.resolution as VideoResolution) ? (source.meta.resolution as VideoResolution) : DEFAULT_VIDEO_RESOLUTION;
  const usd = rangeEditUsd(edits, resolution);
  const seconds = edits.reduce((s, e) => s + pieceSeconds(e), 0);
  const rangeEdit: RangeEditMeta = { sourceId: source.id, videoSec, keepSound: input.keepSound !== false, edits, sheets: sheets.slice(0, 40) };
  const meta = { model: "happy-wan", resolution, ratio: source.meta?.ratio ?? "16:9", durationSec: Math.round(videoSec), rangeEdit };
  const { data: asset, error } = await db()
    .from("film_assets")
    .insert({ project_id: project.id, kind: "video", ref_key: source.ref_key, version_id: source.version_id, status: "generating", meta })
    .select()
    .single();
  if (error) throw error;
  const { job } = await startJob({
    projectId: project.id,
    user,
    service: "seedance",
    operation: VIDEO_OP,
    idempotencyKey: `rangeedit:${asset.id}`,
    estimateUsd: usd,
    units: seconds,
    unit: "seconds",
    assetId: asset.id,
  }).catch(async (e) => {
    await db().from("film_assets").delete().eq("id", asset.id);
    throw e;
  });
  after(() => submitRangeEdit(project, job.id, asset as FilmAsset, resolution));
  return { assetId: asset.id as string };
}

async function failRangeEdit(jobId: string, assetId: string, err: unknown) {
  const why = err instanceof ProviderError ? `${err.userMessage} (${err.detail.replace(/https?:\/\/\S+/g, "…")})` : String(err instanceof Error ? err.message : err);
  await db().from("film_assets").update({ status: "failed", error: maskPlatformFault(why.slice(0, 300)) }).eq("id", assetId);
  await failJob(jobId, err);
}

async function saveMeta(assetId: string, rangeEdit: RangeEditMeta) {
  const { data } = await db().from("film_assets").select("meta").eq("id", assetId).single();
  await db().from("film_assets").update({ meta: { ...((data?.meta as Record<string, unknown>) ?? {}), rangeEdit } }).eq("id", assetId);
}

async function submitRangeEdit(project: FilmProject, jobId: string, asset: FilmAsset, resolution: VideoResolution) {
  const re = rangeEditOf(asset)!;
  try {
    for (const e of re.edits) {
      const paths = [e.piece, ...e.refs, ...(re.sheets ?? [])];
      const signed = (await storage.from(FILM_BUCKET).createSignedUrls(paths, 7200)).data ?? [];
      const urls = signed.map((s) => s.signedUrl);
      if (urls.length !== paths.length || urls.some((u) => !u)) throw new Error("قطعة الفيديو ما انقرت؛ ما انرسل التعديل.");
      const [video, ...images] = urls as string[];
      e.task = await falSubmit(RANGE_EDIT.model, {
        prompt: rangeEditPrompt(e.note, e.refs.length, re.sheets?.length ?? 0),
        video_url: video,
        resolution,
        // the take's own sound stays (laid back in the browser) unless the person asked for the new one
        audio: !re.keepSound,
        ...(images.length ? { reference_image_urls: images } : {}),
      });
      await saveMeta(asset.id, re);
    }
    const until = Date.now() + WATCH_MS;
    while (Date.now() < until) {
      await new Promise((r) => setTimeout(r, 10_000));
      const { data: j } = await db().from("film_jobs").select("*").eq("id", jobId).single();
      const { data: a } = await db().from("film_assets").select("*").eq("id", asset.id).single();
      if (!j || !a || (await stepRangeEdit(project, j as FilmJob, a as FilmAsset)) !== "running") return;
    }
  } catch (err) {
    console.error("film range edit failed", err);
    await failRangeEdit(jobId, asset.id, err);
  }
}

/**
 * One look at a range edit's job (from the page's polling or the request that sent it): pieces back are copied to our
 * storage; one failed fails the whole edit (nothing charged); all back settles the job and hands the take to the browser.
 */
export async function stepRangeEdit(project: FilmProject, job: FilmJob, asset: FilmAsset): Promise<"running" | "done" | "failed"> {
  const re = rangeEditOf(asset);
  if (!re || job.status !== "running" || job.error) return job.status === "failed" ? "failed" : "done";
  // still being sent (after())
  if (re.edits.some((e) => !e.task)) return "running";
  let changed = false;
  for (const [i, e] of re.edits.entries()) {
    if (e.out) continue;
    const t = await falTask(RANGE_EDIT.model, e.task!).catch(() => null);
    if (!t || t.status === "queued" || t.status === "running") continue;
    if (t.status === "failed" || !t.videoUrl) {
      await failRangeEdit(job.id, asset.id, new Error(t.error ?? "HappyWan: failed"));
      return "failed";
    }
    try {
      const res = await fetch(t.videoUrl);
      if (!res.ok) throw new Error(`video download ${res.status}`);
      const file = Buffer.from(await res.arrayBuffer());
      const path = `${dirOf(project)}/${asset.id}-e${i}.mp4`;
      const up = await storage.from(FILM_BUCKET).upload(path, file, { contentType: "video/mp4", upsert: true });
      if (up.error) throw up.error;
      e.out = path;
      changed = true;
    } catch (err) {
      console.error("film range edit copy", err);
    }
  }
  if (changed) await saveMeta(asset.id, re);
  if (!re.edits.every((e) => e.out)) return "running";
  // only one request settles the job: the first one to mark it
  const { data: claimed } = await db().from("film_jobs").update({ error: "saving" }).eq("id", job.id).eq("status", "running").is("error", null).select("id");
  if (!claimed?.length) return "done";
  await saveMeta(asset.id, { ...re, splice: true });
  const resolution = (asset.meta?.resolution as VideoResolution) ?? DEFAULT_VIDEO_RESOLUTION;
  await succeedJob(job.id, { costUsd: rangeEditUsd(re.edits, resolution), units: re.edits.reduce((s, e) => s + pieceSeconds(e), 0) });
  return "done";
}

/** The page's polling: the range edits among the running video jobs (the rest are followed by checkVideos as before). */
export async function checkRangeEdits(project: FilmProject, jobs: FilmJob[]): Promise<Set<string>> {
  const ids = jobs.map((j) => j.asset_id).filter(Boolean) as string[];
  const handled = new Set<string>();
  if (!ids.length) return handled;
  const { data } = await db().from("film_assets").select("*").in("id", ids);
  for (const a of (data ?? []) as FilmAsset[]) {
    if (!rangeEditOf(a)) continue;
    const j = jobs.find((x) => x.asset_id === a.id)!;
    handled.add(j.id);
    await stepRangeEdit(project, j, a).catch((e) => console.error("film range edit step", a.id, e));
  }
  return handled;
}

/** The browser's put-together of the take: a link to upload it to, then «done» makes it the new take. */
export async function rangeEditSpliceUrl(project: FilmProject, asset: FilmAsset) {
  const re = rangeEditOf(asset);
  if (!re?.splice || asset.status !== "generating") throw new UserError("التعديل ما جهز للتركيب.", 409);
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(`${dirOf(project)}/${asset.id}-take-${Date.now()}.mp4`);
  if (error || !data) throw error ?? new Error("upload link");
  return { path: data.path, token: data.token };
}

export async function rangeEditSpliceDone(project: FilmProject, asset: FilmAsset, path: string, failed?: string) {
  const re = rangeEditOf(asset);
  if (!re?.splice || asset.status !== "generating") throw new UserError("التعديل ما جهز للتركيب.", 409);
  if (failed) {
    await saveMeta(asset.id, { ...re, spliceError: failed.slice(0, 300) });
    return;
  }
  const dir = dirOf(project);
  if (!path.startsWith(`${dir}/${asset.id}-take-`) || !path.endsWith(".mp4") || path.includes("..")) throw new UserError("ملف غير صحيح.", 400);
  const name = path.slice(dir.length + 1);
  const { data: list } = await storage.from(FILM_BUCKET).list(dir, { search: name });
  const file = list?.find((f) => f.name === name);
  const size = Number(file?.metadata?.size ?? 0);
  if (!file || size <= 0) throw new UserError("ما وصل الفيديو المركّب.", 400);
  const { spliceError: _e, ...rest } = re;
  void _e;
  await db()
    .from("film_assets")
    .update({ status: "generated", storage_path: `${dir}/${name}`, mime: "video/mp4", bytes: size, error: null, meta: { ...asset.meta, rangeEdit: { ...rest, splice: false, done: true } } })
    .eq("id", asset.id);
}
