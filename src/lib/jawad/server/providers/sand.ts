// JAWAD AI — MAGI-2.5 (Sand AI) through two partners. Server only. The first is always asked first; the second only when the
// first's key is missing or its answer is about the platform's own account there (key, balance) — the owner, 1 January 2027:
// «لو الرصيد مخلص من واحد يروح للثاني». Never after a request that may have been taken (no answer, a 5xx), nor after one
// refused for what it asks: it is never made, or billed, twice. The partners' names are never in a message to the person, nor
// in a failure's detail (the film maker shows it): they are «magi p1» and «magi p2» (src/lib/platform-fault-alert.ts names
// them for the owner).
// Docs: docs.higgsfield.ai/docs/models/magi-2-5 · wavespeed.ai/docs/docs-api/sand-ai/magi-2.5 (submit, get-result, error-codes).
import type { MagiPartner } from "@config/jawad/magi-2-5";
import { firstBody, secondBody, type MagiAsk } from "../magi";
import { ProviderError, rejectedMessage } from "./common";
import { PARTNER_BASE, partnerHeaders, partnerKey, REALFACE_KEYS, realFaceCancel, realFaceTask } from "./realface";

const SECOND_BASE = "https://api.wavespeed.ai/api/v3";
/** The second partner's key: its documented name, and the one the owner gave it in Vercel. */
export const SECOND_KEYS = ["WAVESPEED_API_KEY", "jawad_ai"];
export const SAND_KEYS = [...REALFACE_KEYS, ...SECOND_KEYS];
const secondKey = () => SECOND_KEYS.map((k) => process.env[k]?.trim()).find(Boolean) ?? "";
export const sandReady = () => Boolean(partnerKey() || secondKey());

