// «الجواد في كلاود وشات جي بي تي» · many generations in one request: one price, one yes. Server only.
//
// Each is an ordinary generation of the studio (its own job, its own price, its own refund when it fails). The site lets a
// person have three being made at once, so the rest wait here and start by themselves as places free up: whenever the
// conversation follows them, and every minute from the site's own sweep (/api/cron/jawad-held). A generation is charged
// only when it starts, at the very price that was agreed to.

import { createHash, randomBytes } from "node:crypto";
import { coinStr } from "@config/coins";
import { MAX_ACTIVE_JOBS } from "@config/jawad/brand";
import { shortBalance } from "@/lib/api";
import { coinBalance } from "@/lib/coins";
import { createAdminClient } from "@/lib/supabase/admin";
import { freeFor } from "@/lib/jawad/server/access";
import * as studioGenerate from "@/app/api/jawad/generate/route";
import { actAs } from "./acting";
import { callRoute, RouteError } from "./call-route";
import { tokenUser } from "./user";

type Json = Record<string, unknown>;
const db = () => createAdminClient();
export const BATCH_MAX = 20;
/** What has not started by then never does (and was never charged). */
const LIVES_MS = 24 * 3_600_000;
const PREFIX = "mcp-batch:";

export interface BatchItem {
  label: string;
  /** the studio's own request, without its price and key */
  body: Json;
  price: number;
  state: "waiting" | "started" | "failed";
  job?: string;
  error?: string;
}
export interface Batch {
  id: string;
  user: string;
  origin: string;
  /** when it was agreed to (ms) */
  at: number;
  total: number;
  open: boolean;
  items: BatchItem[];
}

const keyOf = (id: string) => `${PREFIX}${id}`;
/** One quote agreed to by one person is one batch, however many times it is sent. */
export const batchId = (user: string, quote: string, items: { label: string; body: Json }[], total: number) => createHash("sha256").update(JSON.stringify([user, quote, items.map((x) => x.body), total])).digest("hex").slice(0, 40);

const send = (b: { origin: string }, body: Json, expectedCoins: number, key: string) => callRoute<{ job: { id: string } }>(studioGenerate.POST, { origin: b.origin, path: "/api/jawad/generate", body: { ...body, expectedCoins, idempotencyKey: key } });

/** The price of one now (nothing is made or charged: a price no generation has is never accepted). */
async function priceOf(origin: string, body: Json): Promise<number> {
  try {
    await send({ origin }, body, -1, `mcp-p-${randomBytes(12).toString("hex")}`);
  } catch (e) {
    if (e instanceof RouteError && e.data.code === "price_changed") return Number(e.data.coins);
    throw e;
  }
  throw new Error("تعذّر حساب السعر.");
}

/** Every item's price; one that can't be made stops them all before anything is charged, and is named. */
export async function priceAll(origin: string, items: { label: string; body: Json }[]): Promise<number[]> {
  const out: number[] = [];
  for (let i = 0; i < items.length; i += 4) {
    out.push(
      ...(await Promise.all(
        items.slice(i, i + 4).map((x) =>
          priceOf(origin, x.body).catch((e) => {
            const message = `${x.label}: ${e instanceof Error ? e.message : "ما ينفع."}`;
            throw e instanceof RouteError ? new RouteError(message, e.status, e.data) : new Error(message);
          }),
        ),
      )),
    );
  }
  return out;
}

/** The wallet must hold the whole of it before the first one starts. */
export async function requireTotal(user: { id: string; email?: string | null }, total: number) {
  if (!total || (await freeFor(user as Parameters<typeof freeFor>[0]))) return;
  const balance = await coinBalance(user.id);
  if (balance !== null && balance < total) {
    const e = shortBalance(total, balance, "هالطلب كامل");
    throw new RouteError(e.message, 402, { topup: { need: total, balance, what: "هالطلب كامل" } });
  }
}

