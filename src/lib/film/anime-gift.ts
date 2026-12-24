// «هدية ستوديو الأنمي» (config/anime-gift.ts): the offer the owner opens, the one free film each person takes from it, and
// what that film used. Server only; no page is trusted.
//
// • Where it is kept: jawad_settings (no migration). «anime-gift» is the offer; «anime-gift:<user id>» is a person's film —
//   its key is unique, so an account takes one film for good, whatever project is deleted after it.
// • What is counted: the films of the offer (all of them, the device's, the address's) from those rows; what a film used
//   from its own film_jobs (a free job's key starts with «gift:») and film_usage. A row is written first and counted
//   after, and one over a limit is taken back, so two at the same moment never pass it. A count that cannot be read gives
//   nothing free. The address is never stored, only a keyed hash of it.

import { createHmac } from "node:crypto";
import { UserError } from "@/lib/api";
import { network } from "@/lib/rate-limit";
import { createAdminClient } from "@/lib/supabase/admin";
import { ANIME_GIFT, GIFT_WHY, giftRefusal, giftUntil, offerOpen, readOffer, type GiftAsk, type GiftDoor, type GiftOffer, type GiftUsed, type GiftView, type GiftWhy } from "@config/anime-gift";

const db = () => createAdminClient();
const KEY = "anime-gift";
const claimKey = (userId: string) => `${KEY}:${userId}`;
/** The key of a free job starts with this. */
export const GIFT_JOB = "gift:";

interface Claim {
  project: string;
  offer: string;
  device: string;
  address: string;
  pay?: boolean;
}
type Proj = { id: string; user_id?: string | null };

const addressOf = (ip: string) => createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update(`anime-gift:${network(ip)}`).digest("hex").slice(0, 32);
/** The refusal of a step outside the gift; the page offers to go on from the wallet beside it. */
export const giftError = (why: GiftWhy) => new UserError(GIFT_WHY[why], why === "busy" ? 503 : 402, { gift: why });

// ───────────── the offer ─────────────

export async function giftOffer(): Promise<GiftOffer | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", KEY).maybeSingle();
  if (error) throw error;
  return readOffer(data?.value);
}

/** The owner's switch: opens a new offer now for its 24 hours, or ends the one running. */
export async function setGiftOffer(on: boolean, films: number, by: string, now = Date.now()): Promise<GiftOffer | null> {
  const old = await giftOffer();
  if (on && offerOpen(old, now)) throw new UserError("العرض مفتوح من قبل.", 409);
  if (!on && !offerOpen(old, now)) return old;
  const n = Math.round(films);
  if (on && !(n >= 1 && n <= ANIME_GIFT.maxFilms)) throw new UserError(`عدد الأفلام من ١ إلى ${ANIME_GIFT.maxFilms}.`, 400);
  const value: GiftOffer = on ? { start: new Date(now).toISOString(), end: new Date(now + ANIME_GIFT.hours * 3600_000).toISOString(), films: n } : { ...old!, end: new Date(now).toISOString() };
  const { error } = await db().from("jawad_settings").upsert({ key: KEY, value, updated_at: new Date(now).toISOString(), updated_by: by });
  if (error) throw error;
  return value;
}

/** Free films taken in an offer: all, or one device's or address's. */
async function taken(offer: GiftOffer, by?: { device: string } | { address: string }): Promise<number | null> {
  let q = db().from("jawad_settings").select("key", { count: "exact", head: true }).like("key", `${KEY}:%`).eq("value->>offer", offer.start);
  if (by) q = "device" in by ? q.eq("value->>device", by.device) : q.eq("value->>address", by.address);
  const { count, error } = await q;
  return error ? null : count;
}
export const giftFilmsTaken = async (offer: GiftOffer) => (await taken(offer)) ?? 0;

async function claimOf(userId: string): Promise<Claim | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", claimKey(userId)).maybeSingle();
  if (error) throw error;
  return (data?.value as Claim | undefined) ?? null;
}

/** What the studio's door tells this person (a visitor: `userId` null). Never throws: unread, the door says nothing. */
export async function giftDoor(userId: string | null, device: string | null): Promise<GiftDoor> {
  try {
    const offer = await giftOffer();
    if (!offerOpen(offer)) return { until: null, why: null };
    const until = giftUntil(offer.end);
    if (userId && (await claimOf(userId))) return { until, why: "used" };
    const [all, mine] = await Promise.all([taken(offer), device ? taken(offer, { device }) : 0]);
    if (all === null || mine === null) return { until, why: "busy" };
    return { until, why: all >= offer.films ? "full" : mine >= ANIME_GIFT.perDevice ? "device" : null };
  } catch (e) {
    console.error("anime gift door", e);
    return { until: null, why: null };
  }
}

