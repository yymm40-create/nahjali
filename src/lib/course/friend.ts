// «ادفع عن الاثنين» — the second person's place. One of the two paid for both in one order (orders.ts, `seats: 2`) and sends the other a
// link (friend-link.ts): whoever opens it signed in and presses the button gets the course on their own account. ONE person per order:
// the taking is a row of jawad_settings («course-friend:<order id>», whose key is unique), so two presses at once can never both have it.
// Opening the link takes nothing (the chat apps open every link to draw its preview). The place lives as long as the buyer's own: when
// the owner takes the buyer out of the course (his money went back), a link nobody used yet stops with him. Server only.

import { UserError } from "@/lib/api";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { firstName } from "@config/course";
import { friendUrl, readFriendToken } from "./friend-link";
import { getOrder, inCourse, myCourse, type Order } from "./orders";
import { loadPages, opensOf } from "./page-store";
import { coverUrl } from "./pages";

const db = () => createAdminClient();
const PREFIX = "course-friend:";
const keyOf = (orderId: string) => `${PREFIX}${orderId.toLowerCase()}`;

/** Who took an order's second place. */
interface Taken {
  user: string;
  email: string;
  course: string;
  at: string;
  /** the course was opened for them (false = it was cut off half-way: their next press finishes it) */
  done: boolean;
}

async function takenOf(orderIds: string[]): Promise<Map<string, Taken>> {
  if (!orderIds.length) return new Map();
  const { data, error } = await db().from("jawad_settings").select("key,value").in("key", orderIds.map(keyOf));
  if (error) throw error;
  return new Map((data ?? []).map((r) => [String(r.key).slice(PREFIX.length), r.value as Taken]));
}

type Who = { id: string; email?: string | null };

/**
 * bad    not a link of ours, or the place is gone (never paid, the buyer or this person was taken out of the course)
 * guest  not signed in, and the place is free
 * free   this person may take it
 * buyer  the one who paid: the link is to send, not to use
 * mine   this person took it
 * has    in the course already without it (nothing is taken from the link)
 * used   somebody else took it
 */
export type FriendState = "bad" | "guest" | "free" | "buyer" | "mine" | "has" | "used";

export interface FriendPlace {
  state: Exclude<FriendState, "bad">;
  taken: boolean;
  /** the buyer's first name */
  from: string;
  url: string;
  course: { id: string; title: string; cover: string | null; opens: string };
}

async function look(token: unknown, user: Who | null): Promise<{ order: Order; courseId: string; state: FriendPlace["state"]; taken: boolean } | null> {
  const id = readFriendToken(token);
  const order = id ? await getOrder(id) : null;
  if (!order || order.status !== "confirmed" || order.seats !== 2 || !order.courseId || !order.courseTitle) return null;
  const courseId = order.courseId;
  const [taken, buyerIn] = await Promise.all([takenOf([order.id]).then((m) => m.get(order.id.toLowerCase())), inCourse(courseId, order.email)]);
  if (!buyerIn) return null;
  const at = (state: FriendPlace["state"]) => ({ order, courseId, state, taken: !!taken });
  if (!user) return at(taken ? "used" : "guest");
  const email = (user.email ?? "").trim().toLowerCase();
  if (user.id === order.userId || (email && email === order.email.trim().toLowerCase())) return at("buyer");
  const has = await inCourse(courseId, email);
  if (taken?.user === user.id) return has ? at("mine") : taken.done ? null : at("free");
  return at(has ? "has" : taken ? "used" : "free");
}

/** What the link's page shows this visitor (null = the link doesn't work). */
export async function friendPlace(token: unknown, user: Who | null): Promise<FriendPlace | null> {
  const p = await look(token, user);
  if (!p) return null;
  const [pages, opens] = await Promise.all([loadPages([p.courseId]), opensOf(p.courseId).catch(() => null)]);
  return { state: p.state, taken: p.taken, from: firstName(p.order.name), url: friendUrl(p.order.id), course: { id: p.courseId, title: p.order.courseTitle, cover: coverUrl(pages.get(p.courseId.toLowerCase())), opens: opens ?? "" } };
}

