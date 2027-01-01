// «سعر الدورة» (config/course-price.ts): the code the owner sets in /admin, who wrote it, and whether a person pays the
// course's price now. Server only: no page is trusted, and the code never leaves the server except to the owner's own page.
//
// Kept in jawad_settings (no migration): «course-price» is the code; «course-price:<user id>» says that a person wrote it (its
// key is unique: once for an account). It holds while the owner keeps the code on and the course stays open on the account, so
// stopping it stops it for everybody at once, and turning it on brings it back with nothing to write again.
// «كود التجربة» (course-trial.ts) is another code with rules of its own; one box in the studio takes both.

import { timingSafeEqual } from "node:crypto";
import { UserError } from "@/lib/api";
import { unlimitedFor } from "@/lib/access";
import { openByCode, type Opened } from "@/lib/course/open-code";
import { atCostFor, loadPricing } from "@/lib/coins";
import { unlimitedStatus } from "@/lib/jawad/server/unlimited";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import type { Pricing } from "@config/coins";
import { COURSE_PRICE_SAYS, type CoursePriceView } from "@config/course-price";
import { COURSE_SAYS, cleanWord, readCourseOffer, validWord, type CourseOffer } from "@config/course-trial";
import { ANIME_MODELS } from "@config/film-anime-studio";
import { subPlan } from "@config/jawad/subscriptions";
import { unlimitedPass, UNLIMITED } from "@config/jawad/unlimited";
import { courseActive, courseOffer, linkOf, redeemCourseCode, secret } from "./course-trial";
import { generatorOfFilmModel } from "./studio-models";

const db = () => createAdminClient();
const KEY = "course-price";
const PREFIX = `${KEY}:`;
export const priceKey = (userId: string) => `${PREFIX}${userId}`;
type Who = { id: string; email?: string | null };

const same = (a: string, b: string) => !!a && !!b && timingSafeEqual(secret(a), secret(b));

/** The code as it stands, when it was last changed, and whether this person wrote it. */
async function read(userId?: string | null): Promise<{ offer: CourseOffer; changed: number; mine: boolean }> {
  const { data, error } = await db().from("jawad_settings").select("key,value,updated_at").in("key", userId ? [KEY, priceKey(userId)] : [KEY]);
  if (error) throw error;
  const row = (data ?? []).find((r) => r.key === KEY);
  return { offer: readCourseOffer(row?.value), changed: Date.parse(String(row?.updated_at ?? "")) || 0, mine: !!userId && (data ?? []).some((r) => r.key === priceKey(userId)) };
}

// ───────────── the owner's side ─────────────

export interface PriceOfferAdmin {
  offer: CourseOffer;
  courses: { id: string; title: string }[];
  /** who wrote the code */
  people: number;
  /** what the site's prices are built from now (the page puts them beside the filmed ones) */
  pricing: Pricing;
}
export async function priceOfferAdmin(): Promise<PriceOfferAdmin> {
  const [{ offer }, rows, { data: courses, error }, pricing] = await Promise.all([read(), settingsRows(PREFIX), db().from("learn_courses").select("id,title").order("position"), loadPricing()]);
  if (error) throw error;
  return { offer, courses: (courses ?? []).map((c) => ({ id: String(c.id), title: String(c.title ?? "") })), people: rows.length, pricing };
}

/** Sets the code and its course, and opens or stops it. It never opens without both. */
export async function setPriceOffer(b: { on?: unknown; word?: unknown; course?: unknown }, by: string): Promise<CourseOffer> {
  const word = cleanWord(b.word);
  if (word && !validWord(word)) throw new UserError("الكود حروف إنجليزية وأرقام بس، من ٣ إلى ٤٠.", 400);
  const next = readCourseOffer({ on: b.on, word, course: b.course });
  if (b.on === true && !next.word) throw new UserError("اكتب الكود أول.", 400);
  if (b.on === true && !next.course) throw new UserError("اختر الدورة أول.", 400);
  // (one box takes both codes: the same word for the two would never reach the trial)
  if (b.on === true && same(next.word, (await courseOffer()).word)) throw new UserError(COURSE_PRICE_SAYS.same, 400);
  const { error } = await db().from("jawad_settings").upsert({ key: KEY, value: next, updated_at: new Date().toISOString(), updated_by: by.slice(0, 120) });
  if (error) throw error;
  return next;
}

// ───────────── the student's side ─────────────

