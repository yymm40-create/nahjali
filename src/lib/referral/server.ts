// «ادعُ واربح» on the server (config/referral.ts): the owner's settings, saving a new account's inviter once, the inviter's share of a
// paid card payment (once per payment), and the numbers on the pages. Kept in jawad_settings, no new table. Server only.

import { UserError } from "@/lib/api";
import { giftCoinsOnce } from "@/lib/coins";
import { esc, ownerChat, telegramFull, tgSend } from "@/lib/course/telegram";
import type { Payment } from "@/lib/credits/moyasar";
import { settingsRows } from "@/lib/settings-rows";
import { createAdminClient } from "@/lib/supabase/admin";
import { ttlCache } from "@/lib/ttl-cache";
import type { ShareInvite } from "@config/jawad/share-loop";
import { commissionOf, inReferralWindow, isNewAccount, joinKey, mayRefer, payKey, readReferralSettings, REF_JOIN, REF_PAY, REF_SETTINGS_KEY, REFERRAL, referrerRows, refName, type Commission, type Join, type ReferralSettings, type ReferrerRow } from "@config/referral";

const db = () => createAdminClient();

async function valueOf<T>(key: string): Promise<T | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", key).maybeSingle();
  if (error) throw error;
  return (data?.value as T | undefined) ?? null;
}

// ───────── the owner's settings ─────────

const memo = ttlCache(20_000, async (): Promise<ReferralSettings> => readReferralSettings(await valueOf(REF_SETTINGS_KEY)));
export const referralSettings = (): Promise<ReferralSettings> => memo();

export async function saveReferralSettings(patch: Record<string, unknown>, by: string): Promise<ReferralSettings> {
  const num = (v: unknown, min: number, max: number, msg: string) => {
    const n = typeof v === "number" ? v : Number(String(v ?? "").trim() || NaN);
    if (!Number.isInteger(n) || n < min || n > max) throw new UserError(msg);
    return n;
  };
  const cur = readReferralSettings(await valueOf(REF_SETTINGS_KEY));
  const next: ReferralSettings = {
    on: typeof patch.on === "boolean" ? patch.on : cur.on,
    percent: patch.percent === undefined ? cur.percent : num(patch.percent, 0, REFERRAL.maxPercent, `النسبة رقم صحيح من ٠ إلى ${REFERRAL.maxPercent}.`),
    windowDays: patch.windowDays === undefined ? cur.windowDays : num(patch.windowDays, 1, REFERRAL.maxWindowDays, `المدة من يوم واحد إلى ${REFERRAL.maxWindowDays} يوم.`),
  };
  const { error } = await db().from("jawad_settings").upsert({ key: REF_SETTINGS_KEY, value: next, updated_at: new Date().toISOString(), updated_by: by.slice(0, 120) });
  if (error) throw error;
  memo.clear();
  return next;
}

// ───────── a new account's inviter ─────────

const checked = new Set<string>();

/** Saves who invited this account, once: a new account with the link's cookie and no inviter yet. Never throws. */
export async function attachReferrer(user: { id: string; created_at: string } | null, cookie: string | undefined, now = Date.now()): Promise<boolean> {
  const name = refName(cookie);
  if (!user || !name || !isNewAccount(user.created_at, now)) return false;
  const seen = `${user.id}:${name}`;
  if (checked.has(seen)) return false;
  try {
    if (!(await referralSettings()).on) return false;
    const { data, error } = await db().from("site_usernames").select("user_id").eq("username", name).maybeSingle();
    if (error) return false;
    checked.add(seen);
    const by = data?.user_id as string | undefined;
    if (!by || !mayRefer(user.id, by, (await valueOf<Join>(joinKey(by)))?.by ?? null)) return false;
    // the key is unique: the first inviter saved stays
    const value: Join = { by, at: new Date(now).toISOString(), joinedAt: user.created_at };
    const { error: e2 } = await db().from("jawad_settings").insert({ key: joinKey(user.id), value, updated_by: "referral" });
    return !e2;
  } catch (e) {
    console.error("referral attach", user.id, e);
    return false;
  }
}

