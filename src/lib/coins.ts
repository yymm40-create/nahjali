// «النقود الذكية»: balances and charges. Server only (service role).
// Paid film operations reserve coins when they start (from the estimate), settle to the real cost when they
// succeed, and give everything back when they fail — the same reserve → settle → release as film_usage.

import { shortBalance, UserError } from "@/lib/api";
import { createAdminClient } from "@/lib/supabase/admin";
import { claudeHalalas, coinStr, coinsFor, costHalalas, courseHalalas, setPricing, type PriceKind, type Pricing } from "@config/coins";
import { typicalReplyUsd, type ClaudeModel } from "@config/claude-models";
import { fullAccessOf, unlimitedFor } from "@/lib/access";

const db = () => createAdminClient();

/** A job made of several kinds (Claude's writing and pictures, say): each kind's share of the cost. */
export type PriceMix = Partial<Record<PriceKind, number>>;
/**
 * A job's kind of price: `true` (the old flag) is Claude's own work, `false` the general margin, or a mix — the cost
 * split by the mix's shares, each share at its own kind's profit.
 */
export type ChargeKind = boolean | PriceKind | PriceMix;
const kindOf = (k: boolean | PriceKind | undefined): PriceKind => (k === true ? "claude" : k === false || k == null ? "other" : k);
export function priceOf(usd: number, k: ChargeKind | undefined, atCost = false): number {
  // a code's «بسعر التكلفة»: what the provider charges us (Claude: its real input + output + cache usage), to the halala,
  // with no profit and no rounding up to the step
  if (atCost) return usd > 0 ? costHalalas(usd) : 0;
  if (k && typeof k === "object") {
    const parts = Object.entries(k).filter(([, v]) => Number(v) > 0) as [PriceKind, number][];
    const all = parts.reduce((s, [, v]) => s + v, 0);
    if (!(all > 0) || !(usd > 0)) return 0;
    return parts.reduce((s, [kind, v]) => s + coinsFor((usd * v) / all, kind), 0);
  }
  return coinsFor(usd, kindOf(k));
}

/** Whether this account entered a code that prices everything at cost (no profit): the email is looked up once in a while. */
const emails = new Map<string, { at: number; email: string | null }>();
export async function atCostFor(userId: string, email?: string | null): Promise<boolean> {
  let mail = email ?? null;
  if (!mail) {
    const hit = emails.get(userId);
    if (hit && Date.now() - hit.at < 300_000) mail = hit.email;
    else {
      const { data } = await db().auth.admin.getUserById(userId).catch(() => ({ data: null }));
      mail = data?.user?.email ?? null;
      emails.set(userId, { at: Date.now(), email: mail });
    }
  }
  if (!mail) return false;
  return (await fullAccessOf(mail).catch(() => null))?.perks.atCost === true;
}

/** The user's balance (0 without a wallet, or null if the coin tables don't exist yet). */
export async function coinBalance(userId: string): Promise<number | null> {
  const { data, error } = await db().from("smart_coin_wallets").select("balance").eq("user_id", userId).maybeSingle();
  if (error) return null;
  return data?.balance ?? 0;
}

/**
 * Whether paid operations are charged (the owner's switch on /admin/limits). ON unless the owner switched it off;
 * only a site whose coin tables are missing stays free (nothing could be charged there anyway).
 */
export async function coinsRequired() {
  const { data, error } = await db().from("film_limits").select("value").eq("scope", "all").eq("target", "").eq("key", "coins_required").maybeSingle();
  if (error) return false;
  return (data?.value ?? 1) > 0;
}

// ── the pricing in force: the owner's settings (film_limits) over the defaults, read once a minute
let pricingAt = 0;
// the profit is one number now (the owner, 13 November 2026: 60٪ on everything but Claude's work): a new key, so the old
// per-kind margins still stored (price_margin_pct 40, price_image_margin_pct 30…) no longer apply
const PRICING_KEYS: Record<string, keyof Pricing> = { price_usd_sar_x100: "usdToSar", price_step_halalas: "stepHalalas", price_profit_pct: "marginPct" };
export async function loadPricing(force = false): Promise<Pricing> {
  if (!force && Date.now() - pricingAt < 60_000) return (await import("@config/coins")).getPricing();
  const { data } = await db().from("film_limits").select("key,value").eq("scope", "all").eq("target", "").in("key", Object.keys(PRICING_KEYS));
  const p: Partial<Pricing> = {};
  for (const r of (data ?? []) as { key: string; value: number }[]) {
    const k = PRICING_KEYS[r.key];
    if (k === "usdToSar") p.usdToSar = r.value / 100;
    else if (k) p[k] = r.value;
  }
  setPricing(p);
  pricingAt = Date.now();
  return (await import("@config/coins")).getPricing();
}

