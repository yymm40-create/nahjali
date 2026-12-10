// «المهدي تيوب» — YouTube links. The owner pastes any link of a video (watch, youtu.be, shorts, embed, live); we keep
// its 11-letter id only, and build the picture and the frame's address from it. Pure.

const ID = /^[A-Za-z0-9_-]{11}$/;
const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com", "music.youtube.com", "youtube-nocookie.com", "www.youtube-nocookie.com"]);
/** The frame's site: YouTube's own «no cookies until play» address (the site's policy has no frame rule against it). */
export const YT_FRAME_ORIGIN = "https://www.youtube-nocookie.com";

function parse(raw: string): URL | null {
  const s = raw.trim();
  if (!s || s.length > 500 || /\s/.test(s)) return null;
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    return u.protocol === "https:" || u.protocol === "http:" ? u : null;
  } catch {
    return null;
  }
}

/** The video's id from a YouTube link, or null (any other site, a channel, a playlist with no video). */
export function youtubeIdOf(url: string): string | null {
  const u = parse(url);
  if (!u) return null;
  const host = u.hostname.toLowerCase();
  const path = u.pathname.split("/").filter(Boolean);
  let id: string | null | undefined = null;
  if (host === "youtu.be") id = path[0];
  else if (HOSTS.has(host)) {
    if (path[0] === "watch") id = u.searchParams.get("v");
    else if (["shorts", "embed", "live", "v"].includes(path[0] ?? "")) id = path[1];
  }
  return id && ID.test(id) ? id : null;
}

/** The second a link starts at (`t=90`, `t=1m30s`, `start=90`), or 0. */
export function youtubeStartOf(url: string): number {
  const u = parse(url);
  const raw = u?.searchParams.get("t") ?? u?.searchParams.get("start") ?? "";
  if (/^\d{1,6}s?$/.test(raw)) return Number.parseInt(raw, 10);
  const m = /^(?:(\d{1,2})h)?(?:(\d{1,3})m)?(?:(\d{1,5})s)?$/.exec(raw);
  return m && raw ? Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0) : 0;
}

/** The video's picture (always there, 480×360). */
export const thumbOf = (id: string) => `https://i.ytimg.com/vi/${id}/hqdefault.jpg`;

/** The video on YouTube itself, from a second: «افتح في يوتيوب» when a video refuses to play inside other sites. */
export const watchUrl = (id: string, start = 0) => `https://www.youtube.com/watch?v=${id}${start > 0 ? `&t=${Math.floor(start)}s` : ""}`;

/**
 * The frame's address: the player we can talk to (`enablejsapi`, see TubePlayer), playing inside the page on phones,
 * from `start`; `end` (when > start) stops it there. `origin` is our own site, so the frame answers our messages.
 */
export function embedUrl(id: string, start = 0, end = 0, opts: { origin?: string; autoplay?: boolean } = {}): string {
  const q = new URLSearchParams({ enablejsapi: "1", playsinline: "1", rel: "0" });
  const s = Math.max(0, Math.floor(start));
  if (s > 0) q.set("start", String(s));
  if (end > s) q.set("end", String(Math.floor(end)));
  if (opts.autoplay) q.set("autoplay", "1");
  if (opts.origin) q.set("origin", opts.origin);
  return `${YT_FRAME_ORIGIN}/embed/${id}?${q}`;
}