/** A partner's own words with its name and any link taken out. */
const plain = (text: string) => text.replace(/https?:\/\/[^\s"'\\]+/gi, "…").replace(/higgs ?field|wave ?speed(?: ?ai)?/gi, "partner").slice(0, 600);

const CONTENT = /nsfw|moderation|sensitive|safety|content.?policy|prohibited/i;
const NO_MONEY = /insufficient[ _](balance|credits?|funds)|not enough (credits?|balance|funds)|payment required|top up/i;
/** An answer about the platform's account there, not about the request (401 key, 402/403 balance or key; the docs' own table). */
export const accountRefusal = (status: number, text: string) => !CONTENT.test(text) && ([401, 402, 403].includes(status) || (status === 400 && NO_MONEY.test(text)));

type Sent = { ok: true; id: string } | { ok: false; status: number; account: boolean; detail: string };

/** One request to one partner. Throws «unknown» when it may have been taken; a clear refusal is returned. */
async function send(partner: MagiPartner, url: string, headers: Record<string, string>, input: Record<string, unknown>, idOf: (body: unknown) => unknown): Promise<Sent> {
  const unsure = (why: string) => new ProviderError("unknown", "ما تأكدنا من وصول الطلب للمزوّد.", `magi ${partner} submit: ${plain(why)}`);
  let res: Response;
  let text: string;
  try {
    res = await fetch(url, { method: "POST", headers, body: JSON.stringify(input), cache: "no-store", signal: AbortSignal.timeout(60_000) });
    text = await res.text();
  } catch (e) {
    throw unsure(e instanceof Error ? e.message : String(e));
  }
  let id: unknown;
  try {
    id = idOf(JSON.parse(text));
  } catch {}
  if (res.ok && typeof id === "string" && id) return { ok: true, id };
  // no id with a 2xx, or a server error: it may be running there (503 is the partner saying it takes nothing now)
  if (res.ok || (res.status >= 500 && res.status !== 503)) throw unsure(`${res.status} ${text}`);
  const account = accountRefusal(res.status, text);
  return { ok: false, status: res.status, account, detail: `magi ${partner} submit ${res.status}${account ? " insufficient balance or key refused:" : ""} ${plain(text)}` };
}

/** Tells the owner the first partner's account refused, though the work went on at the second. */
const tellOwner = (detail: string) => void import("@/lib/platform-fault-alert").then((m) => m.alertPlatformFault(detail)).catch(() => {});

export interface SandSent {
  /** «p1:…» or «p2:…»: whom to ask about it */
  id: string;
  partner: MagiPartner;
}

/** Sends one request; the same `idempotencyKey` never runs twice at the first partner. */
export async function sandSubmit(ask: MagiAsk, idempotencyKey: string): Promise<SandSent> {
  const refused = (r: Exclude<Sent, { ok: true }>) => new ProviderError("rejected", rejectedMessage(r.status, r.detail), r.detail);
  let first: Exclude<Sent, { ok: true }> | null = null;
  if (partnerKey()) {
    const { endpoint, input } = firstBody(ask);
    const r = await send("p1", `${PARTNER_BASE}/${endpoint}`, { ...partnerHeaders(), "Idempotency-Key": idempotencyKey }, input, (b) => (b as { request_id?: unknown })?.request_id);
    if (r.ok) return { id: `p1:${r.id}`, partner: "p1" };
    if (!r.account) throw refused(r);
    first = r;
  }
  const second = secondKey() ? secondBody(ask) : null;
  if (!second) {
    if (first) throw refused(first);
    if (secondKey()) throw new ProviderError("rejected", "هذا الطلب فيه مراجع ما تنقبل حاليًا؛ شيل الصور والأصوات المرجعية وجرّب.", "magi: no partner takes these references now");
    throw new ProviderError("rejected", "مولّد MAGI-2.5 غير مفعّل على الخادم.", "MAGI_KEY missing");
  }
  const r = await send("p2", `${SECOND_BASE}/${second.endpoint}`, { Authorization: `Bearer ${secondKey()}`, "Content-Type": "application/json" }, second.input, (b) => (b as { data?: { id?: unknown } })?.data?.id);
  if (!r.ok) throw refused(first ? { ...r, detail: `${r.detail} · the first refused too: ${first.status}` } : r);
  if (first) tellOwner(first.detail);
  return { id: `p2:${r.id}`, partner: "p2" };
}

export interface SandTask {
  status: "queued" | "running" | "succeeded" | "failed" | "cancelled";
  videoUrl: string | null;
  error: string | null;
  /** refused by the partner's check of the content */
  moderated: boolean;
}
export const sandPartner = (id: string): MagiPartner => (id.startsWith("p2:") ? "p2" : "p1");

/** Where a request stands, asked of the partner that took it. Throws when it cannot be read now (never a failure of the video). */
export async function sandTask(id: string): Promise<SandTask> {
  const raw = id.slice(3);
  if (sandPartner(id) === "p1") {
    const t = await realFaceTask(raw);
    return { ...t, error: t.error && plain(t.error) };
  }
  const res = await fetch(`${SECOND_BASE}/predictions/${encodeURIComponent(raw)}/result`, { headers: { Authorization: `Bearer ${secondKey()}` }, cache: "no-store", signal: AbortSignal.timeout(30_000) });
  if (!res.ok) throw new Error(`magi p2 status ${res.status}: ${plain(await res.text())}`);
  const d = ((await res.json()) as { data?: { status?: string; outputs?: unknown[]; error?: string; code?: number } }).data;
  const s = String(d?.status ?? "").toLowerCase();
  if (!s) throw new Error("magi p2 status: no status in the reply");
  if (s === "completed") {
    const url = d?.outputs?.find((x): x is string => typeof x === "string" && /^https?:\/\//.test(x)) ?? null;
    return url ? { status: "succeeded", videoUrl: url, error: null, moderated: false } : { status: "failed", videoUrl: null, error: "completed without video", moderated: false };
  }
  if (["failed", "cancelled", "timeout", "deleted"].includes(s)) {
    const error = plain(d?.error || s);
    return { status: s === "cancelled" ? "cancelled" : "failed", videoUrl: null, error, moderated: d?.code === 1200 || CONTENT.test(error) };
  }
  return { status: s === "created" || s === "queued" || s === "pending" ? "queued" : "running", videoUrl: null, error: null, moderated: false };
}

/** Takes back a request still waiting at the first partner (the second publishes no way to). */
export const sandCancel = async (id: string): Promise<boolean> => sandPartner(id) === "p1" && realFaceCancel(id.slice(3));