/**
 * «مراقبة الأكواد»: an operation that cost the account nothing (an «بلا حدود» code, the owner) is still written down
 * with what it would have cost at the site's prices (migration 0085; without it nothing is kept and nothing breaks).
 */
export async function logFree(userId: string, ref: string, label: string, halalas: number) {
  await db().from("site_free_usage").insert({ user_id: userId, ref, label: label.slice(0, 200), halalas: Math.max(0, Math.round(halalas)) }).then(() => {}, () => {});
}

/**
 * «صافي الربح» (/admin/profit): what an operation really cost the site — the providers' price, in dollars, turned into
 * halalas at the owner's dollar rate — for everyone (a paying person, a free account, the owners). One row per `ref`
 * (a second write of the same ref replaces it). Never throws: the record must not stop the work (migration 0092).
 */
export async function logCost(userId: string | null | undefined, ref: string, label: string, usd: number) {
  if (!ref || !(usd > 0)) return;
  const rate = (await import("@config/coins")).getPricing().usdToSar;
  await logCostHalalas(userId, ref, label, usd * rate * 100);
}
/** The same, for a cost already in halalas (the owner's fixed cost tables: the editor's tools). */
export async function logCostHalalas(userId: string | null | undefined, ref: string, label: string, halalas: number) {
  if (!ref || !(halalas > 0)) return;
  await db()
    .from("site_costs")
    .upsert({ ref: ref.slice(0, 200), user_id: userId ?? null, label: label.slice(0, 200), cost_halalas: Math.round(halalas * 10_000) / 10_000 })
    .then(() => {}, () => {});
}

/** A free operation that failed: off the record (it cost nothing). */
export async function dropFree(ref: string) {
  await db().from("site_free_usage").delete().eq("ref", ref).then(() => {}, () => {});
}

async function adjust(userId: string, delta: number, reason: string, ref: string, label: string, allowNegative = false) {
  const { data, error } = await db().rpc("adjust_smart_coins", {
    p_user: userId, p_delta: delta, p_reason: reason, p_ref: ref, p_label: label, p_allow_negative: allowNegative,
  });
  if (error) throw error;
  return data as number | null;
}

/**
 * Takes up to `coins` from a wallet, never below zero (the owner, 28 October 2026: «ما يصير سالب أبداً»): the whole
 * amount when the balance covers it, else what is left in it. Returns what was taken.
 */
async function takeUpTo(userId: string, coins: number, reason: string, ref: string, label: string) {
  for (let i = 0; i < 3 && coins > 0; i++) {
    if ((await adjust(userId, -coins, reason, ref, label)) !== null) return coins;
    coins = Math.min(coins, Math.max((await coinBalance(userId)) ?? 0, 0));
  }
  return 0;
}

/** The owner adds (or takes back, with a negative amount) coins for a user. */
export const grantCoins = (userId: string, amount: number, note: string) => adjust(userId, amount, "grant", note, note, true);

/**
 * A gift of coins that can be given only once for the same `ref` (a code's gift for one person): a second call with the
 * same ref changes nothing. Returns whether it was given now.
 */
export async function giftCoinsOnce(userId: string, halalas: number, ref: string, label: string): Promise<boolean> {
  if (!(halalas > 0)) return false;
  const seen = await db().from("smart_coin_ledger").select("id").eq("user_id", userId).eq("ref", ref).limit(1);
  if (seen.data?.length) return false;
  await adjust(userId, halalas, "grant", ref, label, true);
  return true;
}

/** Before a paid operation starts: holds its estimated coins, or refuses clearly when the balance is short. */
/**
 * `kind`: what the job makes — "claude" (or `true`): Claude's usage alone, its real cost + the platform's 40٪;
 * "image" (GPT Image 2) 30٪; "video" 40٪; "max" («حيدرا ماكس») its usage + 70٪; anything else the general margin (config/coins.ts).
 * `course`: at «سعر الدورة» (config/course-price.ts) instead. `check`: given what is about to be held, before it is; it
 * throws when the page showed the person less.
 */
