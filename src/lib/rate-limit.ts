// How many requests one address may send: a first wall against floods, password-guessing of the secret codes, and
// someone spending the site's paid services in a loop. Counted in the memory of each server instance (no database
// round-trip on every request), so it is a guard, not an exact count; Vercel's own firewall can add a global one.

export interface Rule {
  /** a name for the bucket (one count per rule and address) */
  key: string;
  max: number;
  windowMs: number;
}

/** The rules a request falls under, strictest first; none for what must never be limited (the timers, the webhooks). */
export function rulesFor(path: string, method: string): Rule[] {
  if (!path.startsWith("/api/")) return [];
  // the scheduled jobs and the notification dispatcher are called by Vercel and carry their own secret
  if (path.startsWith("/api/cron/") || path === "/api/islamic/cron" || path === "/api/mahdi/notifications/dispatch" || path === "/api/course/telegram") return [];
  // «الجواد في كلاود وشات جي بي تي»: every Claude / ChatGPT person reaches us from the same few addresses of theirs, so a
  // limit per address would stop all of them together; each call carries the person's own token instead
  if (path === "/api/mcp" || path.startsWith("/api/mcp/")) return [];
  const out: Rule[] = [];
  // the secret codes: a few tries, then a pause (guessing a code takes millions)
  if (path === "/api/access/code" && method === "POST") out.push({ key: "code", max: 8, windowMs: 10 * 60_000 });
  // «كود الدورة» in the anime studio: written once, a few tries at most
  if (path === "/api/film/anime/course-seconds" && method === "POST") out.push({ key: "course-seconds", max: 12, windowMs: 10 * 60_000 });
  // the course's payment: a person starts an order and presses «تم التحويل» a few times, never dozens (each press can buzz the owner's phone)
  if ((path === "/api/course/order" || path === "/api/course/moyasar" || path === "/api/course/code" || path === "/api/course/friend" || path === "/api/course/transferred" || path === "/api/credits/order" || path === "/api/credits/transferred") && method === "POST") out.push({ key: "course", max: 20, windowMs: 10 * 60_000 });
  // «ادفع بالمبلغ اللي تبيه» (/api/pay) is open without sign-in: each press makes a Moyasar invoice, so a few, never a flood
  if (path === "/api/pay" && method === "POST") out.push({ key: "pay", max: 15, windowMs: 10 * 60_000 });
  // «صفحة الدفع»: each return or webhook reads one payment from Moyasar — a buyer comes back once or twice, Moyasar retries a few times
  if ((path === "/api/checkout/return" && method === "GET") || (path === "/api/checkout/webhook" && method === "POST")) out.push({ key: "checkout", max: 30, windowMs: 10 * 60_000 });
  // «تابي» and «تمارا»: a buyer checks and starts a few times; their webhooks all come from the same few addresses
  if ((path === "/api/checkout/bnpl" && method === "POST") || (path === "/api/checkout/bnpl/return" && method === "GET")) out.push({ key: "bnpl", max: 40, windowMs: 10 * 60_000 });
  if (path === "/api/checkout/bnpl/webhook") out.push({ key: "bnpl-hook", max: 300, windowMs: 10 * 60_000 });
  // the password of the hidden «الخطيب الذكي»: a few tries, then a pause
  if (path === "/api/khateeb/enter" && method === "POST") out.push({ key: "khateeb", max: 8, windowMs: 10 * 60_000 });
  // «تصويت محبوبة الباري» is open without sign-in: a few votes from a home, never a flood (the server also counts per hour)
  if (path === "/api/mahdi/vote" && method === "POST") out.push({ key: "vote", max: 20, windowMs: 10 * 60_000 });
  // «عباس سبع القنطرة» (the coach of «الصحة العلوية») is free for the person: a conversation, never a flood
  if (path === "/api/mahdi/health/coach" && method === "POST") out.push({ key: "coach", max: 30, windowMs: 10 * 60_000 });
  if (path === "/api/mahdi/health/meal" && method === "POST") out.push({ key: "meal", max: 40, windowMs: 10 * 60_000 });
  // «الطالب الذكي» before signing in: a conversation with its pictures, never a flood (the server counts what is answered)
  if (path.startsWith("/api/jawad/student/guest") && method === "POST") out.push({ key: "student-guest", max: 300, windowMs: 10 * 60_000 });
  // «تجربة قبل التسجيل»: one picture a visitor, and the press that saves it (the server counts; asking for it is a GET)
  if (path === "/api/jawad/guest-try" && method === "POST") out.push({ key: "guest-try", max: 20, windowMs: 10 * 60_000 });
  // a shared work opened by a visitor, and «اصنع مثلها» pressed (the owner's count): a few per person, one phone network holds many
  if (path === "/api/jawad/share-loop" && method === "POST") out.push({ key: "share-loop", max: 60, windowMs: 10 * 60_000 });
  // the anime studio's idea on its way to the phone's own browser, before signing in: once or twice a person
  if (path === "/api/film/anime/draft" && method === "POST") out.push({ key: "anime-draft", max: 20, windowMs: 10 * 60_000 });
  // «رابط مراجعة للعميل» is open without sign-in: a client comments a few times a minute, never a flood (the server also
  // counts each address per link per hour)
  if (path.startsWith("/api/review/") && method === "POST") out.push({ key: "review", max: 20, windowMs: 5 * 60_000 });
  // a page opened (the owner's statistics): one per page, never a flood
  if (path === "/api/visit") out.push({ key: "visit", max: 60, windowMs: 60_000 });
  // the features used (the owner's «استخدام المزايا»): a batch every few seconds at most
  if (path === "/api/feature-use") out.push({ key: "feature-use", max: 60, windowMs: 60_000 });
  // a game's player reports an error it hit: a few, never a flood (anyone with a game's link can)
  if (path.startsWith("/api/games/play/") && method === "POST") out.push({ key: "game-error", max: 10, windowMs: 10 * 60_000 });
  // what costs money (Claude, pictures, videos, voices): plenty for a person, a wall for a script
  const paid = ["/api/film/", "/api/jawad/", "/api/games/", "/api/booklet/", "/api/islamic/ask", "/api/content/", "/api/mahdi/assistant", "/api/orders"];
  // (a big video goes up in parts, each signed by the editor's project route: a fast line asks for several a second)
  const parts = path.startsWith("/api/jawad/editor/projects/");
  if (method !== "GET" && !parts && paid.some((p) => path.startsWith(p))) out.push({ key: "paid", max: 90, windowMs: 60_000 });
  // everything else (the pages' polling and the parts of a big upload included)
  out.push({ key: "api", max: 900, windowMs: 60_000 });
  return out;
}

