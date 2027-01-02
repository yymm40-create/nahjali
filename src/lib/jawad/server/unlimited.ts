// «لامحدود · UNLIMITED» (config/jawad/unlimited.ts): buying a pass through our checkout page (Moyasar's form), what a person
// has now, and how a job under a pass goes: free, fast while the cycle's balance lasts, then held before it is sent. Server only.
// Purchases are kept in jawad_settings under «unlimited:<user id>» (no new table). Jobs under a pass carry `inputs.unlimited`
// ({ pass, fast, units, cycle, holdUntil? }); the fast balance and the waits are counted from those jobs (failed / cancelled
// ones never count).

import { subFit, subsToday, subTicket } from "./subscriptions";
import { subPassKeys, subPlan } from "@config/jawad/subscriptions";
import { UserError } from "@/lib/api";
import { halalas, moyasarEnabled, type Payment } from "@/lib/credits/moyasar";
import { checkoutUrl, formEnabled, formPaymentPaid } from "@/lib/credits/checkout";
import { createAdminClient } from "@/lib/supabase/admin";
import { coinBalance } from "@/lib/coins";
import {
  UNLIMITED,
  UNLIMITED_PASSES,
  cycleFast,
  cycleLimit,
  fastUnits,
  hoursLabel,
  isUnlimitedHours,
  passScale,
  holdFor,
  passCovers,
  passPrice,
  unlimitedPass,
  type UnlimitedHours,
  type UnlimitedPass,
} from "@config/jawad/unlimited";

const db = () => createAdminClient();
const keyOf = (userId: string) => `unlimited:${userId}`;
const H = 3600_000;

export interface Bought {
  pass: string;
  hours: UnlimitedHours;
  paidAt: string;
  paymentId: string;
  /** minutes the owner added on top (a goodwill extension); they never start a new fast balance */
  bonusMin?: number;
  /**
   * Times the owner opened the pass again after it ended (e.g. hours lost to a provider outage that was ours): inside one
   * the pass runs on its last cycle — what was left of the fast balance, then slow — never a new fast balance.
   */
  windows?: PassWindow[];
  /**
   * A pass the owner GAVE (no payment): its real length in hours. `hours` stays 12 (a gift is on its first cycle: a fast
   * balance, then slow, like any pass) and `paymentId` starts with «gift:». It is never counted as an income.
   */
  gift?: { hours: number };
  /** a gift with no slow lane (the annual plan's «أنمي سريع»): past each cycle's fast balance it is paid as usual */
  noSlow?: boolean;
}

export interface PassWindow {
  from: string;
  to: string;
}

async function readBought(userId: string): Promise<Bought[]> {
  const { data } = await db().from("jawad_settings").select("value").eq("key", keyOf(userId)).maybeSingle();
  const list = (data?.value as { bought?: unknown } | null)?.bought;
  return Array.isArray(list)
    ? list.flatMap((b) => {
        const x = b as Partial<Bought>;
        return typeof x.pass === "string" && isUnlimitedHours(x.hours) && typeof x.paidAt === "string" && typeof x.paymentId === "string" ? [x as Bought] : [];
      })
    : [];
}

/** A use made outside the studio's jobs (the film maker, the student, the editor's hook): kept next to the purchases. */
export interface ExtraUse {
  paid: string;
  cycle: number;
  units: number;
  fast: boolean;
  at: string;
  ref: string;
  /** a weekly / monthly plan's use (lib/jawad/server/subscriptions): its pictures, video seconds, or a robot's reply */
  lane?: "image" | "video" | "robot";
  /** a small step the platform does around a robot's reply: never one of a plan's counted replies */
  side?: boolean;
}

async function readExtras(userId: string): Promise<ExtraUse[]> {
  const { data } = await db().from("jawad_settings").select("value").eq("key", keyOf(userId)).maybeSingle();
  const list = (data?.value as { extra?: unknown } | null)?.extra;
  return Array.isArray(list) ? (list as ExtraUse[]).filter((x) => x && typeof x.paid === "string") : [];
}

/** The uses outside the studio's jobs, «لامحدود»'s and the plans' (lib/jawad/server/subscriptions). */
export const readUnlimitedExtras = (userId: string) => readExtras(userId);

/** Keeps one use outside the studio's jobs (once per ref). */
export async function addUnlimitedExtra(userId: string, e: ExtraUse) {
  const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
  if (extras.some((x) => x.ref === e.ref)) return;
  await writeBought(userId, bought, [...extras, { ...e, ref: e.ref.slice(0, 120) }]);
}

async function writeBought(userId: string, bought: Bought[], extra?: ExtraUse[]) {
  const keep = extra ?? (await readExtras(userId));
  const { error } = await db().from("jawad_settings").upsert({ key: keyOf(userId), value: { bought: bought.slice(-50), extra: keep.slice(-500) }, updated_at: new Date().toISOString(), updated_by: userId });
  if (error) throw error;
}