export async function reserveCoins(user: { id: string; email?: string | null }, jobId: string, estimateUsd: number, label: string, claude: ChargeKind = false, o: { course?: boolean; courseUsd?: number; check?: (need: number) => void } = {}) {
  if ((await unlimitedFor(user.email)) || !(await coinsRequired())) {
    // free: the job is written down now, and its real value filled in when it is done (settleCoins)
    await logFree(user.id, jobId, label, 0);
    return;
  }
  // the estimate is held before the job starts (the owner, 28 October 2026, «حل ١»): a wallet that does not cover it is
  // refused clearly, `settleCoins` gives back what the job did not use, and a wallet never goes below zero
  await loadPricing();
  const need = Math.max(o.course ? courseHalalas(o.courseUsd ?? estimateUsd) : priceOf(estimateUsd, claude, await atCostFor(user.id, user.email)), 1);
  o.check?.(need);
  if ((await adjust(user.id, -need, "reserve", jobId, label)) === null) {
    // «خلص رصيدك»: the page offers to pay what is missing for this job's estimate
    const balance = (await coinBalance(user.id)) ?? 0;
    throw shortBalance(need - balance, balance, "هالعملية");
  }
}


async function reserved(jobId: string) {
  const { data } = await db().from("smart_coin_ledger").select("user_id,delta,label").eq("ref", jobId);
  const rows = (data ?? []) as { user_id: string; delta: number; label: string }[];
  return rows.length ? { userId: rows[0].user_id, label: rows[0].label, held: -rows.reduce((s, r) => s + r.delta, 0) } : null;
}

/**
 * A job started under the old pay-after-use way (nothing held): what it really cost is taken when it is done, but never
 * more than the wallet has (it never goes below zero). New jobs hold their estimate (reserveCoins).
 */
export async function chargeAfter(userId: string, jobId: string, costUsd: number, label: string, claude: ChargeKind = false) {
  await loadPricing();
  const coins = priceOf(costUsd, claude, await atCostFor(userId));
  const taken = coins > 0 ? await takeUpTo(userId, coins, "settle", jobId, label) : 0;
  await logCost(userId, jobId, label, costUsd);
  return taken;
}

/**
 * On success: the held coins become the real charge (what was not used is given back; more is taken only while the
 * wallet has it). Returns the exact halalas this one job really cost (whoever paid: a person, a team, or a free
 * account's recorded value) — e.g. for «سجاد»'s own conversations, added to that chat's running «أُخذ منك» total.
 * `agreed`: what was held is the price the person saw («سعر الدورة»), so it stays as it is, whatever the provider counted
 * (more is taken only if the real cost itself is above it: a price never goes under the cost).
 */
export async function settleCoins(jobId: string, costUsd: number, claude: ChargeKind = false, agreed = false): Promise<number> {
  await loadPricing();
  const team = await settleTeamCoins(jobId, costUsd, claude);
  const r = await reserved(jobId);
  if (!r) {
    const charged = priceOf(costUsd, claude);
    // a free account's job: its value at the site's prices goes on the record kept for it
    await db().from("site_free_usage").update({ halalas: charged }).eq("ref", jobId).then(() => {}, () => {});
    // and what it really cost, for the net profit (whose it was: the free record, or the team job's)
    const free = team ? null : ((await db().from("site_free_usage").select("user_id,label").eq("ref", jobId).limit(1).maybeSingle()).data as { user_id: string; label: string } | null);
    await logCost(team?.userId ?? free?.user_id ?? null, jobId, team?.label ?? free?.label ?? "", costUsd);
    return charged;
  }
  await logCost(r.userId, jobId, r.label, costUsd);
  if (r.held < 0) return 0;
  const charged = agreed ? Math.max(r.held, priceOf(costUsd, claude, true)) : priceOf(costUsd, claude, await atCostFor(r.userId));
  const diff = r.held - charged;
  if (diff > 0) await adjust(r.userId, diff, "settle", jobId, r.label, true);
  else if (diff < 0) await takeUpTo(r.userId, -diff, "settle", jobId, r.label);
  return charged;
}

