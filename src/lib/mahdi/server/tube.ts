// SERVER ONLY. «المهدي تيوب»: the list every member reads, the members' and the owner's writes, the uploaded files, the
// views and the reports. Since 11 December 2026 every member of the community may add clips (SQL 0140 adds the views and
// the reports). Writes go through the service role AFTER the route has checked the account (requireTubeMember) and,
// for a change, that the project is the person's own or the person is the owner: the tables have no write policy.
import { randomUUID } from "node:crypto";
import type { SupabaseClient, User } from "@supabase/supabase-js";
import { isAdmin } from "@config/site";
import { createAdminClient } from "@/lib/supabase/admin";
import { storage } from "@/lib/storage";
import { t } from "../i18n";
import { cleanPoints, type TubeInput, type TubePatch } from "../tube/clean";
import { canAddMore, canManage, hiddenByReports, maxBytesFor, maxBytesLabel, TUBE_OPEN } from "../tube/open";
import { TUBE_COVER_RE, TUBE_FILE_RE, tubeFileType, type TubeData, type TubeKind, type TubePart, type TubePoint, type TubeProgress, type TubeProject, type TubeSource } from "../tube/types";
import { check, requireProfile, UserError } from "./api";
import { missingTable, notify, ownerIds } from "./inbox";
import { usersById } from "./social";
import { MEDIA_BUCKET, removeMedia, signMedia } from "./media";

const NOT_READY = "«المهدي تيوب» مو جاهز للحين (ملف SQL رقم 0138 ما اشتغل).";
/** Links to a file or its picture work this long (a long lecture is watched in one sitting). */
const LINK_SECONDS = 6 * 3600;
/** Above this a file goes up in parts (they go on after a cut connection); below it, one signed PUT like the stories. */
const PARTS_FROM = 100 * 1024 * 1024;
const PART_BYTES = 32 * 1024 * 1024;

const db = () => createAdminClient();
const bucket = () => storage.from(MEDIA_BUCKET);

/** Has this person joined the community (the same rule as posting a story or a post)? */
async function inCommunity(supabase: SupabaseClient) {
  const { data } = await supabase.from("mahdi_privacy").select("community").maybeSingle();
  return Boolean(data?.community);
}

/**
 * The signed-in member who may add to «المهدي تيوب»: anyone who joined the community (what they add shows their
 * name), and the owner always. `admin` is the owner.
 */
export async function requireTubeMember(req: Request) {
  const s = await requireProfile(req);
  const admin = isAdmin(s.user.email);
  if (!admin && !(await inCommunity(s.supabase))) throw new UserError(t.social.post.needCommunity, 403);
  return { ...s, admin };
}

/** The project's uploader, after checking that this person may change it (its uploader, or the owner). */
async function requireManage(id: string, userId: string, admin: boolean) {
  const { data, error } = await db().from("mahdi_tube_projects").select("id,created_by").eq("id", id).maybeSingle();
  if (error) {
    if (missingTable(error)) throw new UserError(NOT_READY, 503);
    throw error;
  }
  if (!data) throw new UserError("ما لقينا هذا المقطع.", 404);
  if (!canManage({ createdBy: (data.created_by as string | null) ?? null }, userId, admin)) throw new UserError("تقدر تعدّل وتحذف مقاطعك أنت بس.", 403);
}

interface PartRow {
  id: string;
  part_no: number;
  title: string;
  start_sec: number;
  end_sec: number;
  points: unknown;
}
interface ProjectRow {
  id: string;
  title: string;
  about: string;
  kind: TubeKind;
  speaker: string;
  topic: string;
  source: TubeSource;
  youtube_id: string | null;
  file_path: string | null;
  duration_sec: number;
  cover_path: string | null;
  published: boolean;
  sort_order: number;
  created_at: string;
  created_by: string | null;
  views?: number | string | null;
  parts: PartRow[] | null;
}
const COLS = "id,title,about,kind,speaker,topic,source,youtube_id,file_path,duration_sec,cover_path,published,sort_order,created_at,created_by";
/** a column that is not there yet (views before SQL 0140) */
const missingColumn = (error: unknown) => {
  const code = (error as { code?: string } | null)?.code;
  return code === "42703" || code === "PGRST204";
};
const PART_COLS = "id,part_no,title,start_sec,end_sec,points";

const partOf = (r: PartRow): TubePart => ({ id: r.id, partNo: r.part_no, title: r.title, startSec: r.start_sec, endSec: r.end_sec, points: cleanPoints(r.points, r.start_sec, r.end_sec) });

