// «✨ لمسات الإعلان» on the server (the pure part and the rules: src/lib/film/ad-finish.ts). Everything paid goes
// through the film maker's own jobs: the voice-over through «voice_line» (src/lib/film/voices.ts speakAdLine), music
// through ElevenLabs Music like «حيدرة كت», a picture for a layer through GPT Image like «🖼️ صور إعلانية»; the layers
// and the render are free (made in the person's browser). Server only.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { FAULT_787, isPlatformFault, maskPlatformFault } from "@/lib/platform-fault";
import { elevenMusic } from "@/lib/jawad/server/providers/elevenlabs";
import { ProviderError } from "@/lib/jawad/server/providers/common";
import { ensureTransparent } from "@/lib/openai";
import { gptImageGenerator, gptImageModel } from "@config/jawad/gpt-image";
import { gptImagePickOf } from "@/lib/jawad/server/gpt-image-pick";
import { ELEVEN_PRICE } from "@config/jawad/generators";
import { sfxPath } from "@config/jawad/sfx-library";
import { JAWAD_BUCKET } from "@/lib/jawad/server/runtime";
import { FILM_IMAGE_MODEL, generateFilmImage } from "./images";
import { failJob, startJob, succeedJob } from "./usage";
import { adPlanOf, projectBrand } from "./ad-brand";
import { directorVideos } from "./director";
import { filmCut, SCENE_KEY } from "@/lib/editor/film";
import { castChoices, speakAdLine, voicesReady } from "./voices";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";
import { AD_FINISH, readFinish, type AdFinish, type MediaRef } from "./ad-finish";

type User = { id: string; email?: string | null };
const db = () => createAdminClient();
const STAGE = "ad_finish";
/** The ad's final video (with its touches): kept like «المشهد الناجح», never removed after 7 days. */
export const AD_FINAL_KEY = "AD-FINAL";
/** The sound touches, from «مكتبة المؤثرات» (already made, shared, free). */
export const FINISH_SFX = { whoosh: "whoosh-fast", pop: "pop", glint: "sparkle" } as const;
const IMAGE_USD = 0.07;

function requireAd(project: FilmProject) {
  if (!adPlanOf(project)) throw new UserError("لمسات الإعلان للإعلانات بس.", 400);
}

async function savedFinish(projectId: string): Promise<{ data: unknown; version: number } | null> {
  const { data } = await db().from("film_versions").select("data,version").eq("project_id", projectId).eq("stage", STAGE).eq("kind", STAGE).order("version", { ascending: false }).limit(1).maybeSingle();
  return data ? { data: (data.data as { finish?: unknown }).finish, version: Number(data.version) } : null;
}

/** Signed links for every file the state points at (film files and the person's uploads; the repo's own as they are). */
async function mediaLinks(userId: string, refs: MediaRef[]): Promise<Record<string, string>> {
  const out: Record<string, string> = {};
  const film = [...new Set(refs.flatMap((r) => (r.src === "film" ? [r.path] : [])))];
  if (film.length) ((await storage.from(FILM_BUCKET).createSignedUrls(film, 6 * 3600)).data ?? []).forEach((s, i) => s.signedUrl && (out[`film:${film[i]}`] = s.signedUrl));
  const ups = [...new Set(refs.flatMap((r) => (r.src === "upload" ? [r.id] : [])))];
  if (ups.length) {
    const { data } = await db().from("jawad_uploads").select("id,storage_path").eq("user_id", userId).in("id", ups).eq("status", "ready");
    const rows = (data ?? []) as { id: string; storage_path: string }[];
    if (rows.length) ((await storage.from(JAWAD_BUCKET).createSignedUrls(rows.map((r) => r.storage_path), 6 * 3600)).data ?? []).forEach((s, i) => s.signedUrl && (out[`upload:${rows[i].id}`] = s.signedUrl));
  }
  for (const r of refs) if (r.src === "static") out[`static:${r.url}`] = r.url;
  return out;
}

const refsOf = (f: AdFinish): MediaRef[] => [
  ...f.layers.flatMap((l) => (l.media ? [l.media] : [])),
  ...f.vo.lines.flatMap((l) => (l.audio ? [l.audio] : [])),
  ...(f.vo.own ? [f.vo.own as MediaRef] : []),
  ...(f.music.audio ? [f.music.audio] : []),
];

