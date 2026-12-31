// «تجربة الدورة» (config/course-trial.ts): the code the owner sets in /admin, who may use it (the course has to be open on the
// account: a buyer, the second of two, or an e-mail the owner added), and each person's own 24 hours. Server only: no page is
// trusted, and the code never leaves the server except to the owner's own page.
//
// Kept in jawad_settings (no migration): «course-trial» is the code; «course-trial:<user id>» is a person's trial — its key is
// unique, so an account takes it once for good. What a trial covers and what it used is the free film's own business
// (anime-gift.ts), which asks here whether one runs.

import { createHmac, timingSafeEqual } from "node:crypto";
import { UserError } from "@/lib/api";
import { inCourse, myCourse } from "@/lib/course/orders";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { giftUntil } from "@config/anime-gift";
import { COURSE } from "@config/course";
import { COURSE_SAYS, COURSE_TRIAL, cleanWord, readCourseOffer, validWord, type CourseOffer, type CourseTrialView } from "@config/course-trial";
import { readAnimeState } from "@config/film-anime-studio";
import { cleanUnlock, hasAccess } from "@config/learn";
import { isAdmin } from "@config/site";

const db = () => createAdminClient();
const KEY = "course-trial";
const PREFIX = `${KEY}:`;
export const trialKey = (userId: string) => `${PREFIX}${userId}`;
type Who = { id: string; email?: string | null };

export interface CourseTrial {
  start: string;
  end: string;
  /** the course it came with: it has to stay open on the account */
  course: string;
  /** a keyed hash of the e-mail, so one seat does not open a trial on a second account */
  who: string;
  /** the person agreed that what is outside the trial is paid from the wallet */
  pay?: boolean;
}

export const secret = (text: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(`${KEY}:${text}`).digest();
export const linkOf = (course: string) => (course ? `${COURSE.base}/${course}` : COURSE.base);

// ───────────── the owner's side ─────────────

export async function courseOffer(): Promise<CourseOffer> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  return readCourseOffer(data?.value);
}

export interface CourseOfferAdmin {
  offer: CourseOffer;
  courses: { id: string; title: string }[];
  /** who used the code, and whose 24 hours run now */
  people: number;
  running: number;
}
export async function courseOfferAdmin(now = Date.now()): Promise<CourseOfferAdmin> {
  const [offer, rows, { data: courses, error }] = await Promise.all([courseOffer(), settingsRows<CourseTrial>(PREFIX), db().from("learn_courses").select("id,title").order("position")]);
  if (error) throw error;
  return { offer, courses: (courses ?? []).map((c) => ({ id: String(c.id), title: String(c.title ?? "") })), people: rows.length, running: rows.filter((r) => runs(r.value, now)).length };
}

/** Sets the code and its course, and opens or closes it. It never opens without both. */
export async function setCourseOffer(b: { on?: unknown; word?: unknown; course?: unknown }, by: string): Promise<CourseOffer> {
  const word = cleanWord(b.word);
  if (word && !validWord(word)) throw new UserError("الكود حروف إنجليزية وأرقام بس، من ٣ إلى ٤٠.", 400);
  const next = readCourseOffer({ on: b.on, word, course: b.course });
  if (b.on === true && !next.word) throw new UserError("اكتب الكود أول.", 400);
  if (b.on === true && !next.course) throw new UserError("اختر الدورة أول.", 400);
  const { error } = await db().from("jawad_settings").upsert({ key: KEY, value: next, updated_at: new Date().toISOString(), updated_by: by.slice(0, 120) });
  if (error) throw error;
  return next;
}

// ───────────── the student's side ─────────────

/** Is the course open on this account now? The same rule as «دوراتي». */
export async function courseActive(user: Who, course: string): Promise<boolean> {
  if (!course) return false;
  if (isAdmin(user.email) || (await inCourse(course, user.email))) return true;
  // a course that also opens with an earlier purchase
  const { data, error } = await db().from("learn_courses").select("unlock").eq("id", course).maybeSingle();
  if (error) throw error;
  const unlock = data ? cleanUnlock(data.unlock) : [];
  return unlock.length > 0 && hasAccess({ admin: false, granted: false, unlock, owned: (await myCourse(user.id)).products });
}