type Hit = { count: number; reset: number };
const hits = new Map<string, Hit>();

/** Counts one request; returns the seconds to wait when a rule is over its limit, else 0. */
export function take(ip: string, rules: Rule[], now = Date.now()): number {
  if (hits.size > 50_000) for (const [k, h] of hits) if (h.reset <= now) hits.delete(k);
  let wait = 0;
  for (const r of rules) {
    const k = `${r.key}:${ip}`;
    let h = hits.get(k);
    if (!h || h.reset <= now) {
      h = { count: 0, reset: now + r.windowMs };
      hits.set(k, h);
    }
    h.count++;
    if (h.count > r.max) wait = Math.max(wait, Math.ceil((h.reset - now) / 1000));
  }
  return wait;
}

/** The caller's address as Vercel reports it. */
export const clientIp = (h: Headers) => h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";

/** One home's IPv6 addresses change by the minute: its network (the first half) is what is counted. */
export function network(ip: string) {
  if (!ip.includes(":") || /^::ffff:\d+\./i.test(ip)) return ip.replace(/^::ffff:/i, "");
  const [head, tail] = ip.split("::");
  const a = head ? head.split(":") : [];
  const b = tail ? tail.split(":") : [];
  const full = ip.includes("::") ? [...a, ...Array<string>(Math.max(0, 8 - a.length - b.length)).fill("0"), ...b] : a;
  return full.slice(0, 4).map((x) => x.replace(/^0+(?=.)/, "").toLowerCase()).join(":");
}

/** For the tests: forget every count. */
export const resetLimits = () => hits.clear();