/** Everything the step's page needs: the ad's video (its saved scene, else its takes in order), the brand, the state. */
export async function finishState(project: FilmProject, user: User) {
  requireAd(project);
  const plan = adPlanOf(project)!;
  const videos = await directorVideos(project.id);
  const scene = videos.filter((v) => v.ref_key === SCENE_KEY && v.status === "approved" && v.storage_path).at(-1);
  const final = videos.filter((v) => v.ref_key === AD_FINAL_KEY && v.status === "approved" && v.storage_path).at(-1);
  let paths: { path: string; label: string }[] = [];
  if (scene) paths = [{ path: scene.storage_path!, label: "المشهد الناجح" }];
  else {
    const cut = await filmCut(project.id);
    paths = cut.flatMap((c) => {
      const v = c.video ? videos.find((x) => x.id === c.video!.id) : null;
      return v?.storage_path ? [{ path: v.storage_path, label: c.genId }] : [];
    });
  }
  const { brand } = await projectBrand(project.id);
  const { data: brandRows } = brand.length ? await db().from("film_assets").select("id,storage_path").in("id", brand.map((b) => b.assetId)) : { data: [] };
  const pathOf = new Map(((brandRows ?? []) as Pick<FilmAsset, "id" | "storage_path">[]).map((r) => [r.id, r.storage_path]));
  const brandPics = brand.flatMap((b) => (pathOf.get(b.assetId) ? [{ role: b.role, name: b.name, media: { src: "film" as const, path: pathOf.get(b.assetId)! } }] : []));
  const saved = await savedFinish(project.id);
  const finish = readFinish(saved?.data ?? {}, 600);
  const links = await mediaLinks(user.id, [...refsOf(finish), ...brandPics.map((b) => b.media)]);
  const signedVideos = paths.length ? ((await storage.from(FILM_BUCKET).createSignedUrls([...paths.map((p) => p.path), ...(final ? [final.storage_path!] : [])], 6 * 3600)).data ?? []) : [];
  const sfx = await storage.from(JAWAD_BUCKET).createSignedUrls(Object.values(FINISH_SFX).map(sfxPath), 6 * 3600).then((r) => r.data ?? []).catch(() => []);
  return {
    finish,
    sources: paths.map((p, i) => ({ url: signedVideos[i]?.signedUrl ?? "", label: p.label })).filter((s) => s.url),
    final: final ? { url: signedVideos[paths.length]?.signedUrl ?? "", createdAt: final.created_at } : null,
    brand: brandPics,
    links,
    sfx: Object.fromEntries(Object.keys(FINISH_SFX).map((k, i) => [k, sfx[i]?.signedUrl ?? ""])) as Record<keyof typeof FINISH_SFX, string>,
    voicesOn: voicesReady(),
    voices: voicesReady() ? await castChoices(user.id).catch(() => []) : [],
    // the voice-over's first draft: what the plan says (the person edits it; nothing is spoken until they press)
    draft: [plan.hook, plan.message, plan.offer, plan.cta].map((s) => String(s ?? "").trim()).filter(Boolean).slice(0, 4),
    language: plan.language,
  };
}

/** «احفظ»: the state, checked, as a new version (the last one is what the page opens with). */
export async function saveFinish(project: FilmProject, raw: unknown) {
  requireAd(project);
  const finish = readFinish(raw, 600);
  const last = await savedFinish(project.id);
  const { error } = await db().from("film_versions").insert({
    project_id: project.id, stage: STAGE, kind: STAGE, ref_key: "", version: (last?.version ?? 0) + 1, body: "",
    data: { finish }, status: "approved", approved_at: new Date().toISOString(), created_by: "user",
  });
  if (error) throw error;
  return { finish };
}

/** One voice-over line (ElevenLabs, the film's «voice_line» job). */
export async function finishVoiceLine(project: FilmProject, user: User, b: { say?: unknown; voice?: unknown; key?: unknown }) {
  requireAd(project);
  const r = await speakAdLine(project, user, { say: b.say, voice: b.voice, idempotencyKey: b.key });
  const media: MediaRef = { src: "film", path: r.path };
  return { audio: media, durationSec: r.durationSec, url: (await mediaLinks(user.id, [media]))[`film:${r.path}`] ?? "" };
}

