// What a lesson shows beside its name — its picture and the words under the player — and where each person stopped in it.
// Kept in jawad_settings (no migration, like a course's own page): «learn-lesson:<lesson>» and «learn-watch:<user>» (one row a
// person, all their lessons in it: a key there holds 64 letters at most).
// Neither has anything to do with who may watch. Server only.

import { JAWAD_PUBLIC_BUCKET, publicUrl } from "@/lib/jawad/server/runtime";
import { storage } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { LEARN, mergeMarks, readMark, type WatchMarks } from "@config/learn";
import type { CourseView } from "./server";

const db = () => createAdminClient();
const LESSON = "learn-lesson:";
const isId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);
const lessonKey = (id: string) => `${LESSON}${id.toLowerCase()}`;
const watchKey = (userId: string) => `learn-watch:${userId}`;

export interface LessonExtras {
  /** its picture in the public bucket */
  thumb: string | null;
  /** the picture was taken from the video itself (a new video takes a new one; a picture the owner chose stays) */
  auto: boolean;
  about: string;
}

export function readExtras(raw: unknown): LessonExtras {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const thumb = typeof o.thumb === "string" && /^course\/[0-9a-f-]{36}\.(png|jpg|webp)$/.test(o.thumb) ? o.thumb : null;
  return { thumb, auto: !!thumb && o.auto === true, about: String(o.about ?? "").trim().slice(0, LEARN.maxSummary) };
}

export async function loadExtras(lessonIds: string[]): Promise<Map<string, LessonExtras>> {
  const ids = [...new Set(lessonIds.filter(isId))];
  const out = new Map<string, LessonExtras>();
  for (let i = 0; i < ids.length; i += 80) {
    const { data, error } = await db().from("jawad_settings").select("key,value").in("key", ids.slice(i, i + 80).map(lessonKey));
    if (error) throw error;
    for (const r of data ?? []) out.set(String(r.key).slice(LESSON.length), readExtras(r.value));
  }
  return out;
}

/** The courses with each lesson's picture and words (a failed read shows them without, never an error page). */
export async function withExtras(courses: CourseView[]): Promise<CourseView[]> {
  const extras = await loadExtras(courses.flatMap((c) => c.days.flatMap((d) => d.lessons.map((l) => l.id)))).catch((e) => {
    console.error("lesson extras", e);
    return new Map<string, LessonExtras>();
  });
  return courses.map((c) => ({
    ...c,
    days: c.days.map((d) => ({
      ...d,
      lessons: d.lessons.map((l) => {
        const x = extras.get(l.id.toLowerCase());
        return { ...l, thumb: x?.thumb ? publicUrl(x.thumb) : null, about: x?.about ?? "" };
      }),
    })),
  }));
}

const removeFiles = async (paths: (string | null | undefined)[]) => {
  const list = paths.filter((p): p is string => !!p);
  if (list.length) await storage.from(JAWAD_PUBLIC_BUCKET).remove(list).catch(() => null);
};

/** Changes a part of what a lesson shows (the picture's file was already checked); the picture it replaces is removed. */
export async function saveExtras(lessonId: string, patch: Partial<LessonExtras>, by: string): Promise<LessonExtras> {
  const old = (await loadExtras([lessonId])).get(lessonId.toLowerCase()) ?? readExtras(null);
  const next = readExtras({ ...old, ...patch });
  const { error } = await db().from("jawad_settings").upsert({ key: lessonKey(lessonId), value: next, updated_at: new Date().toISOString(), updated_by: by.slice(0, 120) });
  if (error) throw error;
  if (old.thumb && old.thumb !== next.thumb) await removeFiles([old.thumb]);
  return next;
}

/** Lessons were deleted: their pictures and words go with them. */
export async function dropExtras(lessonIds: string[]) {
  const ids = lessonIds.filter(isId);
  if (!ids.length) return;
  const old = await loadExtras(ids);
  if (!old.size) return;
  await db().from("jawad_settings").delete().in("key", [...old.keys()].map(lessonKey));
  await removeFiles([...old.values()].map((x) => x.thumb));
}

// —— where a person stopped ——

export function readMarks(raw: unknown): WatchMarks {
  const out: WatchMarks = {};
  for (const [id, v] of Object.entries(raw && typeof raw === "object" ? raw : {})) {
    const m = isId(id) ? readMark(v) : null;
    if (m) out[id] = m;
  }
  return out;
}

export async function loadMarks(userId: string): Promise<WatchMarks> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", watchKey(userId)).maybeSingle();
  if (error) throw error;
  return readMarks(data?.value);
}

/** Kept with the player's «أنا موجود»; never a reason to stop a viewing. */
export async function saveMark(userId: string, lessonId: string, raw: { t?: unknown; done?: unknown }) {
  const m = readMark({ t: raw.t, done: raw.done, at: Date.now() });
  if (!m) return;
  try {
    const value = mergeMarks(await loadMarks(userId), { [lessonId]: m });
    const { error } = await db().from("jawad_settings").upsert({ key: watchKey(userId), value, updated_at: new Date(m.at).toISOString(), updated_by: "learn" });
    if (error) throw error;
  } catch (e) {
    console.error("watch mark", e);
  }
}