const baseEnd = (b: Bought) => Date.parse(b.paidAt) + (b.gift ? Math.max(0, Number(b.gift.hours) || 0) : b.hours) * H + Math.max(0, Number(b.bonusMin) || 0) * 60_000;
const windowsOf = (b: Bought) => (Array.isArray(b.windows) ? b.windows : []).filter((w) => Number.isFinite(Date.parse(w?.from)) && Number.isFinite(Date.parse(w?.to)));
const windowAt = (b: Bought, now: number) => windowsOf(b).find((w) => Date.parse(w.from) <= now && now < Date.parse(w.to));
/** The pass's own time and every window the owner opened after it: [start, end) each. */
const spansOf = (b: Bought) => [[Date.parse(b.paidAt), baseEnd(b)] as const, ...windowsOf(b).map((w) => [Date.parse(w.from), Date.parse(w.to)] as const)];
const running = (b: Bought, now = Date.now()) => now < baseEnd(b) || !!windowAt(b, now);
/** When it stops: the window it is in now, else its own end (or, once that passed, the last window's). */
const endOf = (b: Bought, now = Date.now()) => {
  const w = windowAt(b, now);
  if (w) return Date.parse(w.to);
  return Math.max(baseEnd(b), ...windowsOf(b).map((x) => Date.parse(x.to)));
};
/** For the tests: whether a purchase runs at a moment, until when, and its cycle then. */
export const passTimes = (b: Bought, now: number) => ({ running: running(b, now), until: endOf(b, now), cycle: cycleOf(b, now) });

/**
 * One cycle's fast balance of a purchase. A pass the owner GAVE on top of one still running, for the same generator and quality,
 * never starts a new fast balance (the owner, 27 December 2026: «لاتعيد السريع»): what was used of the first one's counts, and
 * the gift goes on slow and free. Everything else has its own.
 */
export function fastCapOf(b: Bought, all: Bought[]): number {
  const pass = unlimitedPass(b.pass);
  if (!pass) return 0;
  const start = Date.parse(b.paidAt);
  const onTop =
    !!b.gift &&
    !b.noSlow &&
    all.some((o) => {
      const p = o.paymentId === b.paymentId ? null : unlimitedPass(o.pass);
      return !!p && p.generatorId === pass.generatorId && JSON.stringify(p.match) === JSON.stringify(pass.match) && Date.parse(o.paidAt) < start && running(o, start);
    });
  return onTop ? 0 : cycleFast(pass.kind, b.hours, passScale(pass));
}

/** The ref on the payment: account, pass and hours (checked again when it is settled). */
const refOf = (userId: string, pass: string, hours: UnlimitedHours) => `${userId}|${pass}|${hours}`;

/** Starts a purchase: our checkout page for this pass's price, tied to this account. */
export async function startUnlimited(user: { id: string }, origin: string, passKey: unknown, hoursRaw: unknown): Promise<{ url: string }> {
  const pass = unlimitedPass(String(passKey ?? ""), true);
  if (!pass) throw new UserError("اختر المولّد من جديد.", 400);
  const hours = Number(hoursRaw);
  const price = isUnlimitedHours(hours) ? passPrice(pass, hours) : null;
  if (!isUnlimitedHours(hours) || price == null) throw new UserError("اختر المدة من جديد.", 400);
  if (!moyasarEnabled() || !formEnabled()) throw new UserError("الدفع بالبطاقة غير متاح الحين، تواصل معنا.", 503);
  if ((await readBought(user.id)).some((b) => b.pass === pass.key && running(b))) throw new UserError("عندك هذا اللامحدود شغّال الحين.", 409);
  const description = `لامحدود ${hoursLabel(hours)} · ${pass.name}${pass.quality ? ` ${pass.quality}` : ""} (${price} SAR)`;
  return { url: checkoutUrl(origin, { k: "unlim", ref: refOf(user.id, pass.key, hours), a: halalas(price), d: description, back: `${UNLIMITED.path}/${pass.kind === "video" ? "video" : "images"}` }) };
}

/** A payment READ from Moyasar by the caller: paid, for this pass's price, made for this ref → the pass starts (once per payment). */
export async function settleUnlimitedPayment(ref: string, p: Payment): Promise<{ paid: boolean; kind: "video" | "image" | null }> {
  const [userId, passKey, h] = ref.split("|");
  const pass = unlimitedPass(passKey ?? "");
  // (a payment made before the longer passes was for 24 or 12 hours)
  const hours: UnlimitedHours = isUnlimitedHours(Number(h)) ? (Number(h) as UnlimitedHours) : 24;
  const price = pass ? passPrice(pass, hours) : null;
  if (!/^[0-9a-f-]{36}$/i.test(userId ?? "") || !pass || price == null) return { paid: false, kind: null };
  if (!formPaymentPaid(p, "unlim", ref, halalas(price))) return { paid: false, kind: pass.kind };
  const bought = await readBought(userId);
  if (!bought.some((b) => b.paymentId === p.id)) await writeBought(userId, [...bought, { pass: pass.key, hours, paidAt: new Date().toISOString(), paymentId: p.id }]);
  return { paid: true, kind: pass.kind };
}

