// «تجربة قبل التسجيل»: the picture a visitor gets on the front page before signing in, and its way into the account. The
// rules and the words are in config/jawad/guest-try.ts. Server only.
//
// • Who a visitor is: a random id in a signed, httpOnly cookie, and a keyed hash of their address and the day (the address
//   itself is never stored or logged).
// • What is counted: one row of jawad_settings per Riyadh day («guest-try:<day>») holds that day's tries. It is changed only
//   from the revision that was read, so two presses at the same moment never pass a limit; a row that cannot be read gives
//   nothing free.
// • The picture: written after the answer (the page asks until it is there), kept under guest-try/<day>/ in the platform's
//   bucket; signing in copies it into the person's own works as a finished job that cost them nothing, and as their free
//   first picture when they have one.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { after } from "next/server";
import { UserError } from "@/lib/api";
import { freeFor } from "@/lib/jawad/server/access";
import { signupFreeImageAvailable } from "@/lib/jawad/server/free-image";
import { countUse } from "@/lib/feature-use";
import { loadPricing, logCost } from "@/lib/coins";
import { isPublicOpen } from "@/lib/launch";
import { network } from "@/lib/rate-limit";
import { storage } from "@/lib/storage";
import { createAdminClient } from "@/lib/supabase/admin";
import { generatorById, GPT_IMAGE_2_ID, GPT_IMAGE_2_SIZES } from "@config/jawad/generators";
import { MAX_ACTIVE_JOBS } from "@config/jawad/brand";
import { cleanIdea, dayKey, dayOfGuest, GUEST_TRY, isGuestId, lastTry, missed, riyadhDay, tallyTries, TRY_PREFIX, TRY_WORDS, tryStop, type GuestTryStats, type GuestTryView, type Try, type TryDay } from "@config/jawad/guest-try";
import { ProviderError, providerUserId } from "./providers/common";
import { openaiImage } from "./providers/openai";
import { JAWAD_BUCKET, loadRuntime } from "./runtime";
import { generatorPaused, noteGeneratorFault, noteGeneratorOk } from "./breaker";
import { isPlatformFault, reportFailure } from "@/lib/platform-fault";

const db = () => createAdminClient();

// ───────────────────────────── who the visitor is ─────────────────────────────

const secret = () => process.env.JAWAD_WEBHOOK_SECRET || createHmac("sha256", process.env.SUPABASE_SERVICE_ROLE_KEY ?? "").update("guest-try").digest("hex");
const mac = (what: string) => createHmac("sha256", secret()).update(`guest-try:${what}`).digest("hex").slice(0, 40);
const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

const newId = (now: number) => `${riyadhDay(now).replace(/-/g, "")}${randomBytes(12).toString("hex")}`;
export const tryCookie = (id: string) => `${id}.${mac(`cookie:${id}`)}`;
export function readTryCookie(v: string | undefined): string | null {
  const [id, sig] = String(v ?? "").split(".");
  return isGuestId(id) && sig && same(sig, mac(`cookie:${id}`)) ? id : null;
}
export const tryCookieOptions = { httpOnly: true, sameSite: "lax" as const, secure: process.env.NODE_ENV === "production", path: "/", maxAge: GUEST_TRY.cookieDays * 86400 };
export const tryGuestId = async () => readTryCookie((await cookies()).get(GUEST_TRY.cookie)?.value);

/** The picture's way to sign-in, which may end in another browser (Instagram's own one refuses Google's sign-in). */
export function tryHandoff(id: string, now = Date.now()) {
  const until = (now + GUEST_TRY.handoffMs).toString(36);
  return `${id}.${until}.${mac(`handoff:${id}:${until}`)}`;
}
export function readTryHandoff(v: string | null | undefined, now = Date.now()): string | null {
  const [id, until, sig] = String(v ?? "").split(".");
  return isGuestId(id) && until && sig && same(sig, mac(`handoff:${id}:${until}`)) && parseInt(until, 36) > now ? id : null;
}

