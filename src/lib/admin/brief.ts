// «☀️ تقرير الصباح»: what happened in a Riyadh day (or the 7 / 30 days ending with it) beside the same span just before, read
// straight from the tables the other owner's pages read, and the one Telegram message a day. The arithmetic and the rules are in
// brief-rules.ts. A source that could not be read gives null, never a zero. Server only.

import { ownerChat, telegramFull, tgSend } from "@/lib/course/telegram";
import { faultProvider } from "@/lib/platform-fault-alert";
import { computeProfit } from "@/lib/profit";
import { settingsRows } from "@/lib/settings-rows";
import { branchOf } from "@/lib/spend";
import { splitSites } from "@/lib/stats-sites";
import { createAdminClient, listAllUsers } from "@/lib/supabase/admin";
import { FUNNELS } from "@config/feature-use";
import { costly, dayKey, GUEST_TRY, tallyTries, type TryDay } from "@config/jawad/guest-try";
import { REF_JOIN, REF_PAY, type Commission, type Join } from "@config/referral";
import { isAdmin, SITE_URL } from "@config/site";
import { briefMessage, causeOf, groupFailures, inSpan, jobProvider, needsOf, refusingNow, spansOf, yesterday, type Brief, type BriefDays, type FailedJob, type Money, type Numbers, type Refusal, type Span } from "./brief-rules";

const PAGE = 1000;
const db = () => createAdminClient();

/** Every row of a query, a page at a time. Throws when a page can't be read: half the rows would be a wrong number. */
async function every<T>(q: (from: number, to: number) => PromiseLike<{ data: unknown; error: unknown }>): Promise<T[]> {
  const out: T[] = [];
  // eight pages together, until one of them is not full
  for (let from = 0; ; from += 8 * PAGE) {
    const pages = await Promise.all(Array.from({ length: from ? 8 : 1 }, (_, i) => (from ? from - 7 * PAGE + i * PAGE : 0)).map((a) => q(a, a + PAGE - 1)));
    for (const p of pages) {
      if (p.error) throw p.error;
      out.push(...((p.data ?? []) as T[]));
    }
    if (((pages.at(-1)!.data as T[] | null) ?? []).length < PAGE) return out;
  }
}

/** A source of the brief: its failure is logged and the number is «not read», the rest goes on. */
const orNull = <T>(what: string, p: Promise<T>): Promise<T | null> =>
  p.catch((e) => {
    console.error("brief", what, e);
    return null;
  });

type Visit = { visitor: string; user_id: string | null; path: string; created_at: string };
type Job = FailedJob & { user_id: string; status: string; created_at: string };
type OrderRow = { id: string; user_id: string | null; email: string; status: string; created_at: string };

interface Raw {
  visits: Visit[] | null;
  users: { id: string; email?: string; created_at: string }[] | null;
  jobs: Job[] | null;
  /** person → the moment of their first generation ever, when it is in the time read */
  first: Map<string, string> | null;
  tries: { day: string; value: TryDay }[] | null;
  orders: OrderRow[] | null;
  joins: Join[] | null;
  pays: { value: Commission; updated_at: string }[] | null;
  uses: { day: string; user_id: string; feature: string }[] | null;
}

/** Of the people who generated in the time read, those who never did before it, with the moment of their first one. */
async function firstEver(jobs: readonly Job[], users: Raw["users"], from: string): Promise<Map<string, string>> {
  const first = new Map<string, string>();
  for (const j of jobs) if (j.status === "succeeded" && !(Date.parse(first.get(j.user_id) ?? "") <= Date.parse(j.created_at))) first.set(j.user_id, j.created_at);
  // an account made inside the time read has nothing before it
  const made = new Map((users ?? []).map((u) => [u.id, u.created_at]));
  const ask = [...first.keys()].filter((id) => !(Date.parse(made.get(id) ?? "") >= Date.parse(from)));
  for (let i = 0; i < ask.length; i += 20)
    await Promise.all(
      ask.slice(i, i + 20).map(async (id) => {
        const { data, error } = await db().from("jawad_jobs").select("id").eq("user_id", id).eq("status", "succeeded").lt("created_at", from).not("idempotency_key", "like", "guest-try-%").limit(1);
        if (error) throw error;
        if (data?.length) first.delete(id);
      }),
    );
  return first;
}