/**
 * Everything the section's pages need: the projects with their parts, and my place in each part. The owner sees the
 * hidden projects too. Before SQL 0138: `ready: false` and nothing else.
 */
export async function loadTube(supabase: SupabaseClient, user: User): Promise<TubeData> {
  const admin = isAdmin(user.email);
  const canAdd = admin || (await inCommunity(supabase));
  // read with the service role: the owner gets every project, a member the published ones and their own (a project of
  // theirs the owner or the reports hid still shows to them, marked «مخفي»)
  const read = async (withViews: boolean) => {
    let q = db().from("mahdi_tube_projects").select(`${COLS}${withViews ? ",views" : ""}, parts:mahdi_tube_videos(${PART_COLS})`);
    if (!admin) q = q.or(`published.eq.true,created_by.eq.${user.id}`);
    return q.order("sort_order", { ascending: true }).order("created_at", { ascending: false }).limit(500);
  };
  let { data, error } = await read(true);
  if (error && missingColumn(error)) ({ data, error } = await read(false));
  if (error) {
    if (missingTable(error)) return { ready: false, admin, canAdd, projects: [], progress: {} };
    throw error;
  }
  const rows = (data ?? []) as unknown as ProjectRow[];
  const [covers, people] = await Promise.all([signMedia(rows.map((r) => r.cover_path), LINK_SECONDS), usersById(rows.map((r) => r.created_by).filter((x): x is string => !!x))]);
  const projects: TubeProject[] = rows
    .map((r) => ({
      id: r.id,
      title: r.title,
      about: r.about,
      kind: r.kind,
      speaker: r.speaker,
      topic: r.topic,
      source: r.source,
      youtubeId: r.youtube_id,
      durationSec: r.duration_sec,
      coverUrl: (r.cover_path && covers.get(r.cover_path)) || null,
      published: r.published,
      sortOrder: r.sort_order,
      createdAt: r.created_at,
      parts: (r.parts ?? []).map(partOf).sort((a, b) => a.partNo - b.partNo),
      views: Math.max(0, Number(r.views ?? 0) || 0),
      createdBy: r.created_by,
      mine: !!r.created_by && r.created_by === user.id,
      by: (() => {
        const u = r.created_by ? people.get(r.created_by) : undefined;
        return u ? { displayName: u.displayName, username: u.username, avatarUrl: u.avatarUrl } : null;
      })(),
    }))
    .filter((p) => p.parts.length > 0);

  const mine = await supabase.from("mahdi_tube_progress").select("video_id,position_sec,done,saved,updated_at").eq("user_id", user.id).limit(5000);
  if (mine.error && !missingTable(mine.error)) throw mine.error;
  const progress: Record<string, TubeProgress> = {};
  for (const g of (mine.data ?? []) as { video_id: string; position_sec: number; done: boolean; saved: boolean; updated_at: string }[])
    progress[g.video_id] = { positionSec: g.position_sec, done: g.done, saved: g.saved, updatedAt: g.updated_at };
  return { ready: true, admin, canAdd, projects, progress };
}

/** How many projects this person added in the last 24 hours. */
async function addedToday(userId: string) {
  const since = new Date(Date.now() - 24 * 3600_000).toISOString();
  const { count, error } = await db().from("mahdi_tube_projects").select("id", { count: "exact", head: true }).eq("created_by", userId).gte("created_at", since);
  if (error) {
    if (missingTable(error)) throw new UserError(NOT_READY, 503);
    throw error;
  }
  return count ?? 0;
}

/**
 * Saves a new project with its parts in one go; returns its id. The input is already cleaned (cleanTubeInput). A member
 * adds at most 10 in 24 hours, a file of at most 500 MB, and what they add is published at once (only the owner hides).
 */
