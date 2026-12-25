// «المولّد واقف مؤقتًا» on the server (config/jawad/breaker.ts): the state of each generator is one row in jawad_settings
// («breaker:<generator id>»), written when the platform's own account refuses it and removed when a generation goes through.
// Nothing here ever throws: a pause is a kindness, never a reason for a generation to fail. Server only.

import { createAdminClient } from "@/lib/supabase/admin";
import { afterFault, breakerKey, isPaused, readBreaker, type BreakerState } from "@config/jawad/breaker";

const db = () => createAdminClient();

/** What this server instance read lately (a few seconds): the check runs before every generation. */
const seen = new Map<string, { at: number; state: BreakerState | null }>();
const FRESH_MS = 8_000;

async function load(generatorId: string): Promise<BreakerState | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", breakerKey(generatorId)).maybeSingle();
  if (error) throw error;
  return readBreaker(data?.value);
}

/** Is this generator paused now? (false when it cannot be read) */
export async function generatorPaused(generatorId: string, now = Date.now()): Promise<boolean> {
  try {
    const hit = seen.get(generatorId);
    if (hit && now - hit.at < FRESH_MS) return isPaused(hit.state, now);
    const state = await load(generatorId);
    seen.set(generatorId, { at: now, state });
    return isPaused(state, now);
  } catch (e) {
    console.error("breaker read", generatorId, e);
    return false;
  }
}

/** The platform's own account refused this generator. */
export async function noteGeneratorFault(generatorId: string, now = Date.now()): Promise<void> {
  try {
    const next = afterFault(await load(generatorId), now);
    const { error } = await db().from("jawad_settings").upsert({ key: breakerKey(generatorId), value: next, updated_at: new Date(now).toISOString(), updated_by: "breaker" });
    if (error) throw error;
    seen.set(generatorId, { at: now, state: next });
  } catch (e) {
    console.error("breaker fault", generatorId, e);
  }
}

/** A generation went through: whatever was counted against the generator is gone. */
export async function noteGeneratorOk(generatorId: string): Promise<void> {
  try {
    const hit = seen.get(generatorId);
    // nothing was ever counted against it, as far as this instance read a moment ago: no write for every success
    if (hit && !hit.state && Date.now() - hit.at < 60_000) return;
    const { error } = await db().from("jawad_settings").delete().eq("key", breakerKey(generatorId));
    if (error) throw error;
    seen.set(generatorId, { at: Date.now(), state: null });
  } catch (e) {
    console.error("breaker ok", generatorId, e);
  }
}
