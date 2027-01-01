// «☀️ تقرير الصباح» (/admin/brief and the owner's Telegram message at 8): the arithmetic behind it — a day's bounds in Riyadh time,
// the change against the span just before, why a generation failed, the rules of «يحتاج نظرك اليوم», and the message. Pure (the
// loader is src/lib/admin/brief.ts). A number that could not be read is null and is SAID as such: a zero is always a real zero.

import { fmtSar } from "@config/coins";
import { GUEST_TRY } from "@config/jawad/guest-try";
import { isPlatformFault } from "@/lib/platform-fault";
import { faultProvider } from "@/lib/platform-fault-alert";

const DAY = 86400_000;

// ───────── the days ─────────

export type BriefDays = 1 | 7 | 30;
export interface Span {
  /** the first moment in it, and the first moment after it (ISO) */
  from: string;
  to: string;
  /** its first and last day, YYYY-MM-DD in Riyadh */
  first: string;
  last: string;
}

const midnight = (day: string) => Date.parse(`${day}T00:00:00+03:00`);
const riyadhDate = (ms: number) => new Date(ms + 3 * 3600_000).toISOString().slice(0, 10);

/** Yesterday in Riyadh: the last finished day. */
export const yesterday = (now = Date.now()) => riyadhDate(now - DAY);

/** The `days` days ending with `day` (included), and the same number of days just before them. */
export function spansOf(day: string, days: BriefDays): { now: Span; before: Span } {
  const end = midnight(day) + DAY;
  const span = (to: number): Span => ({ from: new Date(to - days * DAY).toISOString(), to: new Date(to).toISOString(), first: riyadhDate(to - days * DAY), last: riyadhDate(to - DAY) });
  return { now: span(end), before: span(end - days * DAY) };
}

/** Is this moment in the span? */
export function inSpan(at: string | null | undefined, s: Span): boolean {
  const t = Date.parse(at ?? "");
  return t >= Date.parse(s.from) && t < Date.parse(s.to);
}

// ───────── the change ─────────

const LRM = "\u200e";
export const num = (n: number) => n.toLocaleString("en");

/**
 * The change against the span before, ready to read: «+25%», «-10%», «مثل قبل»; from nothing (or for money that was or is a
 * loss, where a percent says nothing) «كان 0». "" when either side is not known.
 */
export function changeText(now: number | null | undefined, before: number | null | undefined, show: (n: number) => string = num): string {
  if (now === null || now === undefined || before === null || before === undefined) return "";
  if (now === before) return "مثل قبل";
  if (before <= 0 || now < 0) return `كان ${LRM}${show(before)}${LRM}`;
  const p = Math.round(((now - before) / before) * 100);
  return p === 0 ? "تقريبًا مثل قبل" : `${LRM}${p > 0 ? "+" : ""}${num(p)}%${LRM}`;
}

/** A step as a percent of the step before; null when that says nothing (no step before, or more people than in it). */
export const partOf = (n: number | null, before: number | null): number | null => (n === null || !before || n > before ? null : Math.round((n / before) * 100));

// ───────── why a generation failed ─────────

export type CauseId = "platform" | "refused" | "prompt" | "busy" | "other";
export const CAUSE_LABEL: Record<CauseId, string> = {
  platform: "حساب المنصة عند المزوّد",
  refused: "المزوّد رفض المحتوى",
  prompt: "البرومبت أو المراجع فيها غلط",
  busy: "المزوّد مشغول أو طايح",
  other: "سبب ثاني",
};

export interface FailedJob {
  provider: string;
  error_message: string | null;
  error_detail: string | null;
}

const REFUSED = /Sensitive|PolicyViolation|moderation|safety|content.?policy|content_filter|RiskControl|nsfw|copyright|سياسة المحتوى|حقوق نشر/i;
const LIMITED = /rate.?limit|\b429\b|overloaded|too many requests|مشغول/i;
const PROMPT = /InvalidParameter|MissingParameter|Unsupported|\binvalid|unprocessable|\b(400|413|415|422)\b|too (long|large|short)|غير مقبول|غير مدعوم/i;
const DOWN = /\b(408|500|502|503|504|520|522|524|529)\b|ServiceUnavailable|InternalServiceError|InternalError|ServerError|server_error|\bbusy\b|time.?d?.?out|\bstale\b|\bexpired\b|submission unknown|connection|network|fetch failed|ECONN|socket|انقطع الاتصال|صار خطأ عند المزوّد/i;

/** The job's own provider, for a failure whose words name nobody. */
const JOB_PROVIDER: Record<string, { id: string; name: string }> = {
  fal: { id: "fal", name: "fal.ai" },
  openai: { id: "openai", name: "OpenAI" },
  elevenlabs: { id: "elevenlabs", name: "ElevenLabs" },
  "byteplus-modelark": { id: "byteplus", name: "BytePlus ModelArk (Seedance)" },
  realface: { id: "realface", name: "مزوّد «Seedance وجه واقعي»" },
  sand: { id: "sand", name: "مزوّد MAGI-2.5 (Sand AI)" },
  jawad: { id: "jawad", name: "محرك «صوت الجواد»" },
};
export const jobProvider = (provider: string) => JOB_PROVIDER[provider] ?? { id: provider || "other", name: provider || "مزوّد غير معروف" };