/** The box is on: its switch, the site open to everyone, and the generator working. */
export async function guestTryOpen(): Promise<boolean> {
  if (!GUEST_TRY.on || !(await isPublicOpen())) return false;
  if (!(await loadRuntime()).generators.some((g) => g.id === GPT_IMAGE_2_ID && g.live)) return false;
  // «المولّد واقف مؤقتًا»: while the platform's account is refusing this generator, a visitor is not invited to press and fail
  return !(await generatorPaused(GPT_IMAGE_2_ID));
}

// ───────────────────────────── the day's row ─────────────────────────────

async function readDay(day: string): Promise<TryDay | null> {
  const { data, error } = await db().from("jawad_settings").select("value").eq("key", dayKey(day)).maybeSingle();
  if (error) throw error;
  const v = data?.value as TryDay | undefined;
  return v && Array.isArray(v.tries) ? v : null;
}

/** Changes a day's row from the revision read (again from the start when someone else was first). `change` returns false to leave it as it is. */
async function changeDay(day: string, change: (d: TryDay) => boolean): Promise<void> {
  for (let i = 0; i < 12; i++) {
    const old = await readDay(day);
    const next: TryDay = old ? structuredClone(old) : { rev: 0, tries: [] };
    if (!change(next)) return;
    next.rev++;
    const row = { value: next, updated_at: new Date().toISOString(), updated_by: "guest-try" };
    if (old) {
      const { data, error } = await db().from("jawad_settings").update(row).eq("key", dayKey(day)).eq("value->>rev", String(old.rev)).select("key");
      if (error) throw error;
      if (data?.length) return;
    } else {
      const { error } = await db().from("jawad_settings").insert({ key: dayKey(day), ...row });
      if (!error) return;
      if (error.code !== "23505") throw error;
    }
    await new Promise((r) => setTimeout(r, 20 + Math.random() * 80 * (i + 1)));
  }
  throw new Error("guest try: the day's row is busy");
}
const setTry = (day: string, t: string, patch: Partial<Try>) =>
  changeDay(day, (d) => {
    const x = d.tries.find((y) => y.t === t);
    if (x) Object.assign(x, patch);
    return Boolean(x);
  });

// ───────────────────────────── trying ─────────────────────────────

async function viewOf(id: string, t: Try | null, now = Date.now()): Promise<GuestTryView> {
  if (!t) return { state: "none" };
  if (missed(t, now)) return { state: "again", prompt: t.prompt, message: t.s === "refused" ? TRY_WORDS.refused : TRY_WORDS.failed };
  if (t.s === "making") return { state: "making", prompt: t.prompt };
  if (t.user || !t.path) return { state: "over", why: "used" };
  const { data } = await storage.from(JAWAD_BUCKET).createSignedUrl(t.path, 3600);
  if (!data) throw new Error("guest try: no link to the picture");
  return { state: "ready", prompt: t.prompt, url: data.signedUrl, keep: `${GUEST_TRY.keep}?c=${tryHandoff(id, now)}` };
}

/** Where this visitor's try is now. */
export async function guestTryView(id: string | null): Promise<GuestTryView> {
  return id ? viewOf(id, lastTry(await readDay(dayOfGuest(id)), id)) : { state: "none" };
}

/** Starts the visitor's one picture, or says kindly why not. */
export async function startTry(id: string | null, ip: string, raw: unknown): Promise<{ id: string | null; view: GuestTryView }> {
  const prompt = cleanIdea(raw);
  if (!prompt) throw new UserError(TRY_WORDS.empty);
  const now = Date.now();
  const before = id ? lastTry(await readDay(dayOfGuest(id)), id) : null;
  if (id && before && !missed(before, now)) return { id, view: await viewOf(id, before, now) };
  const day = riyadhDay(now);
  // (a try is kept in the row of the day the id began: one from another day begins again)
  const me = id && dayOfGuest(id) === day ? id : newId(now);
  const t: Try = { t: randomBytes(6).toString("hex"), id: me, ip: mac(`address:${day}:${network(ip)}`), at: new Date(now).toISOString(), s: "making", prompt };
  let stop: ReturnType<typeof tryStop> = null;
  await changeDay(day, (d) => {
    stop = tryStop(d, t, now);
    if (stop) return false;
    d.tries.push(t);
    return true;
  });
  // («used» here: the same visitor pressed twice at once, and the other press is making it)
  if (stop === "used") return { id: me, view: await guestTryView(me) };
  if (stop) return { id, view: { state: "over", why: stop } };
  after(() => makeTry(day, t));
  return { id: me, view: { state: "making", prompt } };
}

