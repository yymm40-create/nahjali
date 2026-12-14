// «🖼️ صور إعلانية» on an ad (config/film-ad.ts AD_IMAGE_TYPES): still ads drawn by GPT Image (the version the person
// picked) with the brand's own pictures as references — up to 3 products, then the logo — each one its own paid picture
// (film_jobs «openai_image», operation «ad_image»), kept with the project as an image asset under ref_key «AD-IMG».
// Server only.

import { after } from "next/server";
import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { maskPlatformFault } from "@/lib/platform-fault";
import { gptImageGenerator, gptImageModel } from "@config/jawad/gpt-image";
import { gptImagePickOf } from "@/lib/jawad/server/gpt-image-pick";
import { AD_IMAGES_AT_ONCE, adImagePrompt, adImageRatio, adImageType } from "@config/film-ad";
import { FILM_IMAGE_MODEL, generateFilmImage } from "./images";
import { failJob, JOB_STALE_MS, startJob, succeedJob } from "./usage";
import { adPlanOf, projectBrand } from "./ad-brand";
import { FILM_BUCKET, projectDir, type FilmAsset, type FilmProject } from "./types";

const db = () => createAdminClient();
export const AD_IMAGE_KEY = "AD-IMG";
/** Reserved per still ad; the real cost from the response replaces it. */
const ESTIMATE_USD = 0.1;

/** The ad's still ads (newest first), with short-lived links to the drawn ones. */
export async function adImages(projectId: string) {
  const { data } = await db().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "image").eq("ref_key", AD_IMAGE_KEY).neq("status", "rejected").order("created_at", { ascending: false }).limit(60);
  const rows = (data ?? []) as FilmAsset[];
  // one left generating past its time is a failed one
  for (const r of rows) {
    if (r.status === "generating" && Date.now() - new Date(r.created_at).getTime() > JOB_STALE_MS) {
      r.status = "failed";
      await db().from("film_assets").update({ status: "failed", error: "انتهى وقت التوليد" }).eq("id", r.id);
    }
  }
  const drawn = rows.filter((r) => r.storage_path);
  const urls = drawn.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(drawn.map((r) => r.storage_path!), 3600)).data ?? []) : [];
  return rows.map((r) => ({
    id: r.id,
    status: r.status,
    type: String(r.meta?.ad_image ?? ""),
    ratio: String(r.meta?.ratio ?? ""),
    url: r.storage_path ? (urls[drawn.indexOf(r)]?.signedUrl ?? "") : "",
    error: r.status === "failed" ? String(r.error ?? "") : "",
  }));
}

/** Starts one still ad per kind picked (each a paid picture), in the size picked; returns how many started. */
export async function startAdImages(project: FilmProject, user: { id: string; email?: string | null }, b: { types?: unknown; ratio?: unknown; text?: unknown }) {
  const plan = adPlanOf(project);
  if (!plan) throw new UserError("الصور الإعلانية للإعلانات بس.", 400);
  const types = [...new Set(Array.isArray(b.types) ? b.types : [])].map(adImageType).filter((t): t is NonNullable<typeof t> => !!t);
  if (!types.length) throw new UserError("اختر نوع صورة واحد على الأقل.", 400);
  const ratio = adImageRatio(b.ratio) ?? adImageRatio("4:5")!;
  const { brand } = await projectBrand(project.id);
  const products = brand.filter((p) => p.role === "product").slice(0, 3);
  if (!products.length) throw new UserError("ارفع صورة المنتج في «صور براندك» أول (تحت «مراجع»)، عشان الصور تطلع بمنتجك نفسه.", 400);
  const logo = brand.find((p) => p.role === "logo") ?? null;
  const { count } = await db().from("film_assets").select("id", { count: "exact", head: true }).eq("project_id", project.id).eq("ref_key", AD_IMAGE_KEY).eq("status", "generating");
  if ((count ?? 0) + types.length > AD_IMAGES_AT_ONCE) throw new UserError(`فيه صور تتولد الحين. بالكثير ${AD_IMAGES_AT_ONCE} مع بعض.`, 409);
  const gpt = await gptImagePickOf(user.id).catch(() => "2" as const);
  const refs = [...products.map((p) => p.assetId), ...(logo ? [logo.assetId] : [])];
  let started = 0;
  for (const type of types) {
    const prompt = adImagePrompt({ type, ratio, plan, products: products.length, logo: !!logo, text: b.text !== false });
    const { data: asset, error } = await db()
      .from("film_assets")
      .insert({ project_id: project.id, kind: "image", ref_key: AD_IMAGE_KEY, status: "generating", meta: { ad_image: type.id, ratio: ratio.id, prompt, refs } })
      .select()
      .single();
    if (error) throw error;
    const { job } = await startJob({
      projectId: project.id,
      user,
      service: "openai_image",
      operation: "ad_image",
      idempotencyKey: `ad-image:${asset.id}`,
      estimateUsd: ESTIMATE_USD,
      units: 1,
      unit: "images",
      assetId: asset.id,
      unlimited: { generatorId: gptImageGenerator(gpt), settings: { quality: "medium", resolution: "std", count: 1 } },
    }).catch(async (e) => {
      await db().from("film_assets").delete().eq("id", asset.id);
      throw e;
    });
    const assetId = asset.id as string;
    after(() => drawAdImage(project, job.id, assetId, prompt, refs, ratio.size, gptImageModel(gpt, FILM_IMAGE_MODEL)));
    started++;
  }
  return { started };
}

async function drawAdImage(project: FilmProject, jobId: string, assetId: string, prompt: string, refIds: string[], size: string, model: string) {
  try {
    const { data } = await db().from("film_assets").select("id,storage_path").in("id", refIds);
    const byId = new Map(((data ?? []) as Pick<FilmAsset, "id" | "storage_path">[]).map((r) => [r.id, r.storage_path]));
    const references: Buffer[] = [];
    for (const id of refIds) {
      const path = byId.get(id);
      if (!path) continue;
      const f = await storage.from(FILM_BUCKET).download(path);
      if (f.error) throw f.error;
      references.push(Buffer.from(await f.data.arrayBuffer()));
    }
    const { png, costUsd, tokens } = await generateFilmImage({ prompt, references, size, quality: "medium", model });
    const path = `${projectDir(project)}/ad-images/${assetId}.png`;
    const up = await storage.from(FILM_BUCKET).upload(path, png, { contentType: "image/png", upsert: true });
    if (up.error) throw up.error;
    await db().from("film_assets").update({ status: "generated", storage_path: path, mime: "image/png", bytes: png.length, error: null }).eq("id", assetId);
    await succeedJob(jobId, { costUsd: costUsd ?? ESTIMATE_USD, units: tokens });
  } catch (err) {
    console.error("ad image failed", err);
    const msg = String(err instanceof Error ? err.message : err).slice(0, 300);
    await db().from("film_assets").update({ status: "failed", error: maskPlatformFault(msg) }).eq("id", assetId);
    await failJob(jobId, err);
  }
}