/** Why one generation failed, and at which provider when it is the platform's own account there. */
export function causeOf(j: FailedJob): { cause: CauseId; provider?: { id: string; name: string } } {
  const text = `${j.error_detail ?? ""} ${j.error_message ?? ""}`;
  if (isPlatformFault(text)) {
    // «realface seedance_2 402…» names Seedance, whose account is another one
    const said = j.provider === "realface" ? { id: "other", name: "" } : faultProvider(text);
    return { cause: "platform", provider: said.id === "other" ? jobProvider(j.provider) : { id: said.id, name: said.name } };
  }
  if (REFUSED.test(text)) return { cause: "refused" };
  if (LIMITED.test(text)) return { cause: "busy" };
  if (PROMPT.test(text)) return { cause: "prompt" };
  if (DOWN.test(text)) return { cause: "busy" };
  return { cause: "other" };
}

export interface Failures {
  failed: number;
  /** generations that ended, one way or the other */
  ended: number;
  /** the most first; the platform's account a provider at a time */
  causes: { cause: CauseId; label: string; count: number }[];
}
export function groupFailures(failed: readonly FailedJob[], succeeded: number): Failures {
  const m = new Map<string, { cause: CauseId; label: string; count: number }>();
  for (const j of failed) {
    const c = causeOf(j);
    const label = c.provider ? `${CAUSE_LABEL.platform}: ${c.provider.name}` : CAUSE_LABEL[c.cause];
    const e = m.get(label) ?? { cause: c.cause, label, count: 0 };
    e.count++;
    m.set(label, e);
  }
  return { failed: failed.length, ended: failed.length + succeeded, causes: [...m.values()].sort((a, b) => b.count - a.count) };
}

// ───────── a provider's account refusing right now ─────────

export interface Refusal {
  id: string;
  name: string;
  at: string;
}
/** The providers whose last refusal has no work of theirs that went through after it (`ok`: when work that succeeded was begun). */
export function refusingNow(refusals: readonly Refusal[], ok: readonly { id: string; at: string }[]): Refusal[] {
  const last = new Map<string, Refusal>();
  for (const r of refusals) if (Date.parse(r.at) > Date.parse(last.get(r.id)?.at ?? "1970-01-01")) last.set(r.id, r);
  return [...last.values()].filter((r) => !ok.some((o) => o.id === r.id && Date.parse(o.at) > Date.parse(r.at))).sort((a, b) => b.at.localeCompare(a.at));
}

// ───────── the numbers of one span ─────────

export interface Money {
  /** all in halalas */
  income: number;
  /** payments confirmed */
  count: number;
  kinds: { label: string; halalas: number; count: number }[];
  peopleCost: number;
  ownersCost: number;
  net: number;
  /** card payments whose amount could not be read: not in the income */
  unknown: number;
}

/** null: could not be read (never shown as a zero). */
export interface Numbers {
  visitors: number | null;
  loginVisitors: number | null;
  newAccounts: number | null;
  /** accounts made with no signed-in visit: their site is not known */
  newUnknown: number | null;
  guest: { made: number; shown: number; saved: number; kept: number; capped: boolean } | null;
  /** people whose first generation ever was in the span */
  firstMakers: number | null;
  makers: number | null;
  failures: Failures | null;
  /** people who began a payment and finished none */
  unfinished: number | null;
  invites: { joined: number; paid: number } | null;
  film: { label: string; people: number }[] | null;
}

export interface Brief {
  days: BriefDays;
  span: Span;
  before: Span;
  now: Numbers & { money: Money | null };
  prev: Numbers & { money: Money | null };
  /** «يحتاج نظرك اليوم», about the span's last day */
  needs: string[];
  /** something these rules read could not be read: no line does not mean nothing is wrong */
  unsure: boolean;
}

export interface Step {
  label: string;
  n: number | null;
  prev: number | null;
  /** percent of the step before */
  part: number | null;
}
/** The road from a visit to a payment, one step under the other. */
export function funnelOf(b: Pick<Brief, "now" | "prev">): Step[] {
  const rows: [string, (x: Brief["now"]) => number | null][] = [
    ["زاروا الجواد", (x) => x.visitors],
    ["جرّبوا الصورة المجانية", (x) => x.guest?.made ?? null],
    ["طلعت لهم الصورة", (x) => x.guest?.shown ?? null],
    ["ضغطوا «احفظها»", (x) => x.guest?.saved ?? null],
    ["انحفظت بعد الدخول", (x) => x.guest?.kept ?? null],
    ["فتحوا صفحة الدخول", (x) => x.loginVisitors],
    ["حسابات جديدة", (x) => x.newAccounts],
    ["ولّدوا أول مرة بحياتهم", (x) => x.firstMakers],
    ["دفعات وصلت", (x) => x.money?.count ?? null],
  ];
  return rows.map(([label, f], i) => ({ label, n: f(b.now), prev: f(b.prev), part: i ? partOf(f(b.now), rows[i - 1][1](b.now)) : null }));
}

