// Records kept in jawad_settings under a shared prefix («refby:<user>», «cardpay:<payment>»…): all of them, however many (the
// database answers a thousand rows at a time). Server only.

import { createAdminClient } from "@/lib/supabase/admin";

const PAGE = 1000;

/** Every row whose key starts with `prefix`; `where` keeps those whose value has this text in this field. */
export async function settingsRows<T>(prefix: string, where?: { field: string; is: string }): Promise<{ id: string; value: T }[]> {
  const out: { id: string; value: T }[] = [];
  for (let from = 0; ; from += PAGE) {
    let q = createAdminClient().from("jawad_settings").select("key,value").like("key", `${prefix}%`);
    if (where) q = q.eq(`value->>${where.field}`, where.is);
    const { data, error } = await q.order("key").range(from, from + PAGE - 1);
    if (error) throw error;
    for (const r of (data ?? []) as { key: string; value: T }[]) out.push({ id: r.key.slice(prefix.length), value: r.value });
    if ((data?.length ?? 0) < PAGE) return out;
  }
}
