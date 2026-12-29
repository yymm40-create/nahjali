// Where a course's own page is kept: jawad_settings under «course-page:<course id>» (no migration needed). Reading only, with nothing
// but the database behind it, so the orders and the Telegram message can use it too. Server only.

import { createAdminClient } from "@/lib/supabase/admin";
import { opensAt, readCoursePage, type CoursePage } from "@config/course";

const PREFIX = "course-page:";
export const pageKey = (courseId: string) => `${PREFIX}${courseId.toLowerCase()}`;
export const isCourseId = (id: string) => /^[0-9a-f-]{36}$/i.test(id);

/** The pages the owner wrote, by course id (a course without one is not there; a failed read shows the courses as before). */
export async function loadPages(courseIds: string[]): Promise<Map<string, CoursePage>> {
  const ids = [...new Set(courseIds.filter(isCourseId))];
  if (!ids.length) return new Map();
  const { data, error } = await createAdminClient().from("jawad_settings").select("key,value").in("key", ids.map(pageKey));
  if (error) console.error("course pages", error);
  return new Map((data ?? []).map((r) => [String(r.key).slice(PREFIX.length), readCoursePage(r.value)]));
}

/** When a course's lessons open, while none is up ("" = they are up); null = the course has no page of its own. */
export async function opensOf(courseId: string | null): Promise<string | null> {
  if (!courseId) return null;
  const page = (await loadPages([courseId])).get(courseId.toLowerCase());
  if (!page) return null;
  const { data } = await createAdminClient().from("learn_lessons").select("id").eq("course_id", courseId).eq("status", "ready").limit(1);
  return opensAt(page, (data ?? []).length);
}
