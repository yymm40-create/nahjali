/**
 * A page that reads its work again every few seconds gets each file under a newly signed link, and a <video> whose link
 * changes starts over: it never plays while anything is being made (the owner, 1 January 2027: «ليش الفيديو مايشتغل»).
 * So the link a file came with first stays for as long as it is good.
 */
const GOOD_FOR = 50 * 60_000; // (they are signed for an hour)

const SIGNED = /^https?:\/\/\S+[?&](X-Amz-Signature|token)=/;
/** The link without its signature (a link that downloads the file is another one than the link that plays it). */
const fileOf = (url: string) => url.replace(/(X-Amz-[\w-]+|token)=[^&]*&?/g, "");

export class SteadyLinks {
  private kept = new Map<string, { url: string; at: number }>();

  /** The same value, with every signed link in it the one first given for its file. */
  hold<T>(value: T, now = Date.now()): T {
    const walk = (v: unknown): unknown => {
      if (typeof v === "string") return this.link(v, now);
      if (Array.isArray(v)) return v.map(walk);
      if (v && typeof v === "object") return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, walk(x)]));
      return v;
    };
    return walk(value) as T;
  }

  private link(v: string, now: number): string {
    if (!SIGNED.test(v)) return v;
    const old = this.kept.get(fileOf(v));
    if (old && now - old.at < GOOD_FOR) return old.url;
    this.kept.set(fileOf(v), { url: v, at: now });
    return v;
  }

  /** A file that would not load: whether its link has run out (then it is let go, and reading the work again brings a new one). */
  ranOut(url: string, now = Date.now()): boolean {
    const old = this.kept.get(fileOf(url));
    if (!old || now - old.at < GOOD_FOR) return false;
    this.kept.clear();
    return true;
  }
}