async function readAll(from: Span, to: Span): Promise<Raw> {
  const a = from.from;
  const z = to.to;
  const orders = (table: "credit_orders" | "course_orders") =>
    every<OrderRow>((f, t) => db().from(table).select("id,user_id,email,status,created_at").gte("created_at", a).lt("created_at", z).order("created_at").order("id").range(f, t));
  const [visits, users, jobs, tries, credit, course, joins, pays, uses] = await Promise.all([
    orNull("visits", every<Visit>((f, t) => db().from("site_visits").select("visitor,user_id,path,created_at").gte("created_at", a).lt("created_at", z).order("id").range(f, t))),
    orNull("users", listAllUsers()),
    orNull(
      "jobs",
      // the visitor's free picture enters the account as a finished job: it is counted on its own, not as a generation
      every<Job>((f, t) =>
        db().from("jawad_jobs").select("user_id,provider,status,error_message,error_detail,created_at").gte("created_at", a).lt("created_at", z).in("status", ["succeeded", "failed"]).not("idempotency_key", "like", "guest-try-%").order("created_at").order("id").range(f, t),
      ),
    ),
    orNull(
      "guest tries",
      (async () => {
        const { data, error } = await db().from("jawad_settings").select("key,value").gte("key", dayKey(from.first)).lte("key", dayKey(to.last)).order("key");
        if (error) throw error;
        return ((data ?? []) as { key: string; value: TryDay }[]).map((r) => ({ day: r.key.slice(-10), value: r.value }));
      })(),
    ),
    orNull("credit orders", orders("credit_orders")),
    orNull("course orders", orders("course_orders")),
    orNull("invites", settingsRows<Join>(REF_JOIN).then((rows) => rows.map((r) => r.value))),
    orNull("invite payments", every<{ value: Commission; updated_at: string }>((f, t) => db().from("jawad_settings").select("value,updated_at").like("key", `${REF_PAY}%`).gte("updated_at", a).lt("updated_at", z).order("key").range(f, t))),
    orNull(
      "film funnel",
      every<{ day: string; user_id: string; feature: string }>((f, t) =>
        db().from("jawad_feature_use").select("day,user_id,feature").gte("day", from.first).lte("day", to.last).in("feature", FUNNELS.film.flatMap((s) => s.any)).order("day").order("user_id").order("feature").range(f, t),
      ),
    ),
  ]);
  const first = jobs && (await orNull("first generations", firstEver(jobs, users, a)));
  return { visits, users, jobs, first, tries, orders: credit && course ? [...credit, ...course] : null, joins, pays, uses };
}

/** The numbers of one span out of the rows read. Pure. */
export function numbersOf(r: Raw, s: Span, now = Date.now()): Numbers {
  // the owners' own work is not the people's
  const owners = new Set((r.users ?? []).filter((u) => isAdmin(u.email)).map((u) => u.id));
  const jobs = r.jobs?.filter((j) => inSpan(j.created_at, s)) ?? null;
  const visits = r.visits?.filter((v) => inSpan(v.created_at, s)) ?? null;
  const site = visits && splitSites(visits, (r.users ?? []).filter((u) => inSpan(u.created_at, s)).map((u) => u.id));
  const tries = r.tries?.filter((t) => t.day >= s.first && t.day <= s.last).map((t) => t.value) ?? null;
  const tally = tries && tallyTries(tries, null, now);
  const orders = r.orders?.filter((o) => inSpan(o.created_at, s) && !isAdmin(o.email)) ?? null;
  const buyer = (o: OrderRow) => o.user_id ?? (o.email || o.id);
  const finished = new Set(orders?.filter((o) => o.status === "confirmed" || o.status === "transferred").map(buyer));
  const uses = r.uses?.filter((u) => u.day >= s.first && u.day <= s.last && !owners.has(u.user_id)) ?? null;
  return {
    visitors: site?.jawad.visitors ?? null,
    loginVisitors: site?.jawad.loginVisitors ?? null,
    newAccounts: site && r.users ? site.jawad.newUsers : null,
    newUnknown: site && r.users ? site.newUnknown : null,
    guest: tally && {
      made: tally.tries,
      shown: tally.shown,
      saved: tally.saved,
      kept: tally.kept,
      capped: tries!.some((d) => (d.tries ?? []).filter((t) => costly(t, now)).length >= GUEST_TRY.perDay || (d.tries ?? []).length >= GUEST_TRY.rowsPerDay),
    },
    firstMakers: r.first && [...r.first].filter(([id, at]) => inSpan(at, s) && !owners.has(id)).length,
    makers: jobs && new Set(jobs.filter((j) => j.status === "succeeded" && !owners.has(j.user_id)).map((j) => j.user_id)).size,
    failures: jobs && groupFailures(jobs.filter((j) => j.status === "failed"), jobs.filter((j) => j.status === "succeeded").length),
    unfinished: orders && new Set(orders.filter((o) => o.status === "started").map(buyer).filter((b) => !finished.has(b))).size,
    invites: r.joins && r.pays && { joined: r.joins.filter((j) => inSpan(j.at, s)).length, paid: new Set(r.pays.filter((p) => inSpan(p.updated_at, s)).map((p) => p.value.user)).size },
    film: uses && FUNNELS.film.map((step) => ({ label: step.label, people: new Set(uses.filter((u) => (step.any as string[]).includes(u.feature)).map((u) => u.user_id)).size })),
  };
}