/** A music bed for the ad (Eleven Music, instrumental), as long as the ad. */
export async function finishMusic(project: FilmProject, user: User, b: { prompt?: unknown; seconds?: unknown; key?: unknown }) {
  requireAd(project);
  if (!voicesReady()) throw new UserError("موسيقى ElevenLabs غير متاحة حاليًا.", 503);
  const prompt = String(b.prompt ?? "").trim().slice(0, 400);
  if (!prompt) throw new UserError("اكتب وصف الموسيقى.", 400);
  const k = String(b.key ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw new UserError("طلب غير صحيح.", 400);
  const seconds = Math.round(Math.min(AD_FINISH.musicSec.max, Math.max(AD_FINISH.musicSec.min, Number(b.seconds) || 30)));
  const usd = (seconds / 60) * ELEVEN_PRICE.musicPerMin;
  const { job } = await startJob({ projectId: project.id, user, service: "elevenlabs", operation: "ad_music", idempotencyKey: `admusic:${project.id}:${k}`, estimateUsd: usd, units: seconds, unit: "seconds" });
  try {
    const { audio } = await elevenMusic({ prompt: `${prompt}. Instrumental background bed for a short ad, steady, no vocals.`, lengthMs: seconds * 1000, instrumental: true, model: "music_v2_5" });
    const path = `${projectDir(project)}/ad-finish/music-${Date.now()}.mp3`;
    const up = await storage.from(FILM_BUCKET).upload(path, audio, { contentType: "audio/mpeg", upsert: true });
    if (up.error) throw up.error;
    await succeedJob(job.id, { costUsd: usd, units: seconds });
    const media: MediaRef = { src: "film", path };
    return { audio: media, url: (await mediaLinks(user.id, [media]))[`film:${path}`] ?? "" };
  } catch (e) {
    console.error("ad music failed", e);
    await failJob(job.id, e instanceof ProviderError ? e.detail : e);
    throw new UserError(maskPlatformFault(e instanceof ProviderError ? e.userMessage : "تعذّر صنع الموسيقى؛ ما انخصم منك شي."), 502);
  }
}

/**
 * «🎨 اصنع صورة للعنصر»: a picture for a layer through GPT Image (the person's pick of version), optionally with the
 * brand's product and logo as references, and cut out (a flat background keyed away) so it sits on the video.
 */
export async function finishImage(project: FilmProject, user: User, b: { prompt?: unknown; cutout?: unknown; withBrand?: unknown; key?: unknown }) {
  requireAd(project);
  const prompt = String(b.prompt ?? "").trim().slice(0, 1500);
  if (!prompt) throw new UserError("اكتب وصف الصورة.", 400);
  const k = String(b.key ?? "");
  if (!/^[A-Za-z0-9_-]{8,80}$/.test(k)) throw new UserError("طلب غير صحيح.", 400);
  const cutout = b.cutout !== false;
  const gpt = await gptImagePickOf(user.id).catch(() => "2" as const);
  const { job } = await startJob({
    projectId: project.id, user, service: "openai_image", operation: "ad_layer_image", idempotencyKey: `adlayer:${project.id}:${k}`, estimateUsd: IMAGE_USD, units: 1, unit: "images",
    unlimited: { generatorId: gptImageGenerator(gpt), settings: { quality: "medium", resolution: "std", count: 1 } },
  });
  try {
    const references: Buffer[] = [];
    if (b.withBrand === true) {
      const { brand } = await projectBrand(project.id);
      const ids = [...brand.filter((p) => p.role === "product").slice(0, 2), ...brand.filter((p) => p.role === "logo").slice(0, 1)].map((p) => p.assetId);
      const { data } = ids.length ? await db().from("film_assets").select("storage_path").in("id", ids) : { data: [] };
      for (const r of (data ?? []) as { storage_path: string | null }[]) {
        if (!r.storage_path) continue;
        const f = await storage.from(FILM_BUCKET).download(r.storage_path);
        if (!f.error) references.push(Buffer.from(await f.data.arrayBuffer()));
      }
    }
    const full = cutout
      ? `${prompt}\n\nOne single element, centred, whole and uncropped, on a perfectly flat plain pure green (#00FF00) background with nothing else, no shadow on the background. It will be cut out and laid over a video.${references.length ? " Keep the product and logo from the reference images exactly as they are." : ""}`
      : `${prompt}${references.length ? "\n\nKeep the product and logo from the reference images exactly as they are." : ""}`;
    const { png, costUsd, tokens } = await generateFilmImage({ prompt: full, references, size: "1024x1024", quality: "medium", model: gptImageModel(gpt, FILM_IMAGE_MODEL) });
    const out = cutout ? await ensureTransparent(png) : png;
    const path = `${projectDir(project)}/ad-finish/layer-${Date.now()}.png`;
    const up = await storage.from(FILM_BUCKET).upload(path, out, { contentType: "image/png", upsert: true });
    if (up.error) throw up.error;
    await succeedJob(job.id, { costUsd: costUsd ?? IMAGE_USD, units: tokens });
    const media: MediaRef = { src: "film", path };
    return { media, url: (await mediaLinks(user.id, [media]))[`film:${path}`] ?? "" };
  } catch (e) {
    console.error("ad layer image failed", e);
    await failJob(job.id, e);
    throw new UserError(isPlatformFault(String(e instanceof Error ? e.message : e)) ? FAULT_787 : "تعذّر صنع الصورة؛ ما انخصم منك شي.", 502);
  }
}

/** The person's own file (picture or sound) for the step: a signed link to upload it to the film's files. */
export async function finishUploadUrl(project: FilmProject, mime: unknown) {
  requireAd(project);
  const EXT: Record<string, string> = { "image/png": "png", "image/jpeg": "jpg", "image/webp": "webp", "audio/mpeg": "mp3", "audio/wav": "wav", "audio/x-wav": "wav", "audio/mp4": "m4a", "audio/aac": "aac" };
  const ext = EXT[String(mime)];
  if (!ext) throw new UserError("صور PNG/JPG/WEBP أو صوت MP3/WAV/M4A بس.", 400);
  const path = `${projectDir(project)}/ad-finish/own-${Date.now()}.${ext}`;
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("upload link");
  return { path: data.path, token: data.token };
}

/** Links for files the page just added (an upload of the person's, a work picked from «أعمالي»). */
export async function finishLinks(project: FilmProject, user: User, refs: unknown) {
  requireAd(project);
  const f = readFinish({ layers: (Array.isArray(refs) ? refs : []).slice(0, 20).map((media) => ({ kind: "image", media })) }, 10);
  return { links: await mediaLinks(user.id, f.layers.flatMap((l) => (l.media ? [l.media] : []))) };
}

/** The rendered ad: a link to upload it, then «done» keeps it as the ad's final video (the earlier one set aside). */
export async function finalUploadUrl(project: FilmProject) {
  requireAd(project);
  const path = `${projectDir(project)}/ad-finish/final-${Date.now()}.mp4`;
  const { data, error } = await storage.from(FILM_BUCKET).createSignedUploadUrl(path);
  if (error || !data) throw error ?? new Error("upload link");
  return { path: data.path, token: data.token };
}

export async function finalDone(project: FilmProject, path: unknown, durationSec: unknown) {
  requireAd(project);
  const dir = `${projectDir(project)}/ad-finish/`;
  const p = String(path ?? "");
  if (!p.startsWith(`${dir}final-`) || !p.endsWith(".mp4") || p.includes("..")) throw new UserError("ملف غير صحيح.", 400);
  const info = (await storage.from(FILM_BUCKET).info(p).catch(() => null)) as { size?: number } | null;
  if (!info?.size) throw new UserError("ما وصل الفيديو.", 400);
  await db().from("film_assets").update({ status: "rejected" }).eq("project_id", project.id).eq("kind", "video").eq("ref_key", AD_FINAL_KEY).eq("status", "approved");
  const { error } = await db().from("film_assets").insert({
    project_id: project.id, kind: "video", ref_key: AD_FINAL_KEY, storage_path: p, file_name: `${project.title}.mp4`, mime: "video/mp4",
    bytes: info.size, status: "approved", meta: { ad_final: true, durationSec: Math.round(Number(durationSec) * 10) / 10 || null },
  });
  if (error) throw error;
}
