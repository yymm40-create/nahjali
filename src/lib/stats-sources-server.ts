// «من وين جاو» on the server (config/stats-sources.ts): the visit beacon counts each visitor of الجواد once a day under the door
// they first came through, and each new account once. Never throws: a count never stands in the way of a page. Server only.

import { createAdminClient } from "@/lib/supabase/admin";
import { noteVisit, readSourceCookie, readSourceDay, sourceId, srcKey, SRC_PREFIX, sumSources, type SourceDay, type SourceRow } from "@config/stats-sources";

const db = () => createAdminClient();
const riyadhDay = (now = Date.now()) => new Date(now + 3 * 3600_000).toISOString().slice(0, 10);

/** What this server instance counted already today (so most page openings cost no read at all). */
let known: { day: string; ids: Set<string> } = { day: "", ids: new Set() };

async function readDay(day: string): Promise<SourceDay | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", srcKey(day)).maybeSingle();
  if (error) throw error;
  return readSourceDay(data?.value);
}

/** One page opening of الجواد: the visitor is counted under their first touch, and a day-old account too. */
export async function noteSourceVisit(visitor: string, cookie: string | undefined, user: { id: string; created_at?: string } | null, now = Date.now()): Promise<void> {
  try {
    const day = riyadhDay(now);
    if (known.day !== day) known = { day, ids: new Set() };
    const fresh = user?.created_at && now - Date.parse(user.created_at) < 86400_000 ? user.id : null;
    const mark = fresh ? `${visitor}+${fresh}` : visitor;
    if (known.ids.has(mark)) return;
    const id = sourceId(readSourceCookie(cookie));
    for (let i = 0; i < 6; i++) {
      const old = await readDay(day);
      const next = noteVisit(old, visitor, id, fresh);
      if (!next) break;
      const row = { value: next, updated_at: new Date(now).toISOString(), updated_by: "sources" };
      if (old) {
        const { data, error } = await db().from("jawad_settings").update(row).eq("key", srcKey(day)).eq("value->>rev", String(old.rev)).select("key");
        if (error) throw error;
        if (data?.length) break;
      } else {
        const { error } = await db().from("jawad_settings").insert({ key: srcKey(day), ...row });
        if (!error) break;
        if (error.code !== "23505") throw error;
      }
      await new Promise((r) => setTimeout(r, 15 + Math.random() * 60 * (i + 1)));
    }
    if (known.ids.size < 20_000) known.ids.add(mark);
  } catch (e) {
    console.error("source visit", e);
  }
}

/** The table since a moment (null: from the start): each door's visitors, new accounts and paid orders. */
export async function loadSources(since: string | null): Promise<SourceRow[]> {
  const first = since ? riyadhDay(Date.parse(since)) : "0000-00-00";
  const [{ data: rows }, orders] = await Promise.all([
    db().from("jawad_settings").select("key,value").gte("key", srcKey(first)).lte("key", srcKey("9999-99-99")).like("key", `${SRC_PREFIX}%`).order("key").limit(1000),
    (async () => {
      // the orders' own source (migration 0090): where the column is missing, the table shows visits and accounts only
      let q = db().from("credit_orders").select("source,price_sar,created_at").eq("status", "confirmed").limit(1000);
      if (since) q = q.gte("created_at", since);
      const { data, error } = await q;
      return error || !data ? [] : (data as { source: unknown; price_sar: number }[]).map((o) => ({ source: o.source && typeof o.source === "object" && !Array.isArray(o.source) ? (o.source as Record<string, string>) : null, sar: Number(o.price_sar) || 0 }));
    })(),
  ]);
  const days = ((rows ?? []) as { value: unknown }[]).map((r) => readSourceDay(r.value)).filter((d): d is SourceDay => !!d);
  return sumSources(days, orders);
}