export async function readBatch(id: string, user: string): Promise<Batch | null> {
  if (!/^[0-9a-f]{40}$/.test(id)) return null;
  const { data } = await db().from("jawad_settings").select("value").eq("key", keyOf(id)).maybeSingle();
  const b = data?.value as Batch | undefined;
  return b && b.user === user ? b : null;
}
/** Kept once: a second request with the same yes finds the first one's. */
export async function openBatch(b: Batch): Promise<Batch> {
  const { error } = await db().from("jawad_settings").insert({ key: keyOf(b.id), value: b, updated_by: b.user });
  if (!error) return b;
  const had = await readBatch(b.id, b.user);
  if (!had) throw error;
  return had;
}

/**
 * Starts what there is room for, in order (inside `actAs`). Two at the same moment are harmless: each item has a key of its
 * own, and the studio gives the same job for the same key without a second charge.
 */
export async function goOn(b: Batch): Promise<Batch> {
  if (!b.open) return b;
  const late = Date.now() - b.at > LIVES_MS;
  let changed = false;
  for (const [i, x] of b.items.entries()) {
    if (x.state !== "waiting") continue;
    if (late) {
      Object.assign(x, { state: "failed", error: "انتهى وقته قبل ما يبدأ. ما انخصم منك شي." });
      changed = true;
      continue;
    }
    try {
      const r = await send(b, x.body, x.price, `mcp-b-${b.id}-${i}`);
      Object.assign(x, { state: "started", job: r.job.id });
    } catch (e) {
      const r = e instanceof RouteError ? e : null;
      // the person's places are full: this one and those after it wait for the next round
      if (r?.status === 429) break;
      // (not an answer of the studio's: tried again next time)
      if (!r || r.status >= 500) {
        console.error("mcp batch", b.id, i, e);
        break;
      }
      Object.assign(x, { state: "failed", error: r.data.code === "price_changed" ? `تغيّر سعره إلى ${coinStr(Number(r.data.coins))} قبل ما يبدأ. ما انخصم منك شي؛ اطلبه بسعره الجديد.` : r.message });
    }
    changed = true;
  }
  b.open = b.items.some((x) => x.state === "waiting");
  if (changed) await save(b);
  return b;
}

/** Saved over what is there now: a generation another round started meanwhile is never forgotten. */
async function save(b: Batch) {
  const now = await readBatch(b.id, b.user);
  now?.items.forEach((x, i) => {
    if (x.state === "started" && b.items[i].state !== "started") b.items[i] = x;
  });
  b.open = b.items.some((x) => x.state === "waiting");
  const { error } = await db().from("jawad_settings").update({ value: b }).eq("key", keyOf(b.id));
  if (error) console.error("mcp batch save", b.id, error);
}

/** Every minute: the batches still waiting go on for their people (not for one who cut the connection since). */
export async function sweepBatches() {
  const { data } = await db().from("jawad_settings").select("value").like("key", `${PREFIX}%`).eq("value->>open", "true").limit(40);
  for (const { value } of (data ?? []) as { value: Batch }[]) {
    const user = await tokenUser(value.user, Math.floor(value.at / 1000)).catch(() => undefined);
    if (user === undefined) continue;
    if (!user) {
      value.items.forEach((x) => x.state === "waiting" && Object.assign(x, { state: "failed", error: "انفصل الربط قبل ما يبدأ. ما انخصم منك شي." }));
      await save(value);
      continue;
    }
    await actAs(user, () => goOn(value)).catch((e) => console.error("mcp batch sweep", value.id, e));
  }
}

/** What the conversation is told of those not started. */
export const waitingOf = (b: Batch) => b.items.filter((x) => x.state === "waiting").map((x) => ({ label: x.label, price: coinStr(x.price) }));
export const notStarted = (b: Batch) => b.items.filter((x) => x.state === "failed").map((x) => ({ label: x.label, error: x.error }));
export const AT_ONCE = MAX_ACTIVE_JOBS;
