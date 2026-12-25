// «ادعُ واربح» (the owner, 25 December 2026): every signed-in person has a link (…/jawad-ai?ref=<username>); when someone new joins
// through it and pays by card, a share of what they paid lands in the inviter's wallet as BALANCE, never as cash. The owner's switch,
// percent and window are in /admin/share. Pure (pages, the proxy, the server and the tests share it).

import { cleanUsername, USERNAME_RE } from "@/lib/username-rules";

export interface ReferralSettings {
  on: boolean;
  /** the inviter's share of each payment, in percent (whole, 0–50) */
  percent: number;
  /** for how many days after the new account was made its payments count */
  windowDays: number;
}

export const REFERRAL = {
  path: "/jawad-ai/invite",
  name: "ادعُ واربح",
  /** the visitor's cookie: whose link brought them, kept 30 days */
  cookie: "jw_ref",
  cookieDays: 30,
  /** an account older than this is not a new one */
  newAccountDays: 7,
  maxPercent: 50,
  maxWindowDays: 365,
  defaults: { on: true, percent: 20, windowDays: 90 } as ReferralSettings,
} as const;

const DAY = 86400_000;

const whole = (v: unknown, min: number, max: number, fallback: number) => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? Math.min(max, Math.max(min, Math.round(n))) : fallback;
};

/** The saved settings, checked; anything missing or odd takes the default. */
export function readReferralSettings(raw: unknown): ReferralSettings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = REFERRAL.defaults;
  return {
    on: typeof v.on === "boolean" ? v.on : d.on,
    percent: whole(v.percent, 0, REFERRAL.maxPercent, d.percent),
    windowDays: whole(v.windowDays, 1, REFERRAL.maxWindowDays, d.windowDays),
  };
}

/** The username a `?ref=` carries, in its stored form, or "" when it can't be one («ref=instagram.com» and the like). */
export function refName(raw: unknown): string {
  if (typeof raw !== "string" || !raw || raw.length > 60) return "";
  const name = cleanUsername(raw);
  return USERNAME_RE.test(name) ? name : "";
}

export const inviteLink = (site: string, username: string) => `${site}/jawad-ai?ref=${encodeURIComponent(username)}`;

/** The inviter's share in halalas: rounded DOWN to a whole halala (never more than the percent). */
export const commissionOf = (amountHalalas: number, percent: number) => (amountHalalas > 0 && percent > 0 ? Math.floor((Math.round(amountHalalas) * percent) / 100) : 0);

/** Is this account new enough to be given an inviter? */
export const isNewAccount = (createdAt: string, now = Date.now()) => {
  const t = Date.parse(createdAt);
  return Number.isFinite(t) && now - t <= REFERRAL.newAccountDays * DAY;
};

/** May `referrerId` be this account's inviter? Never oneself, and never someone this very account invited (two accounts inviting each other). */
export const mayRefer = (userId: string, referrerId: string | null | undefined, referrersOwnInviter: string | null = null) => !!referrerId && referrerId !== userId && referrersOwnInviter !== userId;

/** Does a payment count: made after the inviter was saved, and within the window from the day the account was made. */
export function inReferralWindow(paidMs: number, join: { at: string; joinedAt: string }, windowDays: number): boolean {
  const saved = Date.parse(join.at);
  const joined = Date.parse(join.joinedAt);
  return Number.isFinite(paidMs) && Number.isFinite(saved) && Number.isFinite(joined) && paidMs >= saved && paidMs <= joined + windowDays * DAY;
}

// the rows in jawad_settings: the key is unique, so an account has one inviter and a payment gives one commission
export const REF_SETTINGS_KEY = "referral";
export const REF_JOIN = "refby:";
export const REF_PAY = "refpay:";
export const joinKey = (userId: string) => `${REF_JOIN}${userId}`;
export const payKey = (paymentId: string) => `${REF_PAY}${paymentId}`;

export interface Join {
  /** the inviter's account */
  by: string;
  /** when the inviter was saved */
  at: string;
  /** when the new account was made */
  joinedAt: string;
}
export interface Commission {
  by: string;
  /** who paid */
  user: string;
  kind: string;
  /** what was paid, halalas */
  amount: number;
  /** what the inviter gets, halalas */
  halalas: number;
  /** false until the balance is really in the wallet */
  done: boolean;
}

export interface ReferrerRow {
  by: string;
  joined: number;
  paid: number;
  earned: number;
}

/** The inviters with their numbers: who joined, how many of them paid, and what was earned (most earned first). */
export function referrerRows(joins: readonly Pick<Join, "by">[], pays: readonly Commission[]): ReferrerRow[] {
  const rows = new Map<string, ReferrerRow & { who: Set<string> }>();
  const of = (by: string) => {
    let r = rows.get(by);
    if (!r) rows.set(by, (r = { by, joined: 0, paid: 0, earned: 0, who: new Set() }));
    return r;
  };
  for (const j of joins) of(j.by).joined++;
  for (const p of pays) {
    const r = of(p.by);
    r.who.add(p.user);
    if (p.done) r.earned += p.halalas;
  }
  return [...rows.values()].map(({ who, ...r }) => ({ ...r, paid: who.size })).sort((a, b) => b.earned - a.earned || b.joined - a.joined);
}
