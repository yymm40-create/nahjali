// «ثواني الدورة» (config/course-seconds.ts): the code the owner sets in /admin, who may use it (the course has to be open on
// the account: a buyer, the second of two, or an e-mail the owner added), and what the studio shows. Server only: no page is
// trusted, and the code never leaves the server except to the owner's own page.

import { createHmac, timingSafeEqual } from "node:crypto";
import { UserError } from "@/lib/api";
import { inCourse, myCourse } from "@/lib/course/orders";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { unlimitedTicket } from "@/lib/jawad/server/unlimited";
import { COURSE } from "@config/course";
import { COURSE_SAYS, COURSE_SECONDS, cleanWord, courseTakes, readCourseOffer, validWord, type CourseOffer, type CourseSecondsView } from "@config/course-seconds";
import type { VideoModel } from "@config/film";
import { cleanUnlock, hasAccess } from "@config/learn";
import { isAdmin } from "@config/site";
import { SECONDS_PREFIX, secondsKey, secondsLeft, type CourseWallet } from "./course-seconds";

const db = () => createAdminClient();
const KEY = "course-seconds";
type Who = { id: string; email?: string | null };
type Proj = { user_id?: string | null; series_id?: string | null };

const secret = (text: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(`${KEY}:${text}`).digest();
const linkOf = (course: string) => (course ? `${COURSE.base}/${course}` : COURSE.base);

// ───────────── the owner's side ─────────────

export async function courseOffer(): Promise<CourseOffer> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  return readCourseOffer(data?.value);
}

export interface CourseOfferAdmin {
  offer: CourseOffer;
  courses: { id: string; title: string }[];
  people: number;
  seconds: number;
}
export async function courseOfferAdmin(): Promise<CourseOfferAdmin> {
  const [offer, rows, { data: courses, error }] = await Promise.all([courseOffer(), settingsRows<CourseWallet>(SECONDS_PREFIX), db().from("learn_courses").select("id,title").order("position")]);
  if (error) throw error;
  return { offer, courses: (courses ?? []).map((c) => ({ id: String(c.id), title: String(c.title ?? "") })), people: rows.length, seconds: rows.reduce((n, r) => n + r.value.total - secondsLeft(r.value), 0) };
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

async function walletOf(userId: string): Promise<CourseWallet | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", secondsKey(userId)).maybeSingle();
  if (error) throw error;
  return (data?.value as CourseWallet | undefined) ?? null;
}

/** «فعّل الكود»: the free seconds, once for an account, only while the course is open on it. */
export async function redeemCourseCode(user: Who, raw: unknown, now = Date.now()): Promise<{ left: number }> {
  const offer = await courseOffer();
  if (!offer.on) throw new UserError(COURSE_SAYS.off, 409);
  if (await walletOf(user.id)) throw new UserError(COURSE_SAYS.again, 409);
  const word = cleanWord(raw);
  if (!word) throw new UserError(COURSE_SAYS.empty, 400);
  if (!(await courseActive(user, offer.course))) throw new UserError(COURSE_SAYS.course, 403, { link: linkOf(offer.course) });
  if (!timingSafeEqual(secret(word), secret(offer.word))) throw new UserError(COURSE_SAYS.word, 400);
  // the same e-mail on a new account (the old one was deleted): its seat had its seconds already
  const who = secret((user.email ?? user.id).trim().toLowerCase()).toString("hex").slice(0, 32);
  if ((await settingsRows(SECONDS_PREFIX, { field: "who", is: who })).length) throw new UserError(COURSE_SAYS.again, 409);
  const at = new Date(now).toISOString();
  const value: CourseWallet = { rev: 0, total: COURSE_SECONDS.total, course: offer.course, who, at, uses: [] };
  // the key is unique: of two presses at once only one is written
  const { error } = await db().from("jawad_settings").insert({ key: secondsKey(user.id), value, updated_at: at, updated_by: KEY });
  if (error) {
    if (error.code === "23505") throw new UserError(COURSE_SAYS.again, 409);
    throw error;
  }
  return { left: value.total };
}

/** The work is this person's own (a series has its own wallet, and an admin in somebody's work pays for himself). */
const own = (project: Proj, user: Who) => project.user_id === user.id && !project.series_id;
/** Would a running «لامحدود» pass or plan make this HappyWan video free anyway? */
const onPass = async (userId: string, seconds: number) => !!(await unlimitedTicket(userId, COURSE_SECONDS.model, { resolution: COURSE_SECONDS.resolution, duration: seconds }, undefined, "film").catch(() => null));

/** What the work's page shows; null: nothing to say. Never throws. */
export async function courseSecondsView(project: Proj, user: Who | undefined): Promise<CourseSecondsView | null> {
  if (!user || !own(project, user)) return null;
  try {
    const w = await walletOf(user.id);
    if (!w) {
      const offer = await courseOffer();
      return offer.on ? { state: "enter", left: 0, link: linkOf(offer.course), pass: false } : null;
    }
    const left = secondsLeft(w);
    if (!left) return { state: "used", left, link: linkOf(w.course), pass: false };
    const [active, pass] = await Promise.all([courseActive(user, w.course), onPass(user.id, 5)]);
    return { state: active ? "have" : "closed", left: active ? left : 0, link: linkOf(w.course), pass };
  } catch (e) {
    console.error("course seconds view", e);
    return null;
  }
}

/** The free seconds this person can use now (0 when the course is not open on the account any more). */
async function usable(project: Proj, user: Who): Promise<number> {
  if (!own(project, user)) return 0;
  const w = await walletOf(user.id);
  const left = secondsLeft(w);
  return left && (await courseActive(user, w!.course)) ? left : 0;
}

/** Before anything is written or paid: the free seconds the button showed are still there. */
export async function courseShown(project: Proj, user: Who, shown: unknown): Promise<void> {
  const n = Math.ceil(Number(shown) || 0);
  if (n > 0 && (await usable(project, user).catch(() => { throw new UserError(COURSE_SAYS.busy, 503); })) < n) throw new UserError(COURSE_SAYS.changed, 409);
}

/** The free seconds a generation may take now: HappyWan at 480p only, and not one a running pass covers. */
export async function courseSecondsFor(project: Proj, user: Who, g: { model: VideoModel; resolution: string; seconds: number; withVideo: boolean }): Promise<number> {
  if (!courseTakes(g.model, g.resolution)) return 0;
  const left = await usable(project, user).catch((e) => (console.error("course seconds", e), 0));
  return left && !g.withVideo && (await onPass(user.id, g.seconds)) ? 0 : left;
}