async function moneyOf(s: Span): Promise<Money> {
  const p = await computeProfit(s.from, s.to);
  const kinds = [
    { label: "💳 شحن الرصيد", halalas: p.topups, count: p.topupsCount },
    { label: "🎓 الدورات", halalas: p.courses, count: p.coursesCount },
    ...p.other.kinds.map((k) => ({ label: k.label, halalas: k.halalas, count: k.count })),
  ].filter((k) => k.count > 0);
  return { income: p.income, count: kinds.reduce((n, k) => n + k.count, 0), kinds, peopleCost: p.peopleCost, ownersCost: p.ownersCost, net: p.net, unknown: p.other.unknown };
}

/** Robots that only Claude answers: a cost of theirs after a refusal says the account works again. */
const CLAUDE_ONLY = new Set(["محادثة جواد", "الذكاء الإسلامي", "لأجل المهدي"]);

/** The providers whose account refused in the last day with nothing of theirs going through since. */
async function refusing(now: number): Promise<Refusal[]> {
  const since = new Date(now - 86400_000).toISOString();
  const [jobs, alerts, costs] = await Promise.all([
    every<Job & { finished_at: string | null }>((f, t) =>
      db().from("jawad_jobs").select("provider,status,error_message,error_detail,created_at,finished_at").gte("created_at", since).in("status", ["succeeded", "failed"]).not("idempotency_key", "like", "guest-try-%").order("created_at").order("id").range(f, t),
    ),
    // the robots' refusals leave no job: the alert the owner got is their record (platform-fault-alert.ts)
    every<{ key: string; value: { at?: string; why?: string } }>((f, t) => db().from("jawad_settings").select("key,value").like("key", "faultalert:%").gte("updated_at", since).order("key").range(f, t)),
    every<{ label: string | null; created_at: string }>((f, t) => db().from("site_costs").select("label,created_at").gte("created_at", since).order("created_at").order("ref").range(f, t)).catch(() => []),
  ]);
  const refusals: Refusal[] = alerts.map((a) => ({ id: a.key.split(":")[1], name: faultProvider(a.value.why ?? "").name, at: a.value.at ?? since }));
  for (const j of jobs) {
    const c = j.status === "failed" ? causeOf(j).provider : undefined;
    if (c) refusals.push({ ...c, at: j.finished_at ?? j.created_at });
  }
  const ok = [
    ...jobs.filter((j) => j.status === "succeeded").map((j) => ({ id: jobProvider(j.provider).id, at: j.created_at })),
    ...costs.filter((c) => CLAUDE_ONLY.has(branchOf(c.label))).map((c) => ({ id: "anthropic", at: c.created_at })),
  ];
  return refusingNow(refusals, ok);
}

/** Everything of «تقرير الصباح» for the `days` days ending with `day` (yesterday when not said), each number beside the span before. */
export async function loadBrief(days: BriefDays = 1, day = yesterday(), at = Date.now()): Promise<Brief> {
  const { now, before } = spansOf(day, days);
  const [raw, stopped, money] = await Promise.all([
    readAll(before, now),
    orNull("refusing", refusing(at)),
    // one after the other: both may read the same old payments from Moyasar
    (async () => ({ now: await orNull("money", moneyOf(now)), prev: await orNull("money before", moneyOf(before)) }))(),
  ]);
  const today = numbersOf(raw, spansOf(day, 1).now, at);
  return {
    days,
    span: now,
    before,
    now: { ...numbersOf(raw, now, at), money: money.now },
    prev: { ...numbersOf(raw, before, at), money: money.prev },
    needs: needsOf(today, stopped ?? [], at),
    unsure: !stopped || !today.failures || today.newAccounts === null || today.unfinished === null || !today.guest,
  };
}

// ───────── the message ─────────

export const BRIEF_LINK = `${SITE_URL}/jawad-ai/admin/brief`;
/** The key a day's message claims: only its writer sends it. */
export const briefKey = (day: string) => `brief:${day}`;

/** Sends yesterday's message now (the page's button). Throws when Telegram refuses. */
export async function sendBrief(day = yesterday()): Promise<void> {
  await tgSend(ownerChat(), briefMessage(await loadBrief(1, day), BRIEF_LINK));
}

/** The morning's message, once a day however often it is called. Never throws. */
export async function morningBrief(now = Date.now()): Promise<"sent" | "already" | "off" | "failed"> {
  try {
    if (!telegramFull()) return "off";
    const day = yesterday(now);
    const key = briefKey(day);
    const { error } = await db().from("jawad_settings").insert({ key, value: { at: new Date(now).toISOString() }, updated_by: "brief" });
    if (error) {
      if (error.code === "23505") return "already";
      throw error;
    }
    try {
      await sendBrief(day);
      return "sent";
    } catch (e) {
      // not sent: the day is free again for another call
      await db().from("jawad_settings").delete().eq("key", key);
      throw e;
    }
  } catch (e) {
    console.error("morning brief", e);
    return "failed";
  }
}