interface PassJob {
  inputs: { unlimited?: { pass?: string; fast?: boolean; units?: number; cycle?: number; holdUntil?: string }; settings?: Record<string, unknown> };
}

/** The jobs made under this purchase (not failed or cancelled), with its uses outside the studio's jobs. */
async function jobsOf(userId: string, b: Bought): Promise<PassJob[]> {
  const [{ data }, extras] = await Promise.all([
    db().from("jawad_jobs").select("inputs").eq("user_id", userId).eq("inputs->unlimited->>paid", b.paidAt).not("status", "in", "(failed,cancelled)"),
    readExtras(userId).catch(() => [] as ExtraUse[]),
  ]);
  return [...((data ?? []) as PassJob[]), ...extras.filter((x) => x.paid === b.paidAt).map((x) => ({ inputs: { unlimited: { pass: "", fast: x.fast, units: x.units, cycle: x.cycle } } }))];
}

/**
 * «لامحدود» outside the studio's jobs (the film maker's videos and pictures, the student's illustrations, «حيدرة كت»'s hook): a running
 * pass makes them FREE, fast or slow, and the use is counted at once (next to the purchases). While the fast balance covers it, it
 * goes at once; after it, `slow: "hold"` (the film maker's videos) gives the wait it must take before it is sent, and `slow: "free"`
 * (cheap pictures that cannot wait) lets it go at once. { free: false } = no pass covers it (paid as usual).
 */
export async function takeUnlimited(userId: string, generatorId: string, settings: Record<string, unknown>, ref: string, slow: "hold" | "free" = "free", now = Date.now(), scope?: string): Promise<{ free: boolean; holdMs: number }> {
  try {
    const t = await unlimitedTicket(userId, generatorId, settings, now, scope);
    if (!t) return { free: false, holdMs: 0 };
    const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
    if (extras.some((x) => x.ref === ref)) return { free: true, holdMs: 0 };
    await writeBought(userId, bought, [...extras, { paid: t.inputs.paid, cycle: t.inputs.cycle, units: t.inputs.units, fast: t.inputs.fast, at: new Date(now).toISOString(), ref: ref.slice(0, 120), ...(t.inputs.lane ? { lane: t.inputs.lane } : {}) }]);
    return { free: true, holdMs: t.inputs.fast || slow === "free" ? 0 : t.holdMs };
  } catch (e) {
    console.error("unlimited take", userId, e);
    return { free: false, holdMs: 0 };
  }
}

/** What a use kept outside the jobs really took, once it is known (a robot's reply is counted at its estimate while it runs). */
export async function settleUnlimitedExtra(userId: string, ref: string, units: number) {
  const key = ref.slice(0, 120);
  const extras = await readExtras(userId);
  if (!extras.some((x) => x.ref === key && x.units !== units)) return;
  await writeBought(userId, await readBought(userId), extras.map((x) => (x.ref === key ? { ...x, units } : x)));
}

/** The same for what cannot wait at all (pictures): free under a running pass, fast or slow. */
export const takeUnlimitedFast = async (userId: string, generatorId: string, settings: Record<string, unknown>, ref: string, now = Date.now()) =>
  (await takeUnlimited(userId, generatorId, settings, ref, "free", now)).free;

/** A free use that did not happen after all (the generation failed): its fast balance comes back. */
export async function giveBackUnlimitedFast(userId: string, ref: string) {
  try {
    const extras = await readExtras(userId);
    if (!extras.some((x) => x.ref === ref)) return;
    await writeBought(userId, await readBought(userId), extras.filter((x) => x.ref !== ref));
  } catch (e) {
    console.error("unlimited give back", userId, e);
  }
}

// the last cycle of the pass runs on through any added minutes (they are not a new fast balance)
const cycleOf = (b: Bought, now: number) => Math.min(Math.floor((now - Date.parse(b.paidAt)) / (UNLIMITED.cycleHours * H)), b.hours / UNLIMITED.cycleHours - 1);