/** What a person's shared link carries and earns them; null while invites are off or they have no username. Never throws. */
export async function shareInviteOf(userId: string): Promise<ShareInvite | null> {
  try {
    const s = await referralSettings();
    if (!s.on) return null;
    const { data } = await db().from("site_usernames").select("username").eq("user_id", userId).maybeSingle();
    const ref = refName(data?.username);
    return ref ? { ref, percent: s.percent, windowDays: s.windowDays } : null;
  } catch (e) {
    console.error("share invite", userId, e);
    return null;
  }
}

// ───────── the inviter's share ─────────

/** A claim left open this long was cut off before the balance was added: the next settle of the payment finishes it. */
const STALE_MS = 2 * 60_000;

/**
 * A card payment by this account was settled as paid: its inviter gets the owner's percent of it as balance. Once per payment — the
 * row «refpay:<payment id>» is written first and only its writer adds the balance (the wallet's ledger carries the same ref too).
 * Never throws: a purchase is never held up by it.
 */
export async function payCommission(kind: string, p: Payment, buyerId: string, now = Date.now()): Promise<boolean> {
  try {
    if (p.status !== "paid" || p.currency !== "SAR") return false;
    const s = await referralSettings();
    if (!s.on) return false;
    const join = await valueOf<Join>(joinKey(buyerId));
    if (!join || !mayRefer(buyerId, join.by)) return false;
    if (!inReferralWindow(Number.isFinite(p.createdMs) ? p.createdMs! : now, join, s.windowDays)) return false;
    let row: Commission = { by: join.by, user: buyerId, kind, amount: p.amount, halalas: commissionOf(p.amount, s.percent), done: false };
    if (!(row.halalas > 0)) return false;
    const key = payKey(p.id);
    const stamp = new Date(now).toISOString();
    const { error } = await db().from("jawad_settings").insert({ key, value: row, updated_at: stamp, updated_by: "referral" });
    if (error) {
      // written already: finished, being finished right now, or cut off half-way (then this settle takes it over)
      const { data: taken } = await db()
        .from("jawad_settings")
        .update({ updated_at: stamp })
        .eq("key", key)
        .eq("value->>done", "false")
        .lt("updated_at", new Date(now - STALE_MS).toISOString())
        .select("value")
        .maybeSingle();
      if (!taken) return false;
      row = taken.value as Commission;
    }
    await giftCoinsOnce(row.by, row.halalas, key, `${REFERRAL.name}: نصيبك من دفعة صديق دعوته`);
    const { error: e2 } = await db().from("jawad_settings").update({ value: { ...row, done: true }, updated_at: new Date(now).toISOString() }).eq("key", key);
    if (e2) console.error("referral mark", p.id, e2);
    await tellOwner(row).catch((e) => console.error("referral telegram", p.id, e));
    return true;
  } catch (e) {
    console.error("referral commission", p.id, e);
    return false;
  }
}

const sar = (h: number) => (h / 100).toLocaleString("en", { maximumFractionDigits: 2 });

async function tellOwner(c: Commission) {
  if (!telegramFull()) return;
  const { data } = await db().from("site_usernames").select("username").eq("user_id", c.by).maybeSingle();
  await tgSend(ownerChat(), `🤝 <b>عمولة دعوة</b> (بالريال، رصيد): ${sar(c.halalas)} لـ @${esc(String(data?.username ?? "؟"))} من دفعة ${sar(c.amount)}`);
}

// ───────── the numbers ─────────

/** One person's numbers: joined through their link, how many of them paid, the balance earned. */
export async function myReferrals(userId: string): Promise<ReferrerRow> {
  const by = { field: "by", is: userId };
  const [joins, pays] = await Promise.all([settingsRows<Join>(REF_JOIN, by), settingsRows<Commission>(REF_PAY, by)]);
  return referrerRows(joins.map((j) => j.value), pays.map((p) => p.value))[0] ?? { by: userId, joined: 0, paid: 0, earned: 0 };
}

/** Every inviter, for the owner. */
export async function allReferrers(): Promise<ReferrerRow[]> {
  const [joins, pays] = await Promise.all([settingsRows<Join>(REF_JOIN), settingsRows<Commission>(REF_PAY)]);
  return referrerRows(joins.map((j) => j.value), pays.map((p) => p.value));
}
