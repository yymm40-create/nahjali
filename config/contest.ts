// «المسابقة» (the owner, 25 December 2026): the film contest (/jawad-ai/contest) opened from the judging page with a title, a prize line, a
// start and an end, and two conditions he can switch — a card payment during it, and the public link of the work. CLOSED by default with
// no prize and no dates (the owner writes his own). Until he opens it the first time the page stays as it was: reached by its link
// alone, with no conditions. Pure (the pages, the server and the tests share it).

export interface ContestSettings {
  open: boolean;
  title: string;
  /** the prize, in the owner's words ("" until he writes it) */
  prize: string;
  /** ISO moments, or null */
  startsAt: string | null;
  endsAt: string | null;
  /** «شحن خلال فترة المسابقة» */
  needPay: boolean;
  /** one card payment of at least this many riyals */
  minSar: number;
  /** «رابط النشر» */
  needLink: boolean;
  /** he opened it at least once: from then on, closed means closed */
  used: boolean;
}

export const CONTEST = { path: "/jawad-ai/contest", judge: "/jawad-ai/contest/judge", key: "contest", linkPrefix: "contest:link:", title: "مسابقة الفيلم السينمائي", maxSar: 1000 } as const;

export const DEFAULT_CONTEST: ContestSettings = { open: false, title: CONTEST.title, prize: "", startsAt: null, endsAt: null, needPay: true, minSar: 10, needLink: true, used: false };

const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");
const moment = (v: unknown) => (typeof v === "string" && Number.isFinite(Date.parse(v)) ? new Date(v).toISOString() : null);

/** The saved settings, checked. */
export function readContest(raw: unknown): ContestSettings {
  const v = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const d = DEFAULT_CONTEST;
  const min = Number(v.minSar);
  return {
    open: v.open === true,
    title: text(v.title, 80) || d.title,
    prize: text(v.prize, 200),
    startsAt: moment(v.startsAt),
    endsAt: moment(v.endsAt),
    needPay: typeof v.needPay === "boolean" ? v.needPay : d.needPay,
    minSar: Number.isFinite(min) && min >= 1 && min <= CONTEST.maxSar ? min : d.minSar,
    needLink: typeof v.needLink === "boolean" ? v.needLink : d.needLink,
    used: v.used === true || v.open === true,
  };
}

/** What stops the owner from opening it as it is, in words ("" = nothing). */
export function whyNotOpen(s: ContestSettings, now = Date.now()): string {
  if (!s.prize) return "اكتب الجائزة قبل ما تفتح المسابقة.";
  if (!s.startsAt || !s.endsAt) return "حدد وقت البداية والنهاية قبل ما تفتح المسابقة.";
  if (Date.parse(s.endsAt) <= Date.parse(s.startsAt)) return "النهاية لازم تكون بعد البداية.";
  if (Date.parse(s.endsAt) <= now) return "وقت النهاية فات. حدد وقت جاي.";
  return "";
}

/** legacy: never opened, the old link-only page · closed · soon · running · ended */
export type ContestPhase = "legacy" | "closed" | "soon" | "running" | "ended";
export function contestPhase(s: ContestSettings, now = Date.now()): ContestPhase {
  if (!s.open) return s.used ? "closed" : "legacy";
  if (!s.startsAt || !s.endsAt) return "closed";
  if (now < Date.parse(s.startsAt)) return "soon";
  return now < Date.parse(s.endsAt) ? "running" : "ended";
}

/** One paid card payment of at least the amount, inside the contest's time. */
export const paidInside = (payments: readonly { amount: number; at: string }[], s: Pick<ContestSettings, "startsAt" | "endsAt" | "minSar">): boolean => {
  if (!s.startsAt || !s.endsAt) return false;
  const [from, to] = [Date.parse(s.startsAt), Date.parse(s.endsAt)];
  return payments.some((p) => p.amount >= Math.round(s.minSar * 100) && Date.parse(p.at) >= from && Date.parse(p.at) < to);
};

/** Why this entry is refused now, in words ("" = it may enter). `link`: already checked by postLink. */
export function entryRefusal(s: ContestSettings, has: { paid: boolean; link: string }, now = Date.now()): string {
  const phase = contestPhase(s, now);
  if (phase === "legacy") return "";
  if (phase === "closed") return "المسابقة مقفلة الحين.";
  if (phase === "soon") return "المسابقة ما بدت للحين.";
  if (phase === "ended") return "انتهى وقت المسابقة.";
  if (s.needPay && !has.paid) return "باقي شرط الشحن: اشحن رصيدك بالبطاقة خلال فترة المسابقة وارجع.";
  if (s.needLink && !has.link) return "حط رابط العمل بعد ما تنشره في انستغرام أو تيك توك أو إكس أو يوتيوب.";
  return "";
}

// the pages of a post (not a profile, not the site's front page) on each network
const POSTS: { hosts: RegExp; path: RegExp }[] = [
  { hosts: /^(www\.|m\.)?instagram\.com$/, path: /^\/([\w.]+\/)?(p|reel|reels|tv)\/[\w-]+|^\/share\/([\w]+\/)?[\w-]+/ },
  { hosts: /^(www\.|m\.)?tiktok\.com$/, path: /^\/@[\w.]+\/(video|photo)\/\d+|^\/t\/\w+/ },
  { hosts: /^(vm|vt)\.tiktok\.com$/, path: /^\/\w+/ },
  { hosts: /^(www\.|mobile\.|m\.)?(x|twitter)\.com$/, path: /^\/\w+(\/web)?\/status\/\d+/ },
  { hosts: /^(www\.|m\.)?youtube\.com$/, path: /^\/(shorts|live)\/[\w-]+/ },
  { hosts: /^youtu\.be$/, path: /^\/[\w-]+/ },
];

/** The public link of a post on Instagram, TikTok, X or YouTube, tidied (https, no tracking); "" when it is not one. */
export function postLink(raw: unknown): string {
  const s = typeof raw === "string" ? raw.trim() : "";
  if (!s || s.length > 500 || /\s/.test(s)) return "";
  let u: URL;
  try {
    u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
  } catch {
    return "";
  }
  if (u.username || u.password || u.port) return "";
  const host = u.hostname.toLowerCase();
  if (/^(www\.|m\.)?youtube\.com$/.test(host) && u.pathname === "/watch") {
    const v = u.searchParams.get("v") ?? "";
    return /^[\w-]{6,20}$/.test(v) ? `https://${host}/watch?v=${v}` : "";
  }
  return POSTS.some((p) => p.hosts.test(host) && p.path.test(u.pathname)) ? `https://${host}${u.pathname}` : "";
}

// the owner's date boxes are Riyadh time (UTC+3 all year)
const RIYADH = 3 * 3600_000;
export const toRiyadhInput = (iso: string | null) => (iso ? new Date(Date.parse(iso) + RIYADH).toISOString().slice(0, 16) : "");
export const fromRiyadhInput = (v: string) => (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? new Date(`${v.slice(0, 16)}:00+03:00`).toISOString() : null);