export interface UnlimitedUse {
  pass: string;
  name: string;
  quality?: string;
  kind: "video" | "image";
  generatorId: string;
  hours: UnlimitedHours;
  /** the longest video it covers (seconds) */
  maxSec?: number;
  until: string;
  /** what is left of this cycle's fast balance (seconds or pictures) */
  fastLeft: number;
  fastCap: number;
  /** what is left of this cycle's whole limit, fast and slow (seconds or pictures); after it, paid as usual until `refill` */
  left?: number;
  limit?: number;
  /** when the next cycle (a full fast balance) starts, if before the end */
  refill: string | null;
  /** one generator of a weekly / monthly plan, not a pass of «لامحدود» (the passes' own pages leave it out) */
  sub?: boolean;
}

/** What passes this person has running now. */
export async function unlimitedStatus(userId: string, now = Date.now()): Promise<UnlimitedUse[]> {
  const all = await readBought(userId).catch(() => [] as Bought[]);
  const [passes, plans] = await Promise.all([passesStatus(userId, all, now), plansStatus(userId, now).catch(() => [] as UnlimitedUse[])]);
  return [...passes, ...plans];
}

/**
 * A weekly / monthly plan as passes (one per generator it covers): only those with something left today, fast or slow, so
 * every page that shows «مجاني» from the passes shows it exactly when the plan makes it free.
 */
async function plansStatus(userId: string, now: number): Promise<UnlimitedUse[]> {
  const out: UnlimitedUse[] = [];
  for (const t of (await subsToday(userId, now)).filter((x) => Date.parse(x.start) <= now)) {
    const plan = subPlan(t.plan);
    if (!plan) continue;
    for (const key of subPassKeys(plan)) {
      const pass = unlimitedPass(key);
      if (!pass) continue;
      const lane = pass.kind === "image" ? t.images : t.video;
      if (!lane) continue;
      const onFast = pass.kind === "image" || !!plan.video?.fast.includes(pass.generatorId);
      const onSlow = pass.kind === "image" || !!plan.video?.slow.includes(pass.generatorId);
      const fastLeft = onFast ? lane.fastLeft : 0;
      if (!fastLeft && !(onSlow && lane.slowLeft)) continue;
      out.push({ pass: key, name: plan.name, quality: pass.quality, kind: pass.kind, generatorId: pass.generatorId, hours: 24, until: t.end, fastLeft, fastCap: lane.daily, refill: t.refill, sub: true });
    }
  }
  return out;
}

async function passesStatus(userId: string, bought: Bought[], now: number): Promise<UnlimitedUse[]> {
  return Promise.all(
    bought.filter((b) => running(b, now)).flatMap((b) => {
      const pass = unlimitedPass(b.pass);
      if (!pass) return [];
      return [
        (async () => {
          const cycle = cycleOf(b, now);
          const inCycle = (await jobsOf(userId, b).catch(() => [])).filter((j) => j.inputs.unlimited?.cycle === cycle);
          const used = inCycle.filter((j) => j.inputs.unlimited?.fast).reduce((n, j) => n + (j.inputs.unlimited?.units ?? 0), 0);
          const all = inCycle.reduce((n, j) => n + (j.inputs.unlimited?.units ?? 0), 0);
          const cap = fastCapOf(b, bought);
          const limit = b.noSlow ? cap : cycleLimit(pass.kind, b.hours, passScale(pass));
          const next = Date.parse(b.paidAt) + (cycle + 1) * UNLIMITED.cycleHours * H;
          return { pass: pass.key, name: pass.name, quality: pass.quality, kind: pass.kind, generatorId: pass.generatorId, hours: b.hours, ...(pass.kind === "video" ? { maxSec: pass.maxSec ?? UNLIMITED.maxVideoSec } : {}), until: new Date(endOf(b, now)).toISOString(), fastLeft: Math.max(0, Math.min(cap - used, limit - all)), fastCap: cap, left: Math.max(0, limit - all), limit, refill: cycle + 1 < b.hours / UNLIMITED.cycleHours ? new Date(next).toISOString() : null };
        })(),
      ];
    }),
  );
}

export interface UnlimitedTicket {
  /** stored on the job as `inputs.unlimited` (a plan's ticket also says its lane) */
  inputs: { pass: string; paid: string; fast: boolean; units: number; cycle: number; holdUntil?: string; lane?: "image" | "video" | "robot" };
  pass: UnlimitedPass;
  /** ms the job waits before it is sent (0 = fast) */
  holdMs: number;
}

/**
 * Is this job under a running pass, and how does it go? Fast while this cycle's fast balance covers the whole job; otherwise
 * slow, one after another: the n-th slow job of the cycle waits holdFor(n) after the slow one before it may go. Over the cycle's
 * limit (fast and slow together), or no running pass covers it: null (paid as usual).
 */
