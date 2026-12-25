// «من وين جاو» (/admin/stats, 25 December 2026): which door each visitor of الجواد came through — Instagram, a search, a
// friend's invite, WhatsApp — and how many of them made an account, so the owner sees which content brings people, not only
// how many came. The browser already keeps the first touch in the «jw_src» cookie (src/lib/track.ts); the visit beacon reads
// it and one row a day in jawad_settings («src:<day>») counts each visitor once and each new account once. Pure.

export interface SourceDay {
  rev: number;
  /** the visitors counted today (their random ids): each is counted once */
  seen: string[];
  /** the new accounts counted today */
  users: string[];
  /** source id → visitors and new accounts */
  by: Record<string, { v: number; n: number }>;
}

export const SRC_PREFIX = "src:";
export const srcKey = (day: string) => `${SRC_PREFIX}${day}`;
/** A day's row stops counting new visitors past this (its size stays small); far above a real day. */
export const SRC_MAX_SEEN = 6000;

const NAMES: Record<string, string> = {
  instagram: "انستغرام",
  tiktok: "تيك توك",
  youtube: "يوتيوب",
  google: "بحث قوقل",
  bing: "بحث بينق",
  whatsapp: "واتساب",
  telegram: "تيليجرام",
  x: "إكس (تويتر)",
  facebook: "فيسبوك",
  snapchat: "سناب شات",
  threads: "ثريدز",
  chatgpt: "شات جي بي تي",
  claude: "كلاود",
  invite: "دعوة صديق (ادعُ واربح)",
  direct: "مباشر أو ما انعرف",
};
const RULES: [RegExp, string][] = [
  [/instagram|^ig$/, "instagram"],
  [/tiktok/, "tiktok"],
  [/youtube|youtu\.be|^yt$/, "youtube"],
  [/google/, "google"],
  [/bing/, "bing"],
  [/whatsapp|wa\.me|^wa$/, "whatsapp"],
  [/telegram|^t\.me$/, "telegram"],
  [/twitter|^x\.com$|^t\.co$|^x$/, "x"],
  [/facebook|^fb$|^meta$|fb\.com/, "facebook"],
  [/snapchat|^snap$/, "snapchat"],
  [/threads/, "threads"],
  [/chatgpt|openai/, "chatgpt"],
  [/claude/, "claude"],
];

/** The door a first touch names, as an id: a known network, «invite» for a person's link, the site's own name otherwise. */
export function sourceId(src: Record<string, string> | null | undefined): string {
  if (!src) return "direct";
  const paid = /^(paid|cpc|ppc|ads?|paid_social)$/i.test(src.utm_medium ?? "") ? ":ad" : "";
  const raw = (src.utm_source || src.ref || "").trim().toLowerCase();
  if (!raw) return src.fbclid ? "facebook:ad" : src.ttclid ? "tiktok:ad" : src.sccid ? "snapchat:ad" : "direct";
  for (const [re, id] of RULES) if (re.test(raw)) return id + paid;
  // «ادعُ واربح»: ?ref=<username> has no dot; a site's name has one
  if (!src.utm_source && !raw.includes(".") && /^[\p{L}\p{N}_-]{2,40}$/u.test(raw)) return "invite";
  return raw.replace(/[^\p{L}\p{N}._-]/gu, "").slice(0, 40) + paid || "direct";
}

/** The name the owner reads for a source id. */
export function sourceName(id: string): string {
  const [base, ad] = id.split(":");
  return (NAMES[base] ?? base) + (ad ? " (إعلان مدفوع)" : "");
}

/** The «jw_src» cookie as the browser sent it (JSON, URL-encoded), or null. */
export function readSourceCookie(value: string | undefined | null): Record<string, string> | null {
  if (!value) return null;
  try {
    let v = value;
    try {
      v = decodeURIComponent(value);
    } catch {
      /* already plain */
    }
    const o = JSON.parse(v) as unknown;
    if (!o || typeof o !== "object" || Array.isArray(o)) return null;
    const out: Record<string, string> = {};
    for (const [k, x] of Object.entries(o as Record<string, unknown>)) if (typeof x === "string" && k.length <= 20) out[k] = x.slice(0, 100);
    return out;
  } catch {
    return null;
  }
}

export const readSourceDay = (raw: unknown): SourceDay | null => {
  const v = raw && typeof raw === "object" ? (raw as Partial<SourceDay>) : null;
  return v && Array.isArray(v.seen) && Array.isArray(v.users) && v.by && typeof v.by === "object" ? { rev: Number(v.rev) || 0, seen: v.seen, users: v.users, by: v.by } : null;
};

/**
 * The day's row after this visit, or null when it changes nothing (the visitor and the account are counted already).
 * `newUser`: the account's id when it was made in the last day.
 */
export function noteVisit(day: SourceDay | null, visitor: string, id: string, newUser: string | null = null): SourceDay | null {
  const d: SourceDay = day ? { rev: day.rev, seen: [...day.seen], users: [...day.users], by: { ...day.by } } : { rev: 0, seen: [], users: [], by: {} };
  const firstVisit = !d.seen.includes(visitor) && d.seen.length < SRC_MAX_SEEN;
  const firstAccount = !!newUser && !d.users.includes(newUser);
  if (!firstVisit && !firstAccount) return null;
  const cur = d.by[id] ?? { v: 0, n: 0 };
  d.by[id] = { v: cur.v + (firstVisit ? 1 : 0), n: cur.n + (firstAccount ? 1 : 0) };
  if (firstVisit) d.seen.push(visitor);
  if (firstAccount) d.users.push(newUser!);
  d.rev++;
  return d;
}

export interface SourceRow {
  id: string;
  name: string;
  visitors: number;
  accounts: number;
  /** confirmed top-ups and courses whose order kept this source */
  paid: number;
  sar: number;
}

/** The days' rows and the paid orders' sources as one table, the busiest door first. */
export function sumSources(days: readonly SourceDay[], orders: readonly { source: Record<string, string> | null; sar: number }[] = []): SourceRow[] {
  const rows = new Map<string, SourceRow>();
  const row = (id: string) => rows.get(id) ?? rows.set(id, { id, name: sourceName(id), visitors: 0, accounts: 0, paid: 0, sar: 0 }).get(id)!;
  for (const d of days)
    for (const [id, c] of Object.entries(d.by)) {
      const r = row(id);
      r.visitors += Number(c?.v) || 0;
      r.accounts += Number(c?.n) || 0;
    }
  for (const o of orders) {
    const r = row(sourceId(o.source));
    r.paid++;
    r.sar += Number(o.sar) || 0;
  }
  return [...rows.values()].sort((a, b) => b.visitors - a.visitors || b.accounts - a.accounts || b.sar - a.sar);
}