/** Whether the provider refused what was asked for its content. */
export const contentRefusal = (e: unknown) => e instanceof ProviderError && e.outcome === "rejected" && /safety|moderation|content.?policy|sensitive|riskcontrol/i.test(e.detail);

/** Makes the picture (one request, never repeated) and writes down what came of it. */
export async function makeTry(day: string, t: Try): Promise<void> {
  let usd: number | undefined;
  let made = false;
  try {
    const def = generatorById(GPT_IMAGE_2_ID)!;
    const { aspect, resolution, quality, count } = GUEST_TRY.settings;
    const r = await openaiImage({ model: def.model.id, prompt: t.prompt, aspect, resolution, quality, count, references: [], user: providerUserId(t.id), timeoutMs: 240_000 });
    made = true;
    usd = r.costUsd ?? def.costUsd({ settings: GUEST_TRY.settings, prompt: t.prompt, refs: [] } as never, def.modes[0]) ?? undefined;
    if (usd) {
      await loadPricing().catch(() => null);
      // (the label's start puts it under «صناعة الصور» in the owner's net profit; no account yet)
      await logCost(null, `guest-try:${t.t}`, "JAWAD AI · تجربة قبل التسجيل", usd);
    }
    const path = `guest-try/${day}/${t.id}-${t.t}.png`;
    const up = await storage.from(JAWAD_BUCKET).upload(path, r.images[0], { contentType: "image/png", upsert: true });
    if (up.error) throw new Error(`storage upload: ${up.error.message}`);
    await setTry(day, t.t, { s: "ready", path, usd });
    await noteGeneratorOk(GPT_IMAGE_2_ID);
  } catch (e) {
    const refused = contentRefusal(e);
    console.error("guest try failed", t.t, e instanceof ProviderError ? e.detail : e);
    // made but not kept, or no answer at all: it may be on our bill, so it still counts for the day
    const lost = made || (e instanceof ProviderError && e.outcome === "unknown");
    // the platform's own account refused: counted against the generator like a signed-in person's failure, and the owner is told
    const why = e instanceof ProviderError ? e.detail : String(e);
    if (isPlatformFault(why)) {
      reportFailure(why);
      await noteGeneratorFault(GPT_IMAGE_2_ID);
    }
    await setTry(day, t.t, { s: refused ? "refused" : "failed", ...(lost ? { lost: true } : {}), ...(usd ? { usd } : {}) }).catch((x) => console.error("guest try row", t.t, x));
  }
}

/** Pressed «احفظها وكمّل». */
export async function markSaved(id: string): Promise<void> {
  const day = dayOfGuest(id);
  await changeDay(day, (d) => {
    const t = lastTry(d, id);
    if (t?.s !== "ready" || t.saved) return false;
    t.saved = true;
    return true;
  });
}

// ───────────────────────────── into the account ─────────────────────────────

/**
 * After signing in: the picture becomes a finished job of the person's own works, once, for one account only. It takes the
 * new account's free first picture (the same claim as the studio's, inside jawad_create_job); an account that has none left
 * still keeps the picture. Every step may be repeated. Returns the works' page, or null when there is nothing to keep.
 */