const USED = "هذا المكان أخذه شخص ثاني؛ كل رابط لشخص واحد.";

/** «افتح لي الدورة»: the second place becomes this person's and the course opens on their account (pressing it again changes nothing). */
export async function takePlace(token: unknown, user: Who, now = Date.now()): Promise<{ courseId: string }> {
  try {
    return await take(token, user, now);
  } catch (e) {
    if (e instanceof UserError) throw e;
    // the database was away for a moment: the place is still theirs, and the next press finishes it
    console.error("course friend", e);
    throw new UserError("ما قدرنا نفتح الدورة الحين. اضغط الزر مرة ثانية.", 500);
  }
}

async function take(token: unknown, user: Who, now: number): Promise<{ courseId: string }> {
  const p = await look(token, user);
  if (!p) throw new UserError("هذا الرابط ما يشتغل. اطلب من اللي أرسله لك يرسله مرة ثانية.", 404);
  if (p.state === "mine") return { courseId: p.courseId };
  if (p.state === "buyer") throw new UserError("هذا الرابط للشخص الثاني: أرسله له. ودورتك أنت في «دوراتي».", 409);
  if (p.state === "has") throw new UserError("الدورة مفتوحة لك من قبل ✅ تلقاها في «دوراتي».", 409);
  if (p.state !== "free") throw new UserError(USED, 409);
  const email = (user.email ?? "").trim().toLowerCase();
  if (!email) throw new UserError("حسابك ما فيه إيميل. ادخل بحساب فيه إيميل وافتح الرابط مرة ثانية.", 400);
  const at = new Date(now).toISOString();
  const value: Taken = { user: user.id, email, course: p.courseId, at, done: false };
  // the key is unique: whoever writes it first has the place
  const { error } = await db().from("jawad_settings").insert({ key: keyOf(p.order.id), value, updated_at: at, updated_by: "course-friend" });
  if (error) {
    if (error.code !== "23505") throw error;
    if ((await takenOf([p.order.id])).get(p.order.id.toLowerCase())?.user !== user.id) throw new UserError(USED, 409);
  }
  const { error: e2 } = await db().from("learn_grants").upsert({ course_id: p.courseId, email, granted_by: "الشخص الثاني" }, { onConflict: "course_id,email" });
  if (e2) throw e2;
  const { error: e3 } = await db().from("jawad_settings").update({ value: { ...value, done: true }, updated_at: at }).eq("key", keyOf(p.order.id));
  if (e3) console.error("course friend mark", p.order.id, e3);
  return { courseId: p.courseId };
}

/** The second place of an order, as its buyer sees it: the link to send, and whether somebody took it. */
export interface FriendLink {
  url: string;
  taken: boolean;
}
export async function friendLink(orderId: string): Promise<FriendLink> {
  return { url: friendUrl(orderId), taken: (await takenOf([orderId])).size > 0 };
}

/** The places this person paid for that nobody took yet, in the courses he is in («دوراتي» reminds him to send the link). */
export async function waitingPlaces(userId: string, courses: { id: string; title: string }[]): Promise<{ title: string; url: string }[]> {
  if (!courses.length) return [];
  const paid = (await myCourse(userId)).orders.filter((o) => o.status === "confirmed" && o.seats === 2);
  const taken = await takenOf(paid.map((o) => o.id));
  return paid.flatMap((o) => {
    const c = taken.has(o.id.toLowerCase()) ? null : courses.find((x) => x.id === o.courseId);
    return c ? [{ title: c.title, url: friendUrl(o.id) }] : [];
  });
}

/** For the owner's list: the second place of every paid order for two (its link, and the e-mail that took it). */
export async function friendsOf(orders: Order[]): Promise<Record<string, { url: string; email: string }>> {
  const two = orders.filter((o) => o.status === "confirmed" && o.seats === 2);
  if (!two.length) return {};
  const taken = new Map((await settingsRows<Taken>(PREFIX)).map((r) => [r.id, r.value]));
  return Object.fromEntries(two.map((o) => [o.id, { url: friendUrl(o.id), email: taken.get(o.id.toLowerCase())?.email ?? "" }]));
}
