// «الطالب الذكي» · the free limit a code gives (config/access.ts `Perks.student`, migration 0146): an amount of the
// section's own prices, spent before the wallet, while the code opens for this person. What was used is read from the
// free record (site_free_usage): every step paid by the gift is written there with its price, so the sum of the section's
// rows since the person entered the code is what is gone. Any doubt (a failed read, a missing table) = the gift does not
// cover the step, and the wallet's ordinary price is asked. Server only.

import { perksOf } from "@/lib/access";
import { createAdminClient } from "@/lib/supabase/admin";

type User = { id: string; email?: string | null };

export interface StudentGift {
  /** halalas: the whole limit, and what is left of it */
  cap: number;
  left: number;
  /** when it ends for this person (null: as long as the code lives) */
  until: string | null;
}

/** Every charge of the section starts with this (jobs.ts, the talk's replies). */
export const STUDENT_LABEL = "الطالب الذكي";

async function usedSince(userId: string, since: string): Promise<number | null> {
  const { data, error } = await createAdminClient().from("site_free_usage").select("label,halalas").eq("user_id", userId).gte("created_at", since).limit(1000);
  if (error) return null;
  const rows = (data ?? []) as { label: string; halalas: number }[];
  // the most one read brings: a longer record is not fully seen, so nothing more is given on it
  if (rows.length >= 1000) return null;
  return rows.filter((r) => String(r.label).startsWith(STUDENT_LABEL)).reduce((s, r) => s + (Number(r.halalas) || 0), 0);
}

/** This person's free limit now; null when no open code of theirs gives one. */
export async function studentGift(user: User): Promise<StudentGift | null> {
  const g = await perksOf(user.email).then((p) => p.student ?? null).catch(() => null);
  if (!g || (g.until && new Date(g.until).getTime() <= Date.now())) return null;
  const used = await usedSince(user.id, g.since).catch(() => null);
  return { cap: g.cap, left: used === null ? 0 : Math.max(0, g.cap - used), until: g.until };
}

/** The gift when it covers a step of this price, else null. */
export async function giftFor(user: User, halalas: number): Promise<StudentGift | null> {
  if (!(halalas > 0)) return null;
  const g = await studentGift(user);
  return g && g.left >= halalas ? g : null;
}

/**
 * Takes a step's price from the gift: written down under the step's ref (settleCoins makes it the real price when the
 * step is done, refundCoins removes it when it failed). Two steps asked for at the same moment are checked again after
 * writing, so the limit is never passed. False: the gift does not cover it, and nothing was taken.
 */
export async function takeGift(user: User, ref: string, label: string, halalas: number): Promise<boolean> {
  if (!(await giftFor(user, halalas))) return false;
  const db = createAdminClient();
  const { error } = await db.from("site_free_usage").insert({ user_id: user.id, ref, label: label.slice(0, 200), halalas: Math.round(halalas), created_at: new Date().toISOString() });
  if (error) return false;
  const g = await perksOf(user.email).then((p) => p.student ?? null).catch(() => null);
  const used = g ? await usedSince(user.id, g.since).catch(() => null) : null;
  if (g && used !== null && used <= g.cap) return true;
  await db.from("site_free_usage").delete().eq("ref", ref);
  return false;
}