/** Takes the person's one free film for this project; throws why when they can't have it. `undo` when the project fails. */
export async function claimGift(userId: string, projectId: string, device: string, ip: string): Promise<{ undo: () => Promise<void> }> {
  const offer = await giftOffer().catch(() => {
    throw giftError("busy");
  });
  if (!offerOpen(offer)) throw giftError("over");
  const address = addressOf(ip);
  const value: Claim = { project: projectId, offer: offer.start, device, address };
  const { error } = await db().from("jawad_settings").insert({ key: claimKey(userId), value, updated_by: KEY });
  if (error) {
    if (error.code === "23505") throw giftError("used");
    console.error("anime gift claim", error.message);
    throw giftError("busy");
  }
  const undo = async () => void (await db().from("jawad_settings").delete().eq("key", claimKey(userId)).eq("value->>project", projectId));
  const [all, onDevice, onAddress] = await Promise.all([taken(offer), taken(offer, { device }), taken(offer, { address })]);
  const why: GiftWhy | null = all === null || onDevice === null || onAddress === null ? "busy" : all > offer.films ? "full" : onDevice > ANIME_GIFT.perDevice || onAddress > ANIME_GIFT.perAddress ? "device" : null;
  if (why) {
    await undo();
    throw giftError(why);
  }
  return { undo };
}

// ───────────── a free film's steps ─────────────

/** This project's gift: the claim it was made with and the offer, or null for any other project. */
async function giftOf(project: Proj): Promise<{ claim: Claim; offer: GiftOffer | null } | null> {
  if (!project.user_id) return null;
  const claim = await claimOf(project.user_id);
  if (claim?.project !== project.id) return null;
  const offer = await giftOffer();
  // a later offer does not bring an earlier film back
  return { claim, offer: offer?.start === claim.offer ? offer : null };
}

/** A free film kept to its limits now (the person has not chosen to go past them from the wallet). */
export async function giftHeld(project: Proj): Promise<boolean> {
  const g = await giftOf(project);
  return !!g && !g.claim.pay;
}
/** The film is still being made for free: its writing goes with the lighter mind. */
export const giftRunning = async (project: Proj) => {
  const g = await giftOf(project);
  return !!g && offerOpen(g.offer);
};

async function usedOf(projectId: string, exceptJob?: string): Promise<GiftUsed | null> {
  const jobs = (kind: string, all: boolean) => {
    let q = db().from("film_jobs").select("id", { count: "exact", head: true }).eq("project_id", projectId).like("idempotency_key", `${GIFT_JOB}${kind}:%`);
    if (!all) q = q.neq("status", "failed");
    return exceptJob ? q.neq("id", exceptJob) : q;
  };
  let usage = db().from("film_usage").select("job_id,state,estimated_cost_usd,actual_cost_usd").eq("project_id", projectId).eq("service", "anthropic").eq("operation", "anime").neq("state", "released");
  if (exceptJob) usage = usage.neq("job_id", exceptJob);
  const [v, vt, p, pt, w] = await Promise.all([jobs("video", false), jobs("video", true), jobs("image", false), jobs("image", true), usage]);
  if (v.error || vt.error || p.error || pt.error || w.error) return null;
  const rows = (w.data ?? []) as { state: string; estimated_cost_usd: number | string; actual_cost_usd: number | string | null }[];
  return {
    videos: v.count ?? 0,
    videoTries: vt.count ?? 0,
    pictures: p.count ?? 0,
    pictureTries: pt.count ?? 0,
    claudeUsd: rows.reduce((n, r) => n + Number(r.state === "settled" ? (r.actual_cost_usd ?? r.estimated_cost_usd) : r.estimated_cost_usd), 0),
  };
}

/**
 * Before a step: true when the gift covers it. A step outside the gift is refused with its reason, unless the person
 * chose to go on from the wallet (then false: it is paid as usual, like any project that is not a gift).
 */
export async function giftCovers(project: Proj, ask: GiftAsk): Promise<boolean> {
  const g = await giftOf(project);
  if (!g) return false;
  const used = await usedOf(project.id);
  const why = used ? giftRefusal(g.offer, ask, used) : "busy";
  if (!why) return true;
  if (g.claim.pay && why !== "busy") return false;
  throw giftError(why);
}

/** After a free job is written: the same check with every other job counted, so two at once never pass a limit. */
export async function confirmGift(projectId: string, jobId: string, ask: GiftAsk): Promise<void> {
  const [offer, used] = await Promise.all([giftOffer(), usedOf(projectId, jobId)]);
  const why = used ? giftRefusal(offer, ask, used) : "busy";
  if (why) throw giftError(why);
}

/** «كمّل من رصيدي»: what is outside the gift is paid from now on (what is inside it stays free), or back to the gift alone. */
export async function setGiftPay(project: Proj, pay: boolean): Promise<void> {
  const g = await giftOf(project);
  if (!g) return;
  const { error } = await db().from("jawad_settings").update({ value: { ...g.claim, pay }, updated_at: new Date().toISOString() }).eq("key", claimKey(project.user_id!));
  if (error) throw error;
}

export async function giftView(project: Proj): Promise<GiftView | null> {
  const g = await giftOf(project).catch(() => null);
  if (!g) return null;
  const used = await usedOf(project.id);
  return {
    until: g.offer ? giftUntil(g.offer.end) : "",
    open: offerOpen(g.offer),
    pay: g.claim.pay === true,
    videoUsed: (used?.videos ?? 0) >= ANIME_GIFT.videos,
    picturesLeft: Math.max(0, ANIME_GIFT.pictures - (used?.pictures ?? ANIME_GIFT.pictures)),
  };
}
