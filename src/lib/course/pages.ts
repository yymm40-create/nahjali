// One course's own page: what a visitor sees there beside its name and price — its picture, when its lessons open, what he does in it,
// what he needs, and the price for two (kept by page-store.ts). The code for two never reaches the page, only the price it gives.
// Server only.

import { UserError } from "@/lib/api";
import { loadCreditSettings } from "@/lib/credits/settings";
import { checkPublicFile } from "@/lib/jawad/server/admin";
import { JAWAD_PUBLIC_BUCKET, publicUrl } from "@/lib/jawad/server/runtime";
import type { CourseView } from "@/lib/learn/server";
import { storage } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { opensAt, readCoursePage, waLink, type CoursePage } from "@config/course";
import { codePrice } from "./orders";
import { isCourseId, loadPages, pageKey } from "./page-store";

const db = () => createAdminClient();

/** Changes a part of one course's page. */
export async function savePage(courseId: string, patch: Partial<Record<keyof CoursePage, unknown>>, by: string): Promise<CoursePage> {
  if (!isCourseId(courseId)) throw new UserError("اختر الدورة.", 400);
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", pageKey(courseId)).maybeSingle();
  if (error) throw error;
  const next = readCoursePage({ ...readCoursePage(data?.value), ...patch });
  const { error: e2 } = await db().from("jawad_settings").upsert({ key: pageKey(courseId), value: next, updated_at: new Date().toISOString(), updated_by: by.slice(0, 120) });
  if (e2) throw e2;
  return next;
}

const removeFile = async (path: string | null | undefined) => {
  if (path) await storage.from(JAWAD_PUBLIC_BUCKET).remove([path]).catch(() => null);
};

/** Its picture: checked, put on the page, and the old one removed (null = no picture). */
export async function saveCover(courseId: string, path: string | null, by: string): Promise<CoursePage> {
  if (!isCourseId(courseId)) throw new UserError("اختر الدورة.", 400);
  if (path) await checkPublicFile("course_poster", path);
  const old = (await loadPages([courseId])).get(courseId.toLowerCase())?.cover;
  const page = await savePage(courseId, { cover: path }, by);
  if (old && old !== page.cover) await removeFile(old);
  return page;
}

/** The course was deleted: its page and picture go with it. */
export async function dropPage(courseId: string) {
  if (!isCourseId(courseId)) return;
  const old = (await loadPages([courseId])).get(courseId.toLowerCase());
  if (!old) return;
  await db().from("jawad_settings").delete().eq("key", pageKey(courseId));
  await removeFile(old.cover);
}

export const readyLessons = (c: Pick<CourseView, "days">) => c.days.reduce((n, d) => n + d.lessons.filter((l) => l.status === "ready").length, 0);

/** What anyone may see of a course's own page. */
export interface PublicPage {
  coverUrl: string | null;
  /** when the lessons open ("" = they are up) */
  opens: string;
  points: string[];
  needs: string;
  risks: string[];
  /** two people buying together: what each pays now, and once the lessons are out (0 = not told); `ask` = where they ask for the code */
  pair: { price: number; later: number; ask: string } | null;
}

export const coverUrl = (page: CoursePage | null | undefined) => (page?.cover ? publicUrl(page.cover) : null);

export async function publicPage(course: Pick<CourseView, "id" | "title" | "days">, page: CoursePage | null | undefined): Promise<PublicPage | null> {
  if (!page) return null;
  const opens = opensAt(page, readyLessons(course));
  // the price for two is the code's own price, so changing the code changes the page with it
  const coded = page.pairCode ? await codePrice(course.id, page.pairCode).catch(() => null) : null;
  const whatsapp = coded ? (await loadCreditSettings().catch(() => null))?.whatsapp : "";
  return {
    coverUrl: coverUrl(page),
    opens,
    points: page.points,
    needs: page.needs,
    risks: page.risks,
    pair: coded ? { price: coded.price, later: opens ? page.pairLater : 0, ask: whatsapp ? waLink(whatsapp, `السلام عليكم، نبي نشترك اثنين مع بعض في «${course.title}»`) : "" } : null,
  };
}