/** On failure: every held coin goes back (failed operations cost nothing). */
export async function refundCoins(jobId: string) {
  await refundTeamCoins(jobId);
  // a free account's failed job cost nothing: off the record
  await db().from("site_free_usage").delete().eq("ref", jobId).then(() => {}, () => {});
  const r = await reserved(jobId);
  if (r && r.held > 0) await adjust(r.userId, r.held, "refund", jobId, r.label, true);
}

// ───────────── «نقود الفريق الذكي»: a team series' own wallet (migration 0033) ─────────────

/**
 * Gives back everything still charged under a ref (a Claude reply, a film reply's job), once: what the ledger shows taken,
 * net of what came back already. Two calls at the same moment are corrected after the fact (a second give-back is taken
 * again). Personal wallet and team wallet alike. Returns the halalas given back.
 */
export async function refundCharge(ref: string, label?: string): Promise<number> {
  let back = 0;
  const t = await teamReserved(ref);
  if (t && t.held > 0) {
    await adjustTeam(t.seriesId, t.userId, t.held, "refund", ref, label ?? t.label, true);
    back += t.held;
  }
  const r = await reserved(ref);
  if (r && r.held > 0) {
    await adjust(r.userId, r.held, "refund", ref, label ?? r.label, true);
    back += r.held;
    const after = await reserved(ref);
    // given back twice by two calls at once: the extra is taken again
    if (after && after.held < 0) {
      await takeUpTo(r.userId, -after.held, "settle", ref, label ?? r.label);
      back += after.held;
    }
  }
  return back;
}

async function adjustTeam(seriesId: string, userId: string | null, delta: number, reason: string, ref: string, label: string, allowNegative = false) {
  const { data, error } = await db().rpc("adjust_team_coins", {
    p_series: seriesId, p_user: userId, p_delta: delta, p_reason: reason, p_ref: ref, p_label: label, p_allow_negative: allowNegative,
  });
  if (error) throw new UserError("«نقود الفريق الذكي» تحتاج تجهيز قاعدة البيانات أول (ملف 0033).", 503);
  return data as number | null;
}

/** Like takeUpTo, from a team's wallet: never below zero. */
async function takeTeamUpTo(seriesId: string, userId: string | null, coins: number, reason: string, ref: string, label: string) {
  for (let i = 0; i < 3 && coins > 0; i++) {
    if ((await adjustTeam(seriesId, userId, -coins, reason, ref, label)) !== null) return coins;
    coins = Math.min(coins, Math.max(await teamCoinBalance(seriesId), 0));
  }
  return 0;
}

/** The team's balance (0 before anything was put in). */
export async function teamCoinBalance(seriesId: string): Promise<number> {
  const { data } = await db().from("team_coin_wallets").select("balance").eq("series_id", seriesId).maybeSingle();
  return (data?.balance as number | undefined) ?? 0;
}

const SHORT_TEAM = (coins: number) => `رصيد «نقود الفريق الذكي» ما يكفي: هذي العملية تحتاج تقريبًا ${coinStr(coins)}. اطلب من صاحب المسلسل يشحن رصيد الفريق.`;

/** A team series' paid job: holds its estimated coins from the team's wallet (`who` pressed it). */
export async function reserveTeamCoins(seriesId: string, who: { id: string }, jobId: string, estimateUsd: number, label: string, claude: ChargeKind = false) {
  if (!(await coinsRequired())) return;
  // the estimate is held first, like a person's wallet; settleTeamCoins gives back what was not used
  await loadPricing();
  const need = Math.max(priceOf(estimateUsd, claude), 1);
  if ((await adjustTeam(seriesId, who.id, -need, "reserve", jobId, label)) === null) throw new UserError(SHORT_TEAM(need), 402);
}

/** A fixed price in coins taken from the team's wallet (the editor's prices, a «اصنع لي» generation). */
export async function holdTeamCoins(seriesId: string, who: { id: string }, coins: number, ref: string, label: string) {
  if (coins <= 0) return;
  if ((await adjustTeam(seriesId, who.id, -coins, "reserve", ref, label)) === null) throw new UserError(SHORT_TEAM(coins), 402);
}

async function teamReserved(ref: string) {
  const { data, error } = await db().from("team_coin_ledger").select("series_id,user_id,delta,label").eq("ref", ref);
  if (error) return null;
  const rows = (data ?? []) as { series_id: string; user_id: string | null; delta: number; label: string }[];
  return rows.length ? { seriesId: rows[0].series_id, userId: rows[0].user_id, label: rows[0].label, held: -rows.reduce((s, r) => s + r.delta, 0) } : null;
}

