// «الاشتراكات» (config/jawad/subscriptions.ts): buying a weekly / monthly plan through our checkout page, what a person has
// running now, and how a generation or a robot's reply goes under it — fast while the day's share lasts, then the free slow
// lane, then the usual price. Purchases are kept in jawad_settings under «subs:<user id>» (no new table). A job under a plan
// carries `inputs.unlimited` like a pass of «لامحدود» ({ pass: "sub:<plan>:<generator>", paid: "sub:<payment>", fast, units,
// cycle: <Riyadh day>, lane }); uses outside the studio's jobs (the film maker, the student, حيدرة كت's hook, the robots'
// replies) are kept with «لامحدود»'s uses. Failed and cancelled jobs never count. Server only.

import { UserError } from "@/lib/api";
import { moyasarEnabled, type Payment } from "@/lib/credits/moyasar";
import { checkoutUrl, formEnabled, formPaymentPaid } from "@/lib/credits/checkout";
import { createAdminClient } from "@/lib/supabase/admin";
import { addUnlimitedExtra, readUnlimitedExtras, settleUnlimitedExtra } from "./unlimited";
import { holdFor, passCovers, type UnlimitedPass } from "@config/jawad/unlimited";
import { FILM_TRIAL_MAX_MS, FILM_TRIAL_PLAN, filmTrialCode, isSubPeriod, nextDayAt, subOfferEnd, subOfferOn, subOfferPaidOk, subPrice, SUB_OFFER, PERIOD_DAYS, PERIOD_LABEL, robotDailyUsd, SUBSCRIPTIONS, subDay, subPass, subPlan, subUnits, type SubPeriod, type SubPlan } from "@config/jawad/subscriptions";
import type { ClaudeModelKey } from "@config/claude-models";

const db = () => createAdminClient();
const keyOf = (userId: string) => `subs:${userId}`;

export interface SubBought {
  plan: string;
  period: SubPeriod;
  start: string;
  end: string;
  paymentId: string;
  /** the film maker's trial: the name and WhatsApp number the person gave before it opened (kept with it, the owner's list) */
  contact?: { name: string; phone: string };
}

export type SubLane = "image" | "video" | "robot";

/** The ticket a job (or a use outside the jobs) is made free with: the shape of «لامحدود»'s, with its lane. */
export interface SubTicket {
  inputs: { pass: string; paid: string; fast: boolean; units: number; cycle: number; holdUntil?: string; lane: SubLane };
  pass: UnlimitedPass;
  holdMs: number;
}

export async function readSubs(userId: string): Promise<SubBought[]> {
  const { data } = await db().from("jawad_settings").select("value").eq("key", keyOf(userId)).maybeSingle();
  const list = (data?.value as { bought?: unknown } | null)?.bought;
  return Array.isArray(list)
    ? list.flatMap((b) => {
        const x = b as Partial<SubBought>;
        if (!(typeof x.plan === "string" && isSubPeriod(x.period) && typeof x.start === "string" && typeof x.end === "string" && typeof x.paymentId === "string")) return [];
        // the film trial is 24 hours from its start, whatever was stored when it was given (a week, before 17 December 2026)
        if (x.plan === FILM_TRIAL_PLAN.key) {
          const cap = Date.parse(x.start) + FILM_TRIAL_MAX_MS;
          if (Date.parse(x.end) > cap) return [{ ...(x as SubBought), end: new Date(cap).toISOString() }];
        }
        return [x as SubBought];
      })
    : [];
}