export async function createTubeProject(input: TubeInput, userId: string, admin: boolean): Promise<string> {
  if (!canAddMore(admin ? 0 : await addedToday(userId), admin)) throw new UserError(`تقدر تضيف ${TUBE_OPEN.perDay} مقاطع باليوم بالكثير؛ كمّل بكرة.`, 429);
  if (input.filePath) {
    // the file must really be there, and no bigger than this person may upload
    const info = await bucket().info(input.filePath);
    if (!info) throw new UserError("ما لقينا الملف المرفوع؛ ارفعه مرة ثانية.", 400);
    if (info.size > maxBytesFor(admin)) {
      await removeMedia([input.filePath, input.coverPath]);
      throw new UserError(`الملف أكبر من ${maxBytesLabel(admin)}.`, 413);
    }
  }
  const { data, error } = await db()
    .from("mahdi_tube_projects")
    .insert({
      title: input.title,
      about: input.about,
      kind: input.kind,
      speaker: input.speaker,
      topic: input.topic,
      source: input.source,
      youtube_id: input.youtubeId,
      file_path: input.filePath,
      cover_path: input.coverPath,
      duration_sec: input.durationSec,
      published: admin ? input.published : true,
      created_by: userId,
    })
    .select("id")
    .single();
  if (error) {
    if (missingTable(error)) throw new UserError(NOT_READY, 503);
    throw error;
  }
  const id = data.id as string;
  const parts = await db()
    .from("mahdi_tube_videos")
    .insert(input.parts.map((p) => ({ project_id: id, part_no: p.partNo, title: p.title, start_sec: p.startSec, end_sec: p.endSec, points: p.points })));
  if (parts.error) {
    // no project without its parts (the uploaded file stays: the owner's page still holds it and may try again)
    await db().from("mahdi_tube_projects").delete().eq("id", id);
    throw parts.error;
  }
  return id;
}

/**
 * An edit by the project's uploader or the owner: the project's words, and each sent part's name and key moments.
 * Whether it shows and its place in the list are the owner's alone.
 */
export async function patchTubeProject(id: string, patch: TubePatch, userId: string, admin: boolean) {
  await requireManage(id, userId, admin);
  if (!admin) {
    delete patch.published;
    delete patch.sortOrder;
  }
  const row: Record<string, unknown> = {};
  if (patch.title !== undefined) row.title = patch.title;
  if (patch.about !== undefined) row.about = patch.about;
  if (patch.speaker !== undefined) row.speaker = patch.speaker;
  if (patch.topic !== undefined) row.topic = patch.topic;
  if (patch.published !== undefined) row.published = patch.published;
  if (patch.sortOrder !== undefined) row.sort_order = patch.sortOrder;
  if (Object.keys(row).length) check(await db().from("mahdi_tube_projects").update(row).eq("id", id));
  if (patch.parts?.length) {
    const have = check(await db().from("mahdi_tube_videos").select("id,start_sec,end_sec").eq("project_id", id)) as { id: string; start_sec: number; end_sec: number }[] | null;
    const byId = new Map((have ?? []).map((p) => [p.id, p]));
    for (const p of patch.parts) {
      const part = byId.get(p.id);
      if (!part) throw new UserError("ما لقينا هذا الجزء.", 404);
      const next: { title?: string; points?: TubePoint[] } = {};
      if (p.title !== undefined) next.title = p.title;
      // a key moment lives inside its own part
      if (p.points !== undefined) next.points = cleanPoints(p.points, part.start_sec, part.end_sec);
      if (Object.keys(next).length) check(await db().from("mahdi_tube_videos").update(next).eq("id", p.id).eq("project_id", id));
    }
  }
}

/** Deletes a project (its uploader's or anyone's for the owner), its parts and everyone's place in them (cascade), then its file and picture. */
export async function deleteTubeProject(id: string, userId: string, admin: boolean) {
  await requireManage(id, userId, admin);
  const { data, error } = await db().from("mahdi_tube_projects").delete().eq("id", id).select("file_path,cover_path").maybeSingle();
  if (error) {
    if (missingTable(error)) throw new UserError(NOT_READY, 503);
    throw error;
  }
  if (!data) throw new UserError("ما لقينا هذا المقطع.", 404);
  await removeMedia([data.file_path as string | null, data.cover_path as string | null]).catch(() => null);
}

/** A link that plays a project's uploaded file for a few hours — for a member who may see the project (published, or their own). */
export async function tubePlayLink(user: User, id: string) {
  const admin = isAdmin(user.email);
  let q = db().from("mahdi_tube_projects").select("file_path,published").eq("id", id);
  if (!admin) q = q.or(`published.eq.true,created_by.eq.${user.id}`);
  const { data, error } = await q.maybeSingle();
  if (error) {
    if (missingTable(error)) throw new UserError(NOT_READY, 503);
    throw error;
  }
  const path = data?.file_path as string | null | undefined;
  if (!path) throw new UserError("ما لقينا هذا المقطع.", 404);
  const signed = await bucket().createSignedUrl(path, LINK_SECONDS);
  if (signed.error || !signed.data) throw new UserError("تعذّر فتح المقطع؛ جرّب بعد شوي.", 502);
  return { url: signed.data.signedUrl, expiresIn: LINK_SECONDS };
}