export async function unlimitedTicket(userId: string, generatorId: string, settings: Record<string, unknown>, now = Date.now(), scope?: string): Promise<UnlimitedTicket | null> {
  const all = await readBought(userId);
  for (const b of all.filter((x) => running(x, now))) {
    const pass = unlimitedPass(b.pass);
    if (!pass || !passCovers(pass, generatorId, settings)) continue;
    const cycle = cycleOf(b, now);
    const units = fastUnits(pass.kind, settings);
    const inCycle = (await jobsOf(userId, b)).filter((j) => j.inputs.unlimited?.cycle === cycle);
    const usedAll = inCycle.reduce((n, j) => n + (j.inputs.unlimited?.units ?? 0), 0);
    // the cycle's limit (fast and slow together) is used: paid as usual until the next cycle
    if (usedAll + units > cycleLimit(pass.kind, b.hours, passScale(pass))) continue;
    const used = inCycle.filter((j) => j.inputs.unlimited?.fast).reduce((n, j) => n + (j.inputs.unlimited?.units ?? 0), 0);
    if (used + units <= fastCapOf(b, all)) return { inputs: { pass: pass.key, paid: b.paidAt, fast: true, units, cycle }, pass, holdMs: 0 };
    if (b.noSlow) continue;
    // slow: one after another — its wait starts when the slow one before it may go, never all of them at once
    const slow = inCycle.filter((j) => j.inputs.unlimited && !j.inputs.unlimited.fast);
    const last = Math.max(now, ...slow.map((j) => Date.parse(j.inputs.unlimited?.holdUntil ?? "") || 0));
    const until = last + holdFor(pass.kind, slow.length);
    return { inputs: { pass: pass.key, paid: b.paidAt, fast: false, units, cycle, holdUntil: new Date(until).toISOString() }, pass, holdMs: until - now };
  }
  // no pass of «لامحدود»: a weekly / monthly plan (its day's share, then its slow lane)
  return subTicket(userId, generatorId, settings, now, scope);
}

/**
 * «لامحدود» everywhere: a request for a generator the person has a running pass for, at another quality (the content maker's
 * or the editor's 720p, Claude asking through the MCP, the film maker…), is put on the pass's own quality so it is free —
 * what they subscribed to works wherever they make it. Returns the settings to change, or null (no pass, already covered,
 * or it would still not fit, e.g. a video longer than the pass allows).
 */
export async function passFit(userId: string, generatorId: string, settings: Record<string, unknown>, now = Date.now(), scope?: string): Promise<Record<string, string> | null> {
  const bought = (await readBought(userId).catch(() => [] as Bought[])).filter((b) => running(b, now));
  for (const b of bought) {
    const pass = unlimitedPass(b.pass);
    // a gift with no slow lane never changes what the person chose (a 1080p shot stays 1080p, paid as usual)
    if (!pass || pass.generatorId !== generatorId || b.noSlow) continue;
    if (passCovers(pass, generatorId, settings)) return null;
    const patch = Object.fromEntries(Object.entries(pass.match).map(([k, v]) => [k, v[0]]));
    if (passCovers(pass, generatorId, { ...settings, ...patch })) return patch;
  }
  // a weekly / monthly plan's settings, the same way
  return subFit(userId, generatorId, settings, now, scope).catch(() => null);
}

/**
 * Which of these settings a running «لامحدود» pass of this generator covers (one read, no balance check): the ♾️ marks on a
 * page's choices, e.g. the anime studio's quality and length lists. What is not covered is paid as usual.
 */
export async function passCoversList(userId: string, generatorId: string, list: Record<string, unknown>[], now = Date.now()): Promise<boolean[]> {
  const passes = (await readBought(userId).catch(() => [] as Bought[])).filter((b) => running(b, now)).flatMap((b) => {
    const pass = unlimitedPass(b.pass);
    return pass && pass.generatorId === generatorId ? [pass] : [];
  });
  return list.map((x) => passes.some((p) => passCovers(p, generatorId, x)));
}

/** Still waiting before it may be sent? */
export const heldNow = (inputs: { unlimited?: { holdUntil?: string } } | null | undefined, now = Date.now()) => {
  const t = inputs?.unlimited?.holdUntil ? Date.parse(inputs.unlimited.holdUntil) : NaN;
  return Number.isFinite(t) && t > now;
};

export { UNLIMITED_PASSES };

// ───────────────────────────── the owner's follow-up room ─────────────────────────────

export interface RoomJob {
  id: string;
  status: string;
  generatorId: string;
  fast: boolean;
  units: number;
  createdAt: string;
  holdUntil: string | null;
  prompt: string;
}