/** «فعّل الكود»: the course's price when the word is its code; any other word goes to the trial as it always did. */
export async function enterCourseCode(user: Who, raw: unknown): Promise<{ price: true } | { until: string } | { opened: Opened }> {
  const word = cleanWord(raw);
  const { offer } = await read();
  if (same(word, offer.word)) {
    if (!offer.on) throw new UserError(COURSE_SAYS.off, 409);
    if (!(await courseActive(user, offer.course))) throw new UserError(COURSE_SAYS.course, 403, { link: linkOf(offer.course) });
    if (await atCostFor(user.id, user.email)) throw new UserError(COURSE_PRICE_SAYS.atCost, 409);
    const at = new Date().toISOString();
    const { error } = await db().from("jawad_settings").insert({ key: priceKey(user.id), value: { at, course: offer.course }, updated_at: at, updated_by: KEY });
    // (written before, or twice at once: it is on already)
    if (error && error.code !== "23505") throw error;
    return { price: true };
  }
  // «كود فتح الدورة»: the course opens, and the other codes may be written after it
  const opened = await openByCode(user, word);
  if (opened) return { opened };
  try {
    return await redeemCourseCode(user, raw);
  } catch (e) {
    // «the trial is closed» and «you used it» are for who wrote the trial's own code; here the word is simply wrong
    if (!(offer.on && word && e instanceof UserError && e.status === 409) || same(word, (await courseOffer()).word)) throw e;
    if (!(await courseActive(user, offer.course))) throw new UserError(COURSE_SAYS.course, 403, { link: linkOf(offer.course) });
    throw new UserError(COURSE_SAYS.word, 400);
  }
}

/**
 * Does this person pay the course's price now: the code is on, he wrote it, and the course is open on his account. (An account
 * that pays the bare cost keeps its own lower price.) Unread: no, and a page that showed the price is told before it takes more.
 */
export async function hasCoursePrice(user: Who): Promise<boolean> {
  try {
    const { offer, mine } = await read(user.id);
    return offer.on && mine && (await courseActive(user, offer.course)) && !(await atCostFor(user.id, user.email));
  } catch (e) {
    console.error("course price", user.id, e);
    return false;
  }
}

/** The page showed this price (halalas): what leaves the wallet for its videos together never passes it. None shown: no hold. */
export function shownPrice(shown: unknown): ((need: number) => void) | undefined {
  if (typeof shown !== "number" || !(shown >= 0)) return undefined;
  let left = Math.round(shown);
  return (need) => {
    if (need > left) throw new UserError(COURSE_PRICE_SAYS.higher(need), 409);
    left -= need;
  };
}

/** How long the studio says that the owner stopped it. */
const SAID_FOR = 3 * 86400_000;
/** What the studio shows this person of it (a visitor: null); null: nothing to say. Never throws. */
export async function coursePriceView(userId: string | null | undefined): Promise<CoursePriceView | null> {
  try {
    const { offer, changed, mine } = await read(userId);
    const link = linkOf(offer.course);
    if (!userId || !mine) return offer.on ? { state: "enter", link } : null;
    if (!offer.on) return Date.now() < changed + SAID_FOR ? { state: "stopped", link } : null;
    const { data } = await db().auth.admin.getUserById(userId);
    const who = { id: userId, email: data.user?.email };
    if (!(await courseActive(who, offer.course))) return { state: "closed", link };
    if (await atCostFor(userId, who.email)) return null;
    const [pricing, uses, free] = await Promise.all([loadPricing(), unlimitedStatus(userId).catch(() => []), unlimitedFor(who.email)]);
    // (a plan of another part of the site, «صانع المحتوى», makes nothing free here)
    const here = uses.filter((u) => u.kind === "video" && (!u.sub || (subPlan(u.pass.split(":")[1])?.only ?? "film") === "film"));
    const passes: NonNullable<CoursePriceView["passes"]> = {};
    for (const m of ANIME_MODELS) {
      const longest = Math.max(0, ...here.filter((u) => u.generatorId === generatorOfFilmModel(m)).map((u) => Math.min(unlimitedPass(u.pass)?.maxSec ?? UNLIMITED.maxVideoSec, u.left ?? Infinity)));
      if (longest) passes[m] = longest;
    }
    return { state: "on", link, pricing, ...(Object.keys(passes).length ? { passes } : {}), ...(free ? { free: true as const } : {}) };
  } catch (e) {
    console.error("course price view", e);
    return null;
  }
}