async function settleTeamCoins(ref: string, costUsd: number, claude: ChargeKind = false) {
  const r = await teamReserved(ref);
  if (!r || r.held < 0) return r;
  const diff = r.held - priceOf(costUsd, claude);
  if (diff > 0) await adjustTeam(r.seriesId, r.userId, diff, "settle", ref, r.label, true);
  else if (diff < 0) await takeTeamUpTo(r.seriesId, r.userId, -diff, "settle", ref, r.label);
  return r;
}

/** Gives back what the team's wallet holds for this job (failed ones cost nothing). Returns who it was held for. */
export async function refundTeamCoins(ref: string) {
  const r = await teamReserved(ref);
  if (r && r.held > 0) await adjustTeam(r.seriesId, r.userId, r.held, "refund", ref, r.label, true);
  return r;
}

/** The series' owner moves coins from their own «النقود الذكية» into the team's wallet. */
export async function fundTeam(owner: { id: string; email?: string | null }, seriesId: string, coins: number) {
  if (!Number.isInteger(coins) || coins <= 0 || coins > 100000) throw new UserError("اكتب عدد نقود صحيح.", 400);
  const ref = `team-fund:${seriesId}:${crypto.randomUUID()}`;
  // the site's owner (unlimited) fills the team without taking from a balance
  const free = await unlimitedFor(owner.email);
  if (!free) {
    const left = await adjust(owner.id, -coins, "reserve", ref, "تحويل إلى نقود الفريق الذكي");
    if (left === null) throw new UserError(`رصيدك من النقود الذكية ما يكفي لتحويل ${coinStr(coins)}.`, 402);
  }
  try {
    return await adjustTeam(seriesId, owner.id, coins, "fund", ref, "تحويل من صاحب المسلسل", true);
  } catch (e) {
    if (!free) await adjust(owner.id, coins, "refund", ref, "تحويل إلى نقود الفريق الذكي", true);
    throw e;
  }
}

/** The series' owner takes coins back from the team's wallet into their own. */
export async function withdrawTeam(owner: { id: string; email?: string | null }, seriesId: string, coins: number) {
  if (!Number.isInteger(coins) || coins <= 0 || coins > 100000) throw new UserError("اكتب عدد نقود صحيح.", 400);
  const ref = `team-withdraw:${seriesId}:${crypto.randomUUID()}`;
  if ((await adjustTeam(seriesId, owner.id, -coins, "withdraw", ref, "رجعت لمحفظة صاحب المسلسل")) === null) throw new UserError("رصيد الفريق أقل من هذا العدد.", 400);
  if (!(await unlimitedFor(owner.email))) await adjust(owner.id, coins, "refund", ref, "رجوع من نقود الفريق الذكي", true);
}

/** The site's owner adds (or takes back) team coins. */
export const grantTeamCoins = (seriesId: string, amount: number, note: string) => adjustTeam(seriesId, null, amount, "grant", note, note, true);

/**
 * A fixed price in coins (from a price table the owner can edit), taken before an operation that is not a job: the
 * coins are held at once, or the operation is refused clearly. `releaseCoins` gives them back if it fails.
 */
export async function holdCoins(userId: string, coins: number, ref: string, label: string) {
  if (coins <= 0) return;
  const left = await adjust(userId, -coins, "reserve", ref, label);
  if (left === null) {
    const balance = (await coinBalance(userId)) ?? 0;
    throw shortBalance(coins - Math.min(balance, 0), balance, "هالعملية");
  }
}
export async function releaseCoins(userId: string, coins: number, ref: string, label: string) {
  if (coins > 0) await adjust(userId, coins, "refund", ref, label, true);
}

// ───────────── a robot's conversation: Claude's real usage + its profit (40٪; «حيدرا ماكس» 70٪) ─────────────