export interface RoomPass {
  pass: string;
  name: string;
  quality?: string;
  kind: "video" | "image";
  hours: UnlimitedHours;
  /** a pass the owner gave (no payment): its real length in hours */
  gift?: number;
  priceSar: number;
  paidAt: string;
  until: string;
  active: boolean;
  /** jobs made under it (all states) */
  jobs: RoomJob[];
  made: number;
  failed: number;
  /** seconds of video or pictures, of the jobs that did not fail */
  units: number;
  fastLeft: number;
  fastCap: number;
  /** slow jobs in this cycle (the next one waits longer) */
  slowInCycle: number;
  paymentId: string;
  /** minutes the owner added */
  bonusMin: number;
  /** times the owner opened it again after it ended */
  windows: PassWindow[];
  /** 12-hour cycles in which the person used the WHOLE limit (many in a row: a shared account?) */
  fullCycles: number;
  /** the owner's Telegram message about this purchase went */
  telegram: boolean;
}

/** A generation the person PAID for while a pass was running (the thing to watch: was it meant to be free?). */
export interface RoomPaid {
  id: string;
  at: string;
  generatorId: string;
  quality: string;
  seconds: number | null;
  coins: number;
  status: string;
  /** on a pass's generator, just outside its terms (another quality, too long) */
  onPassGenerator: boolean;
}

export interface RoomPerson {
  userId: string;
  email: string;
  passes: RoomPass[];
  /** what is happening now: generating, waiting (held until), or idle */
  now: { state: "idle" | "working" | "held"; until?: string; count: number };
  lastAt: string | null;
  spentSar: number;
  /** the wallet now, in halalas */
  balance: number | null;
  /** generations paid from the wallet while a pass ran */
  paid: RoomPaid[];
  paidCoins: number;
  /** the owner's refunds and gifts (grants) since the first purchase */
  grants: { at: string; coins: number; label: string }[];
}

