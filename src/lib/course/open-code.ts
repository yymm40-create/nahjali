// «كود فتح الدورة» (the owner, 1 January 2027): whoever writes it, signed in, has the course open on his account exactly as a buyer
// has — the lessons, and the course's other codes in «ستوديو الأنمي» (the free trial and the course's price). Server only: the code
// never leaves it except to the owner's own page, and it is NEVER written in the repository (it is public).
//
// Kept in jawad_settings (no migration): «course-open» is the code. Opening is the same row a purchase makes (learn_grants, marked
// BY), so the owner sees the person in the course's list and may take him out there. Stopping the code stops new people only.

import { UserError } from "@/lib/api";
import { contactOf } from "@/lib/contact";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient, listAllUsers } from "@/lib/supabase/admin";
import { LEARN } from "@config/learn";
import { cleanWord, readCourseOffer, validWord, type CourseOffer } from "@config/course-trial";

const db = () => createAdminClient();
const KEY = "course-open";
/** the other codes of the course, written in the same boxes */
const OTHERS = ["course-trial", "course-price"];
const BY = "كود الدورة";

async function offerNow(): Promise<CourseOffer> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  return readCourseOffer(data?.value);
}

/** One who opened the course with the code. */
export interface OpenedPerson {
  name: string;
  email: string;
  phone: string;
  at: string;
  course: string;
  /** the course's other codes he wrote after it */
  trial: boolean;
  price: boolean;
}
export interface OpenCodeAdmin {
  offer: CourseOffer;
  courses: { id: string; title: string }[];
  /** who has the course from the code now, the newest first */
  people: OpenedPerson[];
}
/** Everyone who opened the course with the code (the owner's page only: names, e-mails and numbers). */
async function peopleNow(titles: Map<string, string>): Promise<OpenedPerson[]> {
  const rows: { course_id: string; email: string; created_at: string }[] = [];
  for (let from = 0; ; from += 1000) {
    const { data, error } = await db().from("learn_grants").select("course_id,email,created_at").eq("granted_by", BY).order("created_at", { ascending: false }).order("id").range(from, from + 999);
    if (error) throw error;
    rows.push(...((data ?? []) as typeof rows));
    if ((data?.length ?? 0) < 1000) break;
  }
  if (!rows.length) return [];
  const [users, ...used] = await Promise.all([listAllUsers(), ...OTHERS.map((k) => settingsRows(`${k}:`))]);
  const byEmail = new Map(users.map((u) => [(u.email ?? "").trim().toLowerCase(), u]));
  const [trial, price] = used.map((r) => new Set(r.map((x) => x.id)));
  return rows.map((r) => {
    const u = byEmail.get(r.email);
    return { ...(u ? contactOf(u) : { name: "", phone: "" }), email: r.email, at: r.created_at, course: titles.get(String(r.course_id)) ?? "", trial: !!u && trial.has(u.id), price: !!u && price.has(u.id) };
  });
}
export async function openCodeAdmin(): Promise<OpenCodeAdmin> {
  const [offer, { data, error }] = await Promise.all([offerNow(), db().from("learn_courses").select("id,title").order("position")]);
  if (error) throw error;
  const courses = (data ?? []).map((c) => ({ id: String(c.id), title: String(c.title ?? "") }));
  return { offer, courses, people: await peopleNow(new Map(courses.map((c) => [c.id, c.title]))) };
}

/** Sets the code and its course, and opens or stops it. It never opens without both, nor with the text of another code. */
export async function setOpenCode(b: { on?: unknown; word?: unknown; course?: unknown }, by: string): Promise<CourseOffer> {
  const word = cleanWord(b.word);
  if (word && !validWord(word)) throw new UserError("الكود حروف إنجليزية وأرقام بس، من ٣ إلى ٤٠.", 400);
  const next = readCourseOffer({ on: b.on, word, course: b.course });
  if (b.on === true && !next.word) throw new UserError("اكتب الكود أول.", 400);
  if (b.on === true && !next.course) throw new UserError("اختر الدورة أول.", 400);
  if (b.on === true) {
    const [{ data: rows, error }, { data: sale, error: e2 }] = await Promise.all([db().from("jawad_settings").select("value").in("key", OTHERS), db().from("learn_codes").select("id").eq("code", next.word.toUpperCase()).limit(1)]);
    if (error || e2) throw error ?? e2;
    if (sale?.length || (rows ?? []).some((r) => readCourseOffer(r.value).word === next.word)) throw new UserError("هذا نص كود ثاني من أكواد الدورة. اختر كود غيره عشان الموقع يفرّق بينهم.", 400);
  }
  const { error } = await db().from("jawad_settings").upsert({ key: KEY, value: next, updated_at: new Date().toISOString(), updated_by: by.slice(0, 120) });
  if (error) throw error;
  return next;
}

export interface Opened {
  title: string;
  link: string;
}
/** The code written by a signed-in person: the course opens on his account (null: it is not this code, or it is stopped). */
export async function openByCode(user: { email?: string | null } | null, raw: unknown): Promise<Opened | null> {
  const word = cleanWord(raw);
  if (!validWord(word)) return null;
  const offer = await offerNow();
  if (!offer.on || word !== offer.word) return null;
  if (!user) throw new UserError("سجّل دخولك أول، وبعدها اكتب الكود وتنفتح لك الدورة.", 401);
  const email = (user.email ?? "").trim().toLowerCase();
  if (!email) throw new UserError("حسابك بدون إيميل. ادخل بحساب فيه إيميل واكتب الكود مرة ثانية.", 400);
  const { data: course, error } = await db().from("learn_courses").select("title").eq("id", offer.course).maybeSingle();
  if (error) throw error;
  if (!course) return null;
  // (who is in it already, a buyer for one, stays as he is)
  const { error: e2 } = await db().from("learn_grants").upsert({ course_id: offer.course, email, granted_by: BY }, { onConflict: "course_id,email", ignoreDuplicates: true });
  if (e2) throw e2;
  return { title: String(course.title ?? ""), link: `${LEARN.base}/${offer.course}` };
}
