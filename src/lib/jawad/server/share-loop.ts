// The sharing loop's count (config/jawad/share-loop.ts): one row of jawad_settings per Riyadh day with how many visitors opened
// a shared work and how many pressed «اصنع مثلها». Numbers only, nothing about who. Server only.

import { createAdminClient } from "@/lib/supabase/admin";
import { riyadhDay } from "@config/jawad/guest-try";
import { SHARE_DAY_PREFIX, shareDayKey, tallyShares, type ShareDay, type ShareEvent } from "@config/jawad/share-loop";

const db = () => createAdminClient();

/** Adds one, from the revision that was read. In a crowd a count that keeps losing its turn is dropped: it is only a statistic. */
export async function countShare(event: ShareEvent, now = Date.now()): Promise<boolean> {
  const key = shareDayKey(riyadhDay(now));
  for (let i = 0; i < 6; i++) {
    const { data, error } = await db().from("jawad_settings").select("value").eq("key", key).maybeSingle();
    if (error) return false;
    const old = (data?.value as ShareDay | undefined) ?? null;
    const value: ShareDay = { rev: (old?.rev ?? 0) + 1, view: old?.view ?? 0, press: old?.press ?? 0 };
    value[event]++;
    const row = { value, updated_at: new Date(now).toISOString(), updated_by: "share-loop" };
    if (old) {
      const { data: done, error: e } = await db().from("jawad_settings").update(row).eq("key", key).eq("value->>rev", String(old.rev)).select("key");
      if (e) return false;
      if (done?.length) return true;
    } else {
      const { error: e } = await db().from("jawad_settings").insert({ key, ...row });
      if (!e) return true;
      if (e.code !== "23505") return false;
    }
    await new Promise((r) => setTimeout(r, 15 + Math.random() * 60 * (i + 1)));
  }
  return false;
}

/** The numbers since a moment, by whole days (null: from the beginning). */
export async function shareStats(since: string | null) {
  let q = db().from("jawad_settings").select("value").like("key", `${SHARE_DAY_PREFIX}%`).order("key", { ascending: false }).limit(1000);
  if (since) q = q.gte("key", shareDayKey(riyadhDay(Date.parse(since))));
  const { data, error } = await q;
  if (error) throw error;
  return tallyShares((data ?? []).map((r) => r.value as ShareDay));
}