/** Everyone who bought a pass: what they bought, what they made with it, how much, and what is happening for them now. */
export async function unlimitedRoom(emails: Map<string, string>, now = Date.now()): Promise<RoomPerson[]> {
  const { data: rows } = await db().from("jawad_settings").select("key, value").like("key", "unlimited:%");
  const { data: tg } = await db().from("jawad_settings").select("key").like("key", "tgpaid:%");
  const sentTg = new Set((tg ?? []).map((r) => String(r.key)));
  const people: RoomPerson[] = [];
  for (const r of rows ?? []) {
    const userId = String(r.key).slice("unlimited:".length);
    const list = (r.value as { bought?: Bought[] } | null)?.bought ?? [];
    const extras = ((r.value as { extra?: ExtraUse[] } | null)?.extra ?? []).filter((x) => x && typeof x.paid === "string");
    if (!list.length) continue;
    const { data: jobRows } = await db()
      .from("jawad_jobs")
      .select("id, status, generator_id, inputs, created_at, prompt")
      .eq("user_id", userId)
      .not("inputs->unlimited", "is", null)
      .order("created_at", { ascending: false })
      .limit(500);
    const jobs = (jobRows ?? []) as { id: string; status: string; generator_id: string; inputs: PassJob["inputs"] & { unlimited?: { paid?: string; holdUntil?: string } }; created_at: string; prompt: string }[];
    const passes: RoomPass[] = list.flatMap((b) => {
      const pass = unlimitedPass(b.pass);
      if (!pass) return [];
      const mine = jobs.filter((j) => j.inputs.unlimited?.paid === b.paidAt);
      const ok = mine.filter((j) => !["failed", "cancelled"].includes(j.status));
      const cycle = cycleOf(b, now);
      const inCycle = ok.filter((j) => j.inputs.unlimited?.cycle === cycle);
      const cap = fastCapOf(b, list);
      const fastUsed = inCycle.filter((j) => j.inputs.unlimited?.fast).reduce((n, j) => n + (j.inputs.unlimited?.units ?? 0), 0) + extras.filter((x) => x.paid === b.paidAt && x.cycle === cycle && x.fast).reduce((n, x) => n + x.units, 0);
      return [
        {
          pass: pass.key,
          name: pass.name,
          quality: pass.quality,
          kind: pass.kind,
          hours: b.hours,
          ...(b.gift ? { gift: Math.max(0, Number(b.gift.hours) || 0) } : {}),
          priceSar: b.gift ? 0 : (passPrice(pass, b.hours) ?? 0),
          paidAt: b.paidAt,
          until: new Date(endOf(b, now)).toISOString(),
          active: running(b, now),
          windows: windowsOf(b),
          jobs: mine.map((j) => ({ id: j.id, status: j.status, generatorId: j.generator_id, fast: !!j.inputs.unlimited?.fast, units: j.inputs.unlimited?.units ?? 0, createdAt: j.created_at, holdUntil: j.inputs.unlimited?.holdUntil ?? null, prompt: (j.prompt ?? "").slice(0, 160) })),
          // with the uses outside the studio (the film maker, the student, the editor's hook)
          made: ok.length + extras.filter((x) => x.paid === b.paidAt).length,
          failed: mine.length - ok.length,
          units: ok.reduce((n, j) => n + (j.inputs.unlimited?.units ?? 0), 0) + extras.filter((x) => x.paid === b.paidAt).reduce((n, x) => n + x.units, 0),
          fastLeft: running(b, now) ? Math.max(0, cap - fastUsed) : 0,
          fastCap: cap,
          slowInCycle: inCycle.filter((j) => !j.inputs.unlimited?.fast).length,
          fullCycles: (() => {
            const per = new Map<number, number>();
            for (const j of ok) per.set(j.inputs.unlimited?.cycle ?? 0, (per.get(j.inputs.unlimited?.cycle ?? 0) ?? 0) + (j.inputs.unlimited?.units ?? 0));
            for (const x of extras.filter((e) => e.paid === b.paidAt)) per.set(x.cycle, (per.get(x.cycle) ?? 0) + x.units);
            const limit = cycleLimit(pass.kind, b.hours, passScale(pass));
            return [...per.values()].filter((n) => n >= limit).length;
          })(),
          paymentId: b.paymentId,
          bonusMin: Math.max(0, Number(b.bonusMin) || 0),
          telegram: sentTg.has(`tgpaid:${b.paymentId}`),
        },
      ];
    });
    // what they paid for from the wallet while a pass ran, and the owner's grants since the first purchase
    const first = list.map((b) => b.paidAt).sort()[0];
    const windows = list.flatMap(spansOf);
    const [{ data: paidRows }, { data: grantRows }, balance] = await Promise.all([
      db().from("jawad_jobs").select("id, created_at, generator_id, inputs, price_coins, status").eq("user_id", userId).gt("price_coins", 0).gte("created_at", first).order("created_at", { ascending: false }).limit(200),
      db().from("smart_coin_ledger").select("created_at, delta, label").eq("user_id", userId).eq("reason", "grant").gte("created_at", first).order("created_at", { ascending: false }).limit(50),
      coinBalance(userId).catch(() => null),
    ]);
    const passGens = new Set(list.map((b) => unlimitedPass(b.pass)?.generatorId).filter(Boolean));
    const paid: RoomPaid[] = ((paidRows ?? []) as { id: string; created_at: string; generator_id: string; inputs: { settings?: Record<string, unknown>; unlimited?: unknown }; price_coins: number; status: string }[])
      .filter((j) => !j.inputs?.unlimited && windows.some(([a, z]) => { const t = Date.parse(j.created_at); return t >= a && t < z; }))
      .map((j) => ({
        id: j.id,
        at: j.created_at,
        generatorId: j.generator_id,
        quality: String(j.inputs?.settings?.resolution ?? j.inputs?.settings?.quality ?? ""),
        seconds: j.inputs?.settings?.duration != null ? Number(j.inputs.settings.duration) : null,
        coins: j.price_coins,
        status: j.status,
        onPassGenerator: passGens.has(j.generator_id),
      }));
    const open = jobs.filter((j) => ["queued", "submitting", "running", "saving"].includes(j.status));
    const held = open.filter((j) => heldNow(j.inputs, now));
    const state: RoomPerson["now"]["state"] = held.length ? "held" : open.length ? "working" : "idle";
    const until = held.map((j) => j.inputs.unlimited?.holdUntil ?? "").sort().at(-1);
    people.push({
      userId,
      email: emails.get(userId) ?? userId,
      passes,
      now: { state, ...(state === "held" && until ? { until } : {}), count: open.length },
      lastAt: jobs[0]?.created_at ?? null,
      spentSar: passes.reduce((n, p) => n + p.priceSar, 0),
      balance,
      paid,
      paidCoins: paid.filter((j) => !["failed", "cancelled"].includes(j.status)).reduce((n, j) => n + j.coins, 0),
      grants: ((grantRows ?? []) as { created_at: string; delta: number; label: string }[]).map((g) => ({ at: g.created_at, coins: g.delta, label: g.label })),
    });
  }
  // the active ones first, then the most recent
  return people.sort((a, b) => Number(b.passes.some((p) => p.active)) - Number(a.passes.some((p) => p.active)) || String(b.lastAt ?? b.passes[0]?.paidAt ?? "").localeCompare(String(a.lastAt ?? a.passes[0]?.paidAt ?? "")));
}

/** The owner: adds (or takes back, negative) minutes on one purchase of a person's pass. Returns the new total of added minutes. */
export async function addPassMinutes(userId: string, paymentId: string, minutes: number): Promise<number> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new UserError("الحساب غير صحيح.", 400);
  const m = Math.round(Number(minutes));
  if (!Number.isFinite(m) || m === 0 || Math.abs(m) > 24 * 60) throw new UserError("اكتب عدد دقايق (موجب يضيف، سالب ينقص) لين ١٤٤٠.", 400);
  const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
  const b = bought.find((x) => x.paymentId === paymentId);
  if (!b) throw new UserError("ما لقينا هذا الاشتراك.", 404);
  const total = Math.max(0, (Number(b.bonusMin) || 0) + m);
  b.bonusMin = total;
  await writeBought(userId, bought, extras);
  return total;
}