async function trialRow(userId: string): Promise<CourseTrial | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", trialKey(userId)).maybeSingle();
  if (error) throw error;
  return (data?.value as CourseTrial | undefined) ?? null;
}
const runs = (t: CourseTrial, now = Date.now()) => now >= Date.parse(t.start) && now < Date.parse(t.end);

/** «فعّل الكود»: the person's 24 hours start now, once for an account, only while the course is open on it. */
export async function redeemCourseCode(user: Who, raw: unknown, now = Date.now()): Promise<{ until: string }> {
  const offer = await courseOffer();
  if (!offer.on) throw new UserError(COURSE_SAYS.off, 409);
  if (await trialRow(user.id)) throw new UserError(COURSE_SAYS.again, 409);
  const word = cleanWord(raw);
  if (!word) throw new UserError(COURSE_SAYS.empty, 400);
  if (!(await courseActive(user, offer.course))) throw new UserError(COURSE_SAYS.course, 403, { link: linkOf(offer.course) });
  if (!timingSafeEqual(secret(word), secret(offer.word))) throw new UserError(COURSE_SAYS.word, 400);
  // the same e-mail on a new account (the old one was deleted): its seat had its trial already
  const who = secret((user.email ?? user.id).trim().toLowerCase()).toString("hex").slice(0, 32);
  if ((await settingsRows(PREFIX, { field: "who", is: who })).length) throw new UserError(COURSE_SAYS.again, 409);
  const start = new Date(now).toISOString();
  const value: CourseTrial = { start, end: new Date(now + COURSE_TRIAL.hours * 3600_000).toISOString(), course: offer.course, who };
  // the key is unique: of two presses at once only one is written
  const { error } = await db().from("jawad_settings").insert({ key: trialKey(user.id), value, updated_at: start, updated_by: KEY });
  if (error) {
    if (error.code === "23505") throw new UserError(COURSE_SAYS.again, 409);
    throw error;
  }
  return { until: giftUntil(value.end) };
}

/** The person's trial while it runs and the course is still open on the account; else null (everything is paid as usual). */
export async function runningTrial(userId: string): Promise<CourseTrial | null> {
  const t = await trialRow(userId);
  if (!t || !runs(t)) return null;
  const { data } = await db().auth.admin.getUserById(userId);
  return (await courseActive({ id: userId, email: data.user?.email }, t.course)) ? t : null;
}
/** The trial for one work: the studio's own works, and the person's own (a series has its own wallet). */
export const trialOf = async (project: { user_id?: string | null; series_id?: string | null; intake?: unknown }) =>
  project.user_id && !project.series_id && readAnimeState(project.intake) ? runningTrial(project.user_id) : null;

export async function setTrialPay(userId: string, t: CourseTrial, pay: boolean): Promise<void> {
  const { error } = await db().from("jawad_settings").update({ value: { ...t, pay }, updated_at: new Date().toISOString() }).eq("key", trialKey(userId));
  if (error) throw error;
}

/** How long the studio says that a trial ended. */
const SAID_FOR = 3 * 86400_000;
/** What the studio shows a person whose trial does not run; null: nothing to say. Never throws. */
export async function courseTrialView(userId: string | null | undefined): Promise<CourseTrialView | null> {
  try {
    const t = userId ? await trialRow(userId) : null;
    if (!t) {
      const offer = await courseOffer();
      return offer.on ? { state: "enter", link: linkOf(offer.course) } : null;
    }
    if (runs(t)) return (await runningTrial(userId!)) ? null : { state: "closed", link: linkOf(t.course) };
    return Date.now() < Date.parse(t.end) + SAID_FOR ? { state: "over", link: linkOf(t.course) } : null;
  } catch (e) {
    console.error("course trial view", e);
    return null;
  }
}