async function writeSubs(userId: string, bought: SubBought[]) {
  const { error } = await db().from("jawad_settings").upsert({ key: keyOf(userId), value: { bought: bought.slice(-100) }, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw error;
}

const runningNow = (b: SubBought, now = Date.now()) => Date.parse(b.start) <= now && now < Date.parse(b.end);
const paidOf = (b: SubBought) => `sub:${b.paymentId}`;

/** The plans running now (with their plan), the earliest bought first. */
export async function runningSubs(userId: string, now = Date.now()): Promise<{ b: SubBought; plan: SubPlan }[]> {
  return (await readSubs(userId).catch(() => [] as SubBought[]))
    .filter((b) => runningNow(b, now))
    .flatMap((b) => {
      const plan = subPlan(b.plan);
      return plan ? [{ b, plan }] : [];
    });
}

/** A plan that works only in one part of the site (the carousel plan: «صانع المحتوى») covers a use only from there. */
const inScope = (plan: SubPlan, scope?: string) => !plan.only || plan.only === scope;

interface Use {
  lane: SubLane;
  fast: boolean;
  units: number;
  side?: boolean;
}

/** Today's uses of one purchase (a plan with ONE share, `once`: all its uses): its jobs (not failed or cancelled) and its uses outside the jobs. */
async function usesToday(userId: string, b: SubBought, day: number, once = false): Promise<Use[]> {
  const paid = paidOf(b);
  const [{ data }, extras] = await Promise.all([
    db().from("jawad_jobs").select("inputs").eq("user_id", userId).eq("inputs->unlimited->>paid", paid).not("status", "in", "(failed,cancelled)"),
    readUnlimitedExtras(userId).catch(() => []),
  ]);
  const jobs = ((data ?? []) as { inputs: { unlimited?: { cycle?: number; fast?: boolean; units?: number; lane?: SubLane } } }[]).map((j) => j.inputs.unlimited ?? {});
  const outside = extras.filter((x) => x.paid === paid);
  return [...jobs, ...outside]
    .filter((u) => (once || u.cycle === day) && (u.lane === "image" || u.lane === "video" || u.lane === "robot"))
    .map((u) => ({ lane: u.lane as SubLane, fast: !!u.fast, units: Number(u.units) || 0, side: "side" in u && !!u.side }));
}

const sum = (uses: Use[], lane: SubLane, fast: boolean) => uses.filter((u) => u.lane === lane && u.fast === fast).reduce((n, u) => n + u.units, 0);
const count = (uses: Use[], lane: SubLane, fast: boolean) => uses.filter((u) => u.lane === lane && u.fast === fast).length;

/** What is left of a plan's replies today, as a part of its share (1 = all of it): by number for an `exact` plan, else by real usage. */
function repliesPart(r: NonNullable<SubPlan["robots"]>, uses: Use[]): number {
  // (real usage is kept in millionths of a dollar)
  const [all, used] = r.exact ? [r.replies, uses.filter((u) => u.lane === "robot" && u.fast && !u.side).length] : [robotDailyUsd(r) * 1e6, sum(uses, "robot", true)];
  return Math.max(0, all - used) / all;
}

/** What a plan does with a generator: its lane, and whether it is on the fast and the slow side. */
function laneOf(plan: SubPlan, generatorId: string): { lane: "image" | "video"; fast: boolean; slow: boolean } | null {
  if (plan.images?.generators.includes(generatorId)) return { lane: "image", fast: true, slow: true };
  if (plan.video) {
    const fast = plan.video.fast.includes(generatorId);
    const slow = plan.video.slow.includes(generatorId);
    if (fast || slow) return { lane: "video", fast, slow };
  }
  return null;
}
const dailyOf = (plan: SubPlan, lane: "image" | "video") => (lane === "image" ? plan.images?.daily ?? 0 : plan.video?.daily ?? 0);

/**
 * Is this generation under a running plan, and how does it go? Fast while today's share covers the whole of it (any plan
 * with share left first), else the free slow lane (as large as the share; the n-th slow one of the day waits holdFor(n)).
 * Null when no plan covers it, or today's share and slow lane are both used (then it is paid as usual).
 */
export async function subTicket(userId: string, generatorId: string, settings: Record<string, unknown>, now = Date.now(), scope?: string): Promise<SubTicket | null> {
  const subs = (await runningSubs(userId, now)).filter((s) => inScope(s.plan, scope));
  if (!subs.length) return null;
  const day = subDay(now);
  const fits = subs.flatMap(({ b, plan }) => {
    const l = laneOf(plan, generatorId);
    const pass = subPass(`sub:${plan.key}:${generatorId}`);
    return l && pass && passCovers(pass, generatorId, settings) ? [{ b, plan, l, pass }] : [];
  });
  if (!fits.length) return null;
  const withUses = await Promise.all(fits.map(async (f) => ({ ...f, uses: await usesToday(userId, f.b, day, f.plan.once) })));
  for (const f of withUses) {
    const units = subUnits(f.plan, f.l.lane, settings);
    if (f.l.fast && sum(f.uses, f.l.lane, true) + units <= dailyOf(f.plan, f.l.lane)) {
      return { inputs: { pass: f.pass.key, paid: paidOf(f.b), fast: true, units, cycle: day, lane: f.l.lane }, pass: f.pass, holdMs: 0 };
    }
  }
  for (const f of withUses) {
    const units = subUnits(f.plan, f.l.lane, settings);
    if (f.l.slow && !f.plan.once && sum(f.uses, f.l.lane, false) + units <= dailyOf(f.plan, f.l.lane)) {
      const holdMs = holdFor(f.l.lane, count(f.uses, f.l.lane, false));
      return { inputs: { pass: f.pass.key, paid: paidOf(f.b), fast: false, units, cycle: day, holdUntil: new Date(now + holdMs).toISOString(), lane: f.l.lane }, pass: f.pass, holdMs };
    }
  }
  return null;
}

/**
 * A plan's settings for a request just outside them (a picture at high quality, a 720p video): the plan's own, so it is
 * free wherever the person makes it — what «لامحدود» does for its passes. Null when none fits.
 */
export async function subFit(userId: string, generatorId: string, settings: Record<string, unknown>, now = Date.now(), scope?: string): Promise<Record<string, string> | null> {
  for (const { plan } of (await runningSubs(userId, now)).filter((s) => inScope(s.plan, scope))) {
    const l = laneOf(plan, generatorId);
    const pass = subPass(`sub:${plan.key}:${generatorId}`);
    if (!l || !pass) continue;
    if (passCovers(pass, generatorId, settings)) return null;
    const patch: Record<string, string> = l.lane === "image" ? { quality: "medium", resolution: "std" } : { resolution: "480p" };
    if (passCovers(pass, generatorId, { ...settings, ...patch })) return patch;
  }
  return null;
}

// ───────── Claude's robots ─────────

export interface RobotSub {
  mode: "fast" | "slow";
  paid: string;
  day: number;
}

/**
 * A robot's reply under a plan: fast while today's share (real usage, or the number of replies) lasts, on the plan's minds; after it, the free slow lane
 * with «الخفيف» (SUBSCRIPTIONS.robotSlowReplies a day) — the caller then answers with «الخفيف». A mind the plan does not take
 * («الأصيل» on a «الرشيق» plan) is paid as usual. Null when no plan covers it.
 */
export async function robotSub(userId: string, model: ClaudeModelKey, now = Date.now(), scope?: string): Promise<RobotSub | null> {
  const subs = (await runningSubs(userId, now)).filter((s) => s.plan.robots && inScope(s.plan, scope));
  if (!subs.length) return null;
  const day = subDay(now);
  const withUses = await Promise.all(subs.map(async (s) => ({ ...s, uses: await usesToday(userId, s.b, day, s.plan.once) })));
  for (const s of withUses) {
    const r = s.plan.robots!;
    if (r.models.includes(model) && repliesPart(r, s.uses) > 0) return { mode: "fast", paid: paidOf(s.b), day };
  }
  for (const s of withUses) {
    const r = s.plan.robots!;
    if (!s.plan.once && (r.models.includes(model) || model === "haiku") && count(s.uses, "robot", false) < SUBSCRIPTIONS.robotSlowReplies) return { mode: "slow", paid: paidOf(s.b), day };
  }
  return null;
}

/** A reply's usage in the share's units: millionths of a dollar. */
const robotUnits = (usd: number) => Math.max(1, Math.round(usd * 1e6));

/** Counts a robot's reply made under a plan (its real usage on the fast side; one reply on the slow side). `side`: a small step around a reply, not one of an `exact` plan's replies. */
export async function recordRobotUse(userId: string, s: RobotSub, usd: number, ref: string, side = false) {
  await addUnlimitedExtra(userId, { paid: s.paid, cycle: s.day, units: s.mode === "fast" ? robotUnits(usd) : 1, fast: s.mode === "fast", at: new Date().toISOString(), ref, lane: "robot", ...(side ? { side } : {}) }).catch((e) => console.error("sub robot use", userId, e));
}

/**
 * The film maker counts a reply at its estimate when it starts (the most it may cost: the director's is a whole dollar), so
 * when it is done its REAL usage takes that place — else a day's «about 20 replies» ends after three. Nothing to do when
 * the reply was not under a plan.
 */
export async function settleRobotUse(userId: string, usd: number, ref: string) {
  await settleUnlimitedExtra(userId, ref, robotUnits(usd)).catch((e) => console.error("sub robot settle", userId, e));
}

// ───────── what the person has now ─────────

export interface SubToday {
  plan: string;
  name: string;
  period: SubPeriod;
  start: string;
  end: string;
  /** running now (not a renewal waiting to start) */
  live: boolean;
  /** whole days left until it ends */
  daysLeft: number;
  /** ends within the reminder's time and no later purchase of the same plan follows it */
  endsSoon: boolean;
  images?: { fastLeft: number; daily: number; slowLeft: number };
  video?: { fastLeft: number; daily: number; slowLeft: number };
  robots?: { repliesLeft: number; replies: number; /** the replies are counted by number: said without «حوالي» */ exact?: boolean; slowLeft: number; per: ClaudeModelKey; /** the minds its replies are free on (and «الخفيف» for free after the share) */ models: ClaudeModelKey[] };
  /** works only in this part of the site (the carousel plan: «صانع المحتوى») */
  only?: SubPlan["only"];
  /** a one-time plan given, not sold (the film maker's trial by code): one share for its whole time, no renewal, no slow lane */
  once?: boolean;
  /** the next day's share starts */
  refill: string;
}

/** Every plan the person has running now (or bought to start later), with today's share left. */
export async function subsToday(userId: string, now = Date.now()): Promise<SubToday[]> {
  const all = await readSubs(userId).catch(() => [] as SubBought[]);
  const day = subDay(now);
  const out: SubToday[] = [];
  for (const b of all.filter((x) => Date.parse(x.end) > now)) {
    const plan = subPlan(b.plan);
    if (!plan) continue;
    const live = runningNow(b, now);
    const uses = live ? await usesToday(userId, b, day, plan.once) : [];
    const later = all.some((x) => x !== b && x.plan === b.plan && Date.parse(x.start) >= Date.parse(b.end) - 60_000);
    const lane = (l: "image" | "video") => {
      const daily = dailyOf(plan, l);
      return { fastLeft: Math.max(0, daily - sum(uses, l, true)), daily, slowLeft: plan.once ? 0 : Math.max(0, daily - sum(uses, l, false)) };
    };
    const r = plan.robots;
    out.push({
      plan: plan.key,
      name: plan.name,
      period: b.period,
      start: b.start,
      end: b.end,
      live,
      daysLeft: Math.max(0, Math.ceil((Date.parse(b.end) - now) / 86_400_000)),
      endsSoon: live && Date.parse(b.end) - now < SUBSCRIPTIONS.remindMs && !later,
      ...(plan.images ? { images: lane("image") } : {}),
      ...(plan.video ? { video: lane("video") } : {}),
      ...(r ? { robots: { repliesLeft: r.exact ? Math.round(repliesPart(r, uses) * r.replies) : Math.floor(repliesPart(r, uses) * r.replies), replies: r.replies, ...(r.exact ? { exact: true } : {}), slowLeft: plan.once ? 0 : Math.max(0, SUBSCRIPTIONS.robotSlowReplies - count(uses, "robot", false)), per: r.per, models: r.models } } : {}),
      ...(plan.only ? { only: plan.only } : {}),
      ...(plan.once ? { once: true } : {}),
      refill: new Date(nextDayAt(now)).toISOString(),
    });
  }
  return out;
}

// ───────── buying ─────────

/** A 4th part «o» marks a purchase made at the offer's price («مب عرض واحد عرضين!!»): the payment must then be that price, made inside the offer. */
const refOf = (userId: string, plan: string, period: SubPeriod, offer = false) => `${userId}|${plan}|${period}${offer ? "|o" : ""}`;

/** Starts a purchase: our checkout page for this plan's price, tied to this account. */
export async function startSubscription(user: { id: string }, origin: string, planKey: unknown, periodRaw: unknown): Promise<{ url: string }> {
  const plan = subPlan(String(planKey ?? ""));
  if (!plan || plan.hidden) throw new UserError("اختر الباقة من جديد.", 400);
  if (!isSubPeriod(periodRaw)) throw new UserError("اختر أسبوعي أو شهري.", 400);
  if (!moyasarEnabled() || !formEnabled()) throw new UserError("الدفع بالبطاقة غير متاح الحين، تواصل معنا.", 503);
  const now = Date.now();
  const offer = subOfferOn(now);
  const price = subPrice(plan, periodRaw, now);
  const sar = price.halalas / 100;
  const description = `اشتراك ${PERIOD_LABEL[periodRaw]} · ${plan.name} (${sar} SAR${offer ? ` · خصم ${SUB_OFFER.percent}٪` : ""})`;
  // at the offer's price the ticket ends with the offer, so the discount can never be paid after it is over
  const ttl = offer ? Math.min(24 * 3600_000, subOfferEnd() - now) : undefined;
  return { url: checkoutUrl(origin, { k: "sub", ref: refOf(user.id, plan.key, periodRaw, offer), a: price.halalas, d: description, back: SUBSCRIPTIONS.path }, ttl) };
}

/**
 * A payment READ from Moyasar by the caller: paid, for this plan's price, made for this ref → the plan starts (once per
 * payment). A renewal of a plan still running starts where it ends, so no day is lost.
 */
export async function settleSubPayment(ref: string, p: Payment): Promise<{ paid: boolean }> {
  const [userId, planKey, period, flag] = ref.split("|");
  const plan = subPlan(planKey ?? "");
  if (!/^[0-9a-f-]{36}$/i.test(userId ?? "") || !plan || plan.hidden || !isSubPeriod(period)) return { paid: false };
  // the plan's price, or — for a payment made at the offer's price — that price paid inside the offer (Moyasar's own clock)
  const full = plan.price[period] * 100;
  const rightAmount = flag === "o" ? subOfferPaidOk(plan, period, p.amount, p.createdMs ?? NaN) : p.amount === full;
  if (!rightAmount || !formPaymentPaid(p, "sub", ref, p.amount)) return { paid: false };
  const bought = await readSubs(userId);
  if (!bought.some((b) => b.paymentId === p.id)) {
    const now = Date.now();
    const after = bought.filter((b) => b.plan === plan.key && Date.parse(b.end) > now).map((b) => Date.parse(b.end));
    const start = Math.max(now, ...after);
    await writeSubs(userId, [...bought, { plan: plan.key, period, start: new Date(start).toISOString(), end: new Date(start + PERIOD_DAYS[period] * 86_400_000).toISOString(), paymentId: p.id }]);
  }
  return { paid: true };
}

/** The owner: everyone with a plan, what they bought and today's use (for the dashboard). */
export async function subscribersNow(now = Date.now()): Promise<{ userId: string; subs: SubToday[] }[]> {
  const { data } = await db().from("jawad_settings").select("key").like("key", "subs:%");
  const out: { userId: string; subs: SubToday[] }[] = [];
  for (const r of data ?? []) {
    const userId = String(r.key).slice("subs:".length);
    const subs = await subsToday(userId, now).catch(() => []);
    if (subs.length) out.push({ userId, subs });
  }
  return out;
}

/** The owner: every plan that already ended (the record stays), newest end first, with the trial's contact when it has one. */
export async function pastSubscriptions(now = Date.now()): Promise<{ userId: string; plan: string; name: string; period: SubPeriod; start: string; end: string; contact?: { name: string; phone: string } }[]> {
  const { data } = await db().from("jawad_settings").select("key").like("key", "subs:%");
  const out: Awaited<ReturnType<typeof pastSubscriptions>> = [];
  for (const r of data ?? []) {
    const userId = String(r.key).slice("subs:".length);
    for (const b of await readSubs(userId).catch(() => [] as SubBought[])) {
      if (Date.parse(b.end) > now) continue;
      out.push({ userId, plan: b.plan, name: subPlan(b.plan)?.name ?? b.plan, period: b.period, start: b.start, end: b.end, ...(b.contact ? { contact: b.contact } : {}) });
    }
  }
  return out.sort((x, y) => Date.parse(y.end) - Date.parse(x.end));
}

// ───────── «تجربة صانع الأفلام» by a code («ali14») ─────────

/**
 * Enters a trial code: the hidden one-time film plan starts now for the code's days. Once per account (entering it again,
 * or another trial code, gives nothing new). Returns what it gives, in plain words.
 */
export async function redeemFilmTrial(userId: string, codeRaw: unknown, contact?: { name: string; phone: string }, now = Date.now()): Promise<{ end: string; lines: string[]; code: string; seat: number; cap: number }> {
  const code = filmTrialCode(codeRaw);
  if (!code) throw new UserError("الكود غير صحيح.", 403);
  const bought = await readSubs(userId);
  if (bought.some((b) => b.plan === FILM_TRIAL_PLAN.key)) throw new UserError("استخدمت التجربة المجانية من قبل في حسابك.", 409);
  // the code's seats for today: past its cap it waits for tomorrow
  const seats = await takeTrialSeat(code.code, code.dailyCap, now);
  if (!seats) throw new UserError("خلصت محاولات اليوم المجانية لهذا الكود. جرّب بكرة إن شاء الله.", 429);
  const end = new Date(now + Math.min(code.hours * 3_600_000, FILM_TRIAL_MAX_MS)).toISOString();
  await writeSubs(userId, [...bought, { plan: FILM_TRIAL_PLAN.key, period: "week", start: new Date(now).toISOString(), end, paymentId: `code:${code.code}:${userId}`, ...(contact ? { contact } : {}) }]);
  return {
    end,
    code: code.code,
    seat: seats,
    cap: code.dailyCap,
    lines: [
      "انفتحت لك محاولة كاملة مجانية في صانع الأفلام 🎬",
      "الكتابة كلها (سجاد، السيناريست، صانع الشيت، المخرج) مع «الرشيق».",
      "صور الشيتات مجانية.",
      "٣٠ ثانية فيديو Wan 3.0 بدقة 480p، توزعها على اللقطات مثل ما تبي.",
      `مدتها ${code.hours} ساعة من الحين. وبعد ما تخلص، أي شي زيادة ينخصم من محفظتك.`,
    ],
  };
}

/**
 * One of a trial code's seats for today (Riyadh day): the count is kept in jawad_settings («film-trial-day:<code>:<day>»).
 * Returns the seat's number, or 0 when today's are all taken.
 */
async function takeTrialSeat(code: string, cap: number, now = Date.now()): Promise<number> {
  const key = `film-trial-day:${code}:${new Date(now + 3 * 3600_000).toISOString().slice(0, 10)}`;
  const { data } = await db().from("jawad_settings").select("value").eq("key", key).maybeSingle();
  const n = Number((data?.value as { n?: unknown } | null)?.n) || 0;
  if (n >= cap) return 0;
  const { error } = await db().from("jawad_settings").upsert({ key, value: { n: n + 1 }, updated_at: new Date(now).toISOString() });
  if (error) throw error;
  return n + 1;
}

/** The film maker's free trial for this person: running now (with what is left), or already used and over, or never taken. */
export async function filmTrialState(userId: string, now = Date.now()): Promise<{ running: SubToday | null; used: boolean }> {
  const taken = (await readSubs(userId).catch(() => [] as SubBought[])).some((b) => b.plan === FILM_TRIAL_PLAN.key);
  if (!taken) return { running: null, used: false };
  const running = (await subsToday(userId, now).catch(() => [] as SubToday[])).find((x) => x.plan === FILM_TRIAL_PLAN.key && x.live) ?? null;
  return { running, used: !running };
}

/** Whether this person's film trial runs now (the film maker then serves its minds under «الرشيق»). */
export async function filmTrialRunning(userId: string, now = Date.now()): Promise<boolean> {
  return (await runningSubs(userId, now)).some((s) => s.plan.key === FILM_TRIAL_PLAN.key);
}