// ───────── «يحتاج نظرك اليوم» ─────────

export const NEEDS = {
  max: 3,
  /** more failures than this percent of the generations that ended… */
  failPercent: 20,
  /** …out of at least this many (one failure of two is not a rate) */
  failMin: 5,
} as const;

const ago = (at: string, now: number) => {
  const h = Math.floor((now - Date.parse(at)) / 3600_000);
  return h < 1 ? "قبل أقل من ساعة" : h === 1 ? "قبل ساعة" : h === 2 ? "قبل ساعتين" : `قبل ${num(h)} ${h <= 10 ? "ساعات" : "ساعة"}`;
};

/** At most three lines, each one a rule that was crossed with its number, the most urgent first; none when nothing was. */
export function needsOf(day: Numbers, refusing: readonly Refusal[], now = Date.now()): string[] {
  const out: string[] = [];
  if (refusing.length) {
    const platform = day.failures?.causes.filter((c) => c.cause === "platform").reduce((s, c) => s + c.count, 0) ?? 0;
    out.push(`حساب المنصة رافض الشغل عند: ${refusing.map((r) => `${r.name} (آخر رفض ${ago(r.at, now)}، وما شفنا له شغل نجح بعدها)`).join("، ")}${platform ? `. فشل بسبب حساباتنا في اليوم: ${num(platform)}` : ""}`);
  }
  const f = day.failures;
  if (f && f.ended >= NEEDS.failMin && f.failed * 100 > f.ended * NEEDS.failPercent)
    out.push(`فشل ${num(f.failed)} من ${num(f.ended)} توليد (${Math.round((f.failed / f.ended) * 100)}%)، وأكثر سبب: ${f.causes[0].label} (${num(f.causes[0].count)})`);
  // an account whose site is not known may be الجواد's: then it is not «zero»
  if (day.visitors && day.newAccounts === 0 && day.newUnknown === 0) out.push(`دخل الجواد ${num(day.visitors)} زائر وما انفتح ولا حساب جديد`);
  if (day.unfinished) out.push(`بدوا الدفع وما كمّلوا: ${num(day.unfinished)}`);
  if (day.guest?.capped) out.push(`الصور المجانية وصلت حد اليوم (${num(GUEST_TRY.perDay)})، واللي جا بعدها ما قدر يجرّب`);
  return out.slice(0, NEEDS.max);
}

// ───────── the Telegram message ─────────

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const money = (h: number) => `${LRM}${fmtSar(Math.round(h))}${LRM}`;
const UNREAD = "ما انقرت";

export const dayName = (day: string) => new Date(midnight(day)).toLocaleDateString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long" });

/** The one message of the morning (HTML for Telegram): counts only, never a name, an e-mail or a phone. */
export function briefMessage(b: Brief, link: string): string {
  const { now: n, prev: p } = b;
  const withChange = (v: number | null | undefined, before: number | null | undefined, show: (x: number) => string = num) => {
    if (v === null || v === undefined) return UNREAD;
    const c = changeText(v, before, show);
    return `<b>${show(v)}</b>${c ? ` (${c})` : ""}`;
  };
  const f = n.failures;
  return [
    `☀️ <b>تقرير الصباح</b> · ${dayName(b.span.last)}`,
    `👀 زوار الجواد: ${withChange(n.visitors, p.visitors)}`,
    `🎁 صور مجانية طلعت: ${withChange(n.guest?.shown, p.guest?.shown)}${n.guest ? ` · حفظها ${num(n.guest.kept)}` : ""}`,
    `🆕 حسابات جديدة: ${withChange(n.newAccounts, p.newAccounts)}`,
    `✨ ولّدوا أول مرة: ${withChange(n.firstMakers, p.firstMakers)}`,
    `💳 دفعات وصلت: ${withChange(n.money?.count, p.money?.count)}`,
    `💰 الدخل بالريال: ${withChange(n.money?.income, p.money?.income, money)}`,
    `📈 الصافي بالريال: ${withChange(n.money?.net, p.money?.net, money)}`,
    `⚠️ توليدات فشلت: ${withChange(f?.failed, p.failures?.failed)}${f?.failed ? ` من ${num(f.ended)} · أكثر سبب: ${esc(f.causes[0].label)}` : ""}`,
    ...(b.needs.length ? ["", "👁️ <b>يحتاج نظرك اليوم</b>", ...b.needs.map((x) => `• ${esc(x)}`)] : []),
    ...(b.unsure ? ["", "❓ فيه أرقام ما انقرت، فممكن فيه شي ما طلع هنا."] : []),
    "",
    link,
  ].join("\n");
}