/**
 * My place in a part: where I stopped, and (when sent) finished / kept. «شاهدته» never goes back to not watched by a
 * later save, and «محفوظ» keeps its value when the save is only about the position. Quiet before SQL 0138.
 */
export async function saveTubeProgress(supabase: SupabaseClient, userId: string, b: { videoId: string; positionSec: number; done?: boolean; saved?: boolean }) {
  const old = await supabase.from("mahdi_tube_progress").select("done,saved").eq("user_id", userId).eq("video_id", b.videoId).maybeSingle();
  if (old.error) {
    if (missingTable(old.error)) return { ready: false };
    throw old.error;
  }
  const row = {
    user_id: userId,
    video_id: b.videoId,
    position_sec: b.positionSec,
    done: Boolean(old.data?.done) || b.done === true,
    saved: b.saved ?? Boolean(old.data?.saved),
    updated_at: new Date().toISOString(),
  };
  check(await supabase.from("mahdi_tube_progress").upsert(row, { onConflict: "user_id,video_id" }));
  return { ready: true, done: row.done, saved: row.saved };
}

// ———————————— views and reports (SQL 0140) ————————————

/** One view of a project by this person today (counted once per day; quiet before SQL 0140). */
export async function countTubeView(userId: string, projectId: string) {
  const day = new Date().toISOString().slice(0, 10);
  const { data, error } = await db().rpc("mahdi_tube_view", { p_project: projectId, p_user: userId, p_day: day });
  if (error) {
    if (missingTable(error)) return { ready: false, views: null };
    throw error;
  }
  return { ready: true, views: data === null || data === undefined ? null : Number(data) };
}

/**
 * «بلّغ»: one report per person per project. The owner hears of a project's reports at most once a day; five reports
 * hide it until the owner looks.
 */
export async function reportTube(userId: string, projectId: string, reason: string) {
  const found = await db().from("mahdi_tube_projects").select("id,title,published,created_by").eq("id", projectId).maybeSingle();
  if (found.error) {
    if (missingTable(found.error)) throw new UserError(NOT_READY, 503);
    throw found.error;
  }
  if (!found.data) throw new UserError("ما لقينا هذا المقطع.", 404);
  if (found.data.created_by === userId) throw new UserError("هذا مقطعك؛ تقدر تحذفه بنفسك.", 400);
  const put = await db().from("mahdi_tube_reports").insert({ project_id: projectId, user_id: userId, reason });
  if (put.error) {
    if (missingTable(put.error)) throw new UserError("البلاغات مو جاهزة للحين (ملف SQL رقم 0140 ما اشتغل).", 503);
    // already reported by this person: nothing more to do
    if (put.error.code === "23505") return { ok: true, already: true, hidden: !found.data.published };
    throw put.error;
  }
  const all = check(await db().from("mahdi_tube_reports").select("created_at").eq("project_id", projectId).limit(1000)) as { created_at: string }[] | null;
  const count = all?.length ?? 1;
  let hidden = !found.data.published;
  if (!hidden && hiddenByReports(count)) {
    check(await db().from("mahdi_tube_projects").update({ published: false }).eq("id", projectId));
    hidden = true;
  }
  // the owner hears at most once a day per project: only the first report of the last 24 hours rings
  const since = Date.now() - 24 * 3600_000;
  const recent = (all ?? []).filter((r) => Date.parse(r.created_at) >= since).length;
  if (recent <= 1) {
    await notify(await ownerIds(), {
      kind: "tube_report",
      title: `بلاغ على «${String(found.data.title)}»`,
      body: [reason, `${count} بلاغ`, hidden ? "انخفى عن الأعضاء" : ""].filter(Boolean).join(" · "),
      url: `/mahdi/tube/p/${projectId}`,
    });
  }
  return { ok: true, already: false, hidden };
}

// ———————————— the uploads ————————————

const filePath = (v: unknown) => {
  if (typeof v !== "string" || !TUBE_FILE_RE.test(v)) throw new UserError("ملف غير صحيح.", 400);
  return v;
};
const uploadIdOf = (v: unknown) => {
  if (typeof v !== "string" || !v || v.length > 1024) throw new UserError("رفع غير صحيح.", 400);
  return v;
};

/**
 * Where the owner's browser sends a video: a one-time link for one PUT, or (above 100 MB) a multi-part upload whose
 * parts each get their own link (uploadPartLinks) and are joined at the end (completeTubeUpload).
 */