/**
 * The owner: opens one purchase of a person's pass again from `from` for `hours` (e.g. the hours lost to a provider outage that
 * was ours). Inside the window the pass goes on where it stopped — what was left of the fast balance, then slow.
 */
export async function addPassWindow(userId: string, paymentId: string, fromIso: string, hours: number): Promise<PassWindow[]> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new UserError("الحساب غير صحيح.", 400);
  const from = Date.parse(fromIso);
  const h = Number(hours);
  if (!Number.isFinite(from)) throw new UserError("اكتب وقت البداية.", 400);
  if (!Number.isFinite(h) || h <= 0 || h > 48) throw new UserError("اكتب عدد الساعات (أكثر من صفر، لين ٤٨).", 400);
  const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
  const b = bought.find((x) => x.paymentId === paymentId);
  if (!b) throw new UserError("ما لقينا هذا الاشتراك.", 404);
  const w: PassWindow = { from: new Date(from).toISOString(), to: new Date(from + Math.round(h * 60) * 60_000).toISOString() };
  b.windows = [...windowsOf(b).filter((x) => x.from !== w.from), w].sort((a, z) => a.from.localeCompare(z.from)).slice(-20);
  await writeBought(userId, bought, extras);
  return b.windows;
}

/**
 * The owner GIVES a person a pass for a few hours (no payment, no income): one purchase per pass key, from now, `hours` long.
 * It works wherever the pass works (the studio, the film maker, the director, «حيدرة كت»…): it is the same pass, with a
 * fast balance first and then slow (given on top of a running pass of the same generator and quality: slow only, fastCapOf).
 * A key the person already has running is refused (add minutes to it instead).
 */
export async function giftPass(userId: string, passKeys: string[], hours: number, now = Date.now()): Promise<{ pass: string; until: string }[]> {
  if (!/^[0-9a-f-]{36}$/i.test(userId)) throw new UserError("الحساب غير صحيح.", 400);
  const h = Number(hours);
  if (!Number.isFinite(h) || h <= 0 || h > 48) throw new UserError("اكتب عدد الساعات (أكثر من صفر، لين ٤٨).", 400);
  const keys = [...new Set(passKeys.map((k) => String(k)))].slice(0, 12);
  if (!keys.length) throw new UserError("اختر المولّد.", 400);
  const passes = keys.map((k) => unlimitedPass(k));
  if (passes.some((p) => !p)) throw new UserError("مولّد غير معروف.", 400);
  const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
  const busy = bought.find((b) => keys.includes(b.pass) && running(b, now));
  if (busy) throw new UserError(`عنده «${unlimitedPass(busy.pass)?.name ?? busy.pass}» شغّال الحين: زد له دقايق بدل ما نفتح جديد.`, 409);
  // (a millisecond apart: jobs and uses are counted by a purchase's paidAt, so two passes given together never share one)
  const given = keys.map((pass, i) => ({ pass, hours: 12 as const, paidAt: new Date(now + i).toISOString(), paymentId: `gift:${crypto.randomUUID()}`, gift: { hours: Math.round(h * 60) / 60 } }));
  await writeBought(userId, [...bought, ...given], extras);
  return given.map((b) => ({ pass: b.pass, until: new Date(endOf(b, now)).toISOString() }));
}

/**
 * The annual plan's gift (config/jawad/annual.ts): its hidden pass for `hours` from `now`, with a fresh fast balance every 12
 * hours and no slow lane. Once per payment (a second call for the same payment changes nothing).
 */
export async function giveNoSlowGift(userId: string, passKey: string, hours: UnlimitedHours, paymentId: string, now = Date.now()): Promise<boolean> {
  if (!unlimitedPass(passKey)) return false;
  const id = `gift:${paymentId}`;
  const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
  if (bought.some((b) => b.paymentId === id)) return false;
  await writeBought(userId, [...bought, { pass: passKey, hours, paidAt: new Date(now).toISOString(), paymentId: id, gift: { hours }, noSlow: true }], extras);
  return true;
}

/** The owner: takes back a window not yet over. */
export async function removePassWindow(userId: string, paymentId: string, fromIso: string): Promise<PassWindow[]> {
  const [bought, extras] = await Promise.all([readBought(userId), readExtras(userId)]);
  const b = bought.find((x) => x.paymentId === paymentId);
  if (!b) throw new UserError("ما لقينا هذا الاشتراك.", 404);
  b.windows = windowsOf(b).filter((x) => x.from !== fromIso);
  await writeBought(userId, bought, extras);
  return b.windows;
}