export interface ClaudeBill {
  /** nothing is charged (the owner, an unlimited account, or coins not required) */
  free: boolean;
  /** halalas charged after `settle` */
  charged: number;
  /** the ledger ref of a paid reply (a free one has none): what «رجّع مبلغ كلود» gives back */
  ref?: string;
  /** after `settle`: the reply's value in halalas — exactly what was taken from a paying wallet, or (a free account:
   * the owner, an unlimited one) what it would have cost at the site's price; a conversation's running total adds these */
  worth: number;
  /** after the reply: takes the real usage (USD) plus the platform's profit — never throws over a short balance */
  settle: (usd: number) => Promise<number>;
  /** the reply failed: what was held for it goes back */
  release: () => Promise<void>;
  /**
   * «الغلط علينا»: the turn failed because of the platform's own account at a provider (see lib/platform-fault): what
   * was held goes back and nothing is taken — the reply's real cost is still written down (it is ours to pay).
   */
  waive: (usd: number) => Promise<void>;
}

/**
 * Before a robot answers: about one reply of this mind is held (a clear refusal when the wallet does not cover it);
 * after it, `settle(usd)` makes the hold the real cost + the profit (the rest back, more only while the wallet has it;
 * never below zero), and `release()` gives it all back when the reply failed. Free for the owner and unlimited accounts.
 * `kind` "max": «حيدرا ماكس» writing a program for the job (its own, higher profit).
 */
export async function claudeMeter(who: { id: string; email?: string | null; owner?: boolean; team?: string | null }, model: ClaudeModel, label: string, kind: "claude" | "max" = "claude"): Promise<ClaudeBill> {
  // free: nothing is taken, but the reply's value at the site's price is written down (code monitoring), and its real cost
  const bill: ClaudeBill = {
    free: true,
    charged: 0,
    worth: 0,
    settle: async (usd: number) => {
      const ref = `claude:${crypto.randomUUID()}`;
      bill.worth = usd > 0 ? claudeHalalas(usd, undefined, kind) : 0;
      await logFree(who.id, ref, label, bill.worth);
      await logCost(who.id, ref, label, usd);
      return 0;
    },
    release: async () => {},
    waive: async (usd: number) => {
      await logCost(who.id, `claude:${crypto.randomUUID()}`, label, usd);
    },
  };
  if (who.owner || (await unlimitedFor(who.email)) || !(await coinsRequired())) return bill;
  await loadPricing();
  const atCost = !who.team && (await atCostFor(who.id, who.email));
  const held = atCost ? priceOf(typicalReplyUsd(model), "claude", true) : claudeHalalas(typicalReplyUsd(model), undefined, kind);
  const ref = `claude:${crypto.randomUUID()}`;
  if (held > 0) {
    const ok = who.team ? (await adjustTeam(who.team, who.id, -held, "reserve", ref, label)) !== null : (await adjust(who.id, -held, "reserve", ref, label)) !== null;
    if (!ok) {
      // a team's wallet is its owner's to fill; a person's own: the page offers to pay what is missing for one reply
      if (who.team) throw new UserError(SHORT_TEAM(held), 402);
      const balance = (await coinBalance(who.id)) ?? 0;
      throw shortBalance(held - balance, balance, "الرد", `رصيدك ما يكفي. الرد مع «${model.name}» يكلف تقريبًا ${coinStr(held)}: اشحن الفرق بس أو اختر باقة، وكمّل المحادثة.`);
    }
  }
  let open = true;
  const back = (coins: number) => (who.team ? adjustTeam(who.team, who.id, coins, "refund", ref, label, true) : adjust(who.id, coins, "refund", ref, label, true));
  const paid: ClaudeBill = {
    free: false,
    ref,
    charged: 0,
    worth: 0,
    settle: async (usd: number) => {
      if (!open) return 0;
      open = false;
      // a code's «بسعر التكلفة»: the real usage with no profit
      const coins = atCost ? priceOf(usd, "claude", true) : claudeHalalas(usd, undefined, kind);
      await logCost(who.id, ref, label, usd);
      let charged = Math.min(coins, held);
      if (held > coins) await back(held - coins);
      else if (coins > held) charged += who.team ? await takeTeamUpTo(who.team, who.id, coins - held, "settle", ref, label) : await takeUpTo(who.id, coins - held, "settle", ref, label);
      paid.charged = charged;
      paid.worth = charged;
      return charged;
    },
    release: async () => {
      if (!open) return;
      open = false;
      if (held > 0) await back(held);
    },
    waive: async (usd: number) => {
      if (!open) return;
      open = false;
      if (held > 0) await back(held);
      await logCost(who.id, ref, label, usd);
    },
  };
  return paid;
}