export async function startTubeUpload(b: { name?: unknown; type?: unknown; size?: unknown }, admin: boolean) {
  const type = tubeFileType(String(b.type ?? ""), String(b.name ?? ""));
  if (!type) throw new UserError("نوع الملف غير مقبول: MP4 أو MOV أو WebM.", 415);
  const size = Number(b.size);
  if (!Number.isInteger(size) || size < 1000) throw new UserError("الملف فاضي.", 400);
  if (size > maxBytesFor(admin)) throw new UserError(`الملف أكبر من ${maxBytesLabel(admin)}.`, 413);
  const path = `tube/${randomUUID()}.${type.ext}`;
  if (size > PARTS_FROM) {
    const uploadId = await bucket().createMultipart(path, type.mime);
    return { path, mime: type.mime, multipart: { uploadId, partSize: PART_BYTES } };
  }
  const signed = await bucket().createSignedUploadUrl(path);
  if (signed.error || !signed.data) throw new UserError("تعذّر تجهيز الرفع؛ جرّب بعد شوي.", 503);
  return { path, mime: type.mime, signedUrl: signed.data.signedUrl };
}

/** A one-time link for the picture of an uploaded video (its first frame, made in the owner's browser). */
export async function tubeCoverLink() {
  const path = `tube/${randomUUID()}.jpg`;
  const signed = await bucket().createSignedUploadUrl(path);
  if (signed.error || !signed.data) throw new UserError("تعذّر تجهيز الرفع؛ جرّب بعد شوي.", 503);
  return { path, signedUrl: signed.data.signedUrl };
}

/** Links for the next parts of a multi-part upload (up to 50 at a time; each works for 6 hours). */
export async function uploadPartLinks(b: { path?: unknown; uploadId?: unknown; parts?: unknown }) {
  const list = Array.isArray(b.parts) ? b.parts.slice(0, 50).map(Number) : [];
  if (!list.length || list.some((n) => !Number.isInteger(n) || n < 1 || n > 10_000)) throw new UserError("أجزاء غير صحيحة.", 400);
  return { urls: await bucket().signParts(filePath(b.path), uploadIdOf(b.uploadId), list) };
}

/** Joins the parts into the file. */
export async function completeTubeUpload(b: { path?: unknown; uploadId?: unknown; parts?: unknown }) {
  const parts = (Array.isArray(b.parts) ? b.parts.slice(0, 10_000) : []).map((x) => ({ part: Number((x as { part?: unknown } | null)?.part), etag: String((x as { etag?: unknown } | null)?.etag ?? "") }));
  if (!parts.length || parts.some((x) => !Number.isInteger(x.part) || x.part < 1 || x.part > 10_000 || !x.etag || x.etag.length > 200)) throw new UserError("أجزاء غير صحيحة.", 400);
  try {
    await bucket().completeMultipart(filePath(b.path), uploadIdOf(b.uploadId), parts);
  } catch {
    throw new UserError("تعذّر تجميع أجزاء الملف؛ جرّب الرفع مرة ثانية.", 409);
  }
  return { ok: true };
}

/**
 * The owner left «مقطع جديد» (or picked another file) before publishing: the upload is stopped and what arrived is
 * deleted — never a file that a saved project plays.
 */
export async function dropTubeUpload(b: { path?: unknown; uploadId?: unknown; coverPath?: unknown }) {
  const path = filePath(b.path);
  const cover = typeof b.coverPath === "string" && TUBE_COVER_RE.test(b.coverPath) ? b.coverPath : null;
  const used = await db().from("mahdi_tube_projects").select("id").eq("file_path", path).limit(1);
  if (used.error && !missingTable(used.error)) throw used.error;
  if (used.data?.length) return { ok: true, kept: true };
  if (typeof b.uploadId === "string" && b.uploadId) await bucket().abortMultipart(path, uploadIdOf(b.uploadId));
  await removeMedia([path, cover]).catch(() => null);
  return { ok: true, kept: false };
}

/** The title and the channel of a YouTube video, from YouTube's own oEmbed (empty when it does not answer). */
export async function youtubeMeta(id: string): Promise<{ title: string; author: string }> {
  try {
    const res = await fetch(`https://www.youtube.com/oembed?url=${encodeURIComponent(`https://www.youtube.com/watch?v=${id}`)}&format=json`, { signal: AbortSignal.timeout(6000), cache: "no-store" });
    if (!res.ok) return { title: "", author: "" };
    const j = (await res.json()) as { title?: unknown; author_name?: unknown };
    return { title: typeof j.title === "string" ? j.title.slice(0, 200) : "", author: typeof j.author_name === "string" ? j.author_name.slice(0, 100) : "" };
  } catch {
    return { title: "", author: "" };
  }
}