export async function claimTry(user: { id: string; email?: string | null; created_at?: string }, owner: boolean, id: string): Promise<string | null> {
  const day = dayOfGuest(id);
  let t: Try | null = null;
  await changeDay(day, (d) => {
    const x = lastTry(d, id);
    t = x?.s === "ready" && x.path && (!x.user || x.user === user.id) ? { ...x } : null;
    if (!t || x!.user) return false;
    x!.user = user.id;
    return true;
  });
  const mine = t as Try | null;
  if (!mine?.path) return null;

  const def = generatorById(GPT_IMAGE_2_ID)!;
  const rt = await loadRuntime();
  const section = rt.sections.find((s) => s.id === rt.generators.find((g) => g.id === def.id)?.sectionId);
  if (!section) throw new Error("guest try: the generator has no section");
  const create = (free: boolean) =>
    db().rpc("jawad_create_job", {
      p_job: {
        user_id: user.id,
        idempotency_key: `guest-try-${mine.t}`,
        section_id: section.id,
        generator_id: def.id,
        provider: def.provider.id,
        model_id: def.model.id,
        mode: def.modes[0].id,
        output_kind: "image",
        prompt: mine.prompt,
        inputs: { settings: GUEST_TRY.settings, instructions: "", refStyle: "none", guestTry: true, ...(free ? { signupFreeImage: true } : {}) },
        refs: [],
        price_coins: 0,
        price_breakdown: [{ label: free ? "صورة ترحيبية مجانية" : "تجربة قبل التسجيل", centi: 0 }],
        pricing_version: "",
        cost_usd_estimate: "",
      },
      p_charge: false,
      p_max_active: MAX_ACTIVE_JOBS,
      p_label: "",
    });
  const free = !owner && !(await freeFor(user)) && (await signupFreeImageAvailable(user.id, user.created_at));
  let made = await create(free);
  if (made.error && free && String(made.error.message).includes("JAWAD_FREE_IMAGE_USED")) made = await create(false);
  if (made.error) throw made.error;
  const job = (made.data as { job_id: string; created: boolean; job_status: string }[])[0];
  const works = `${section.path}?tab=works`;
  if (job.job_status === "succeeded") return works;

  // held as being saved, so nothing sends it to the provider
  const held = await db().from("jawad_jobs").update({ status: "saving", submit_state: "accepted", lease_until: new Date(Date.now() + 5 * 60_000).toISOString() }).eq("id", job.job_id).in("status", ["queued", "saving"]);
  if (held.error) throw held.error;
  const path = `${user.id}/outputs/${job.job_id}/0.png`;
  const copied = await storage.from(JAWAD_BUCKET).copy(mine.path, path);
  if (copied.error) throw new Error(`guest try copy: ${copied.error.message}`);
  const [width, height] = GPT_IMAGE_2_SIZES[GUEST_TRY.settings.resolution][GUEST_TRY.settings.aspect];
  const out = await db().from("jawad_outputs").upsert({ job_id: job.job_id, user_id: user.id, kind: "image", idx: 0, storage_path: path, mime: "image/png", bytes: null, width, height, duration_ms: null }, { onConflict: "job_id,idx" });
  if (out.error) throw out.error;
  // its cost was written down when it was made (site_costs): 0 here, or the net profit would count it twice
  const done = await db().rpc("jawad_finish_job", { p_job: job.job_id, p_status: "succeeded", p_error_message: null, p_error_detail: null, p_cost_usd: 0, p_units: { images: 1, guestTry: true }, p_label: "" });
  if (done.error) throw done.error;
  if (done.data) await countUse(user.id, "studio.guest_kept");
  return works;
}

// ───────────────────────────── the owner's numbers, and the daily sweep ─────────────────────────────

export async function guestTryStats(since: string | null): Promise<GuestTryStats> {
  let q = db().from("jawad_settings").select("value").like("key", `${TRY_PREFIX}%`).order("key", { ascending: false }).limit(1000);
  if (since) q = q.gte("key", dayKey(riyadhDay(Date.parse(since))));
  const { data } = await q;
  return tallyTries((data ?? []).map((r) => r.value as TryDay), since);
}

/** Past `keepDays`: the pictures go (a kept one lives in the account), with their words and the addresses' hashes; the numbers stay. */
export async function sweepTries(now = Date.now()): Promise<void> {
  const { data } = await db().from("jawad_settings").select("key,value").like("key", `${TRY_PREFIX}%`).lt("key", dayKey(riyadhDay(now - GUEST_TRY.keepDays * 86400_000))).is("value->>swept", null).limit(20);
  for (const r of (data ?? []) as { key: string; value: TryDay }[]) {
    const paths = r.value.tries.flatMap((t) => (t.path ? [t.path] : []));
    if (paths.length) {
      const { error } = await storage.from(JAWAD_BUCKET).remove(paths);
      if (error) continue;
    }
    await changeDay(r.key.slice(TRY_PREFIX.length), (d) => {
      d.swept = true;
      for (const t of d.tries) {
        delete t.path;
        t.prompt = "";
        t.ip = "";
      }
      return true;
    });
  }
}
