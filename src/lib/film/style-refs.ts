// «🎨 مراجع الستايل» on the server (config/film-style-refs.ts): the project's own uploads marked as style pictures. They
// are the project's references like «مراجع» on its page (film assets with no key), so nothing else of the film moves.

import { UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { VIDEO_MODELS, type VideoModel } from "@config/film";
import { orderStyleRefs, pickStyleRefs, styleRefRole, styleRefsWarning, withStyleRefs, type StyleRefRole } from "@config/film-style-refs";
import { FILM_BUCKET, type FilmAsset } from "./types";

/** One more of this kind would never go (each kind has its number): said before the file is uploaded. */
export async function roomForStyle(projectId: string, role: unknown) {
  const r = styleRefRole(role);
  if (!r) throw new UserError("وش هالصورة؟ فريم أو ماستر الستايل أو ماستر المشاعر.", 400);
  if ((await styleRefsOf(projectId)).filter((x) => x.role === r.id).length >= r.max) throw new UserError(`${r.ar}: لين ${r.max === 1 ? "صورة وحدة" : `${r.max} صور`}؛ شيل وحدة أول.`, 409);
}

/** What an upload's record says when it is a style picture (nothing for any other upload). */
export const styleMeta = (role: unknown): Record<string, unknown> => (styleRefRole(role) ? { style_role: styleRefRole(role)!.id } : {});

export async function styleRefsOf(projectId: string): Promise<{ role: StyleRefRole; asset: FilmAsset }[]> {
  const { data } = await createAdminClient().from("film_assets").select("*").eq("project_id", projectId).eq("kind", "upload").eq("status", "uploaded").order("created_at", { ascending: true });
  return orderStyleRefs(((data ?? []) as FilmAsset[]).flatMap((asset) => {
    const role = styleRefRole(asset.meta?.style_role);
    return role && asset.storage_path ? [{ role: role.id, asset }] : [];
  }));
}

/** The style pictures with short-lived links, for the pages. */
export async function styleRefsView(projectId: string) {
  const refs = await styleRefsOf(projectId).catch(() => []);
  const signed = refs.length ? (await storage.from(FILM_BUCKET).createSignedUrls(refs.map((r) => r.asset.storage_path!), 3600)).data ?? [] : [];
  return refs.map((r, i) => ({ id: r.asset.id, role: r.role, name: r.asset.file_name ?? "", url: signed[i]?.signedUrl ?? "" }));
}

/**
 * A generation's prompt and pictures with the project's style pictures in front, as many as the generator still has room
 * for. A project with none is untouched.
 */
export async function addStyleRefs(projectId: string, o: { prompt: string; refs: FilmAsset[]; model: VideoModel; max: number; room: number; size: (t: string) => number; drawn?: boolean }): Promise<{ prompt: string; refs: FilmAsset[]; sent: number; warning?: string }> {
  const all = await styleRefsOf(projectId);
  if (!all.length) return { prompt: o.prompt, refs: o.refs, sent: 0 };
  const picked = pickStyleRefs(all, o.max - o.refs.length, o.model);
  const r = withStyleRefs(o.prompt, picked.map((x) => x.role), o);
  const sent = r.used ? picked : [];
  return { prompt: r.prompt, refs: [...sent.map((x) => x.asset), ...o.refs], sent: sent.length, warning: styleRefsWarning(all.length, sent.length, VIDEO_MODELS[o.model].label) };
}
