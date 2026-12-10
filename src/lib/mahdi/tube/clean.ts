// «المهدي تيوب» — what the owner sends, checked. The page builds a project (the source, the kind, the parts and their
// cuts, the words); the server never trusts it: every value is cleaned here and the parts are checked again against the
// kind's limit. Pure (the route turns a refusal into the Arabic answer).

import { checkParts } from "./split";
import { TUBE_COVER_RE, TUBE_FILE_RE, TUBE_LIMITS, type TubeKind, type TubePoint, type TubeSource } from "./types";

export type Cleaned<T> = { ok: true; value: T } | { ok: false; error: string };

export interface TubePartInput {
  partNo: number;
  title: string;
  startSec: number;
  endSec: number;
  points: TubePoint[];
}

export interface TubeInput {
  title: string;
  about: string;
  kind: TubeKind;
  speaker: string;
  topic: string;
  source: TubeSource;
  youtubeId: string | null;
  filePath: string | null;
  coverPath: string | null;
  durationSec: number;
  published: boolean;
  parts: TubePartInput[];
}

export interface TubePatch {
  title?: string;
  about?: string;
  speaker?: string;
  topic?: string;
  published?: boolean;
  sortOrder?: number;
  /** a part's name and its key moments (its times never change after saving) */
  parts?: { id: string; title?: string; points?: unknown }[];
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const YT_ID = /^[A-Za-z0-9_-]{11}$/;
const bad = (error: string): { ok: false; error: string } => ({ ok: false, error });
const obj = (v: unknown): Record<string, unknown> | null => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null);

/** One line: control and invisible characters out, spaces collapsed, cut at `max` letters. */
export function tubeLine(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  return [...v.replace(/[\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim()].slice(0, max).join("");
}

/** Several lines (the «عن المقطع» words). */
export function tubeText(v: unknown, max: number): string {
  if (typeof v !== "string") return "";
  const s = v
    .replace(/\r\n?/g, "\n")
    .replace(/[\p{Cc}\p{Cf}]/gu, (c) => (c === "\n" ? c : " "))
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
  return [...s].slice(0, max).join("");
}

const whole = (v: unknown): number | null => (typeof v === "number" && Number.isInteger(v) ? v : null);

/**
 * «أهم اللحظات» of one part: whole seconds inside the part, a few words each, in order, no second twice. Anything else
 * is dropped quietly (a moment is a bonus, never a reason to refuse the save).
 */
export function cleanPoints(v: unknown, startSec: number, endSec: number): TubePoint[] {
  if (!Array.isArray(v)) return [];
  const seen = new Set<number>();
  const out: TubePoint[] = [];
  for (const raw of v) {
    const p = obj(raw);
    const at = whole(p?.at);
    const text = tubeLine(p?.text, TUBE_LIMITS.pointText);
    if (at === null || !text || at < startSec || at >= endSec || seen.has(at)) continue;
    seen.add(at);
    out.push({ at, text });
  }
  return out.sort((a, b) => a.at - b.at).slice(0, TUBE_LIMITS.pointsPerPart);
}

/** The owner's new project, cleaned and checked — or why it is refused. */
export function cleanTubeInput(body: unknown): Cleaned<TubeInput> {
  const b = obj(body);
  if (!b) return bad("البيانات غير صحيحة.");
  const title = tubeLine(b.title, TUBE_LIMITS.title);
  if (!title) return bad("اكتب عنوان المقطع.");
  const kind = b.kind === "short" || b.kind === "long" ? b.kind : null;
  if (!kind) return bad("اختر: قصير أو طويل.");
  const source = b.source === "youtube" || b.source === "file" ? b.source : null;
  if (!source) return bad("اختر مصدر المقطع: رابط يوتيوب أو ملف.");
  const youtubeId = source === "youtube" && typeof b.youtubeId === "string" && YT_ID.test(b.youtubeId) ? b.youtubeId : null;
  if (source === "youtube" && !youtubeId) return bad("رابط يوتيوب غير صحيح.");
  const filePath = source === "file" && typeof b.filePath === "string" && TUBE_FILE_RE.test(b.filePath) ? b.filePath : null;
  if (source === "file" && !filePath) return bad("ارفع ملف المقطع أول.");
  const coverPath = source === "file" && typeof b.coverPath === "string" && TUBE_COVER_RE.test(b.coverPath) ? b.coverPath : null;
  const durationSec = whole(b.durationSec);
  if (durationSec === null || durationSec < 1) return bad("طول المقطع غير معروف.");
  if (durationSec > TUBE_LIMITS.maxDuration) return bad("المقطع أطول من 12 ساعة.");

  const rawParts = Array.isArray(b.parts) ? b.parts.slice(0, TUBE_LIMITS.maxParts + 1) : [];
  const spans = rawParts.map((raw) => {
    const p = obj(raw);
    return { startSec: whole(p?.startSec) ?? -1, endSec: whole(p?.endSec) ?? -1, title: p?.title, points: p?.points };
  });
  const wrong = checkParts(spans, kind, durationSec);
  if (wrong) return bad(wrong);
  const parts: TubePartInput[] = spans.map((p, i) => ({
    partNo: i + 1,
    title: tubeLine(p.title, TUBE_LIMITS.partTitle),
    startSec: p.startSec,
    endSec: p.endSec,
    points: cleanPoints(p.points, p.startSec, p.endSec),
  }));

  return {
    ok: true,
    value: {
      title,
      about: tubeText(b.about, TUBE_LIMITS.about),
      kind,
      speaker: tubeLine(b.speaker, TUBE_LIMITS.speaker),
      topic: tubeLine(b.topic, TUBE_LIMITS.topic),
      source,
      youtubeId,
      filePath,
      coverPath,
      durationSec,
      published: b.published !== false,
      parts,
    },
  };
}

/** The owner's edit of a saved project: only what was sent changes. The parts' points are cleaned by the server, which knows each part's times. */
export function cleanTubePatch(body: unknown): Cleaned<TubePatch> {
  const b = obj(body);
  if (!b) return bad("البيانات غير صحيحة.");
  const out: TubePatch = {};
  if ("title" in b) {
    const title = tubeLine(b.title, TUBE_LIMITS.title);
    if (!title) return bad("اكتب عنوان المقطع.");
    out.title = title;
  }
  if ("about" in b) out.about = tubeText(b.about, TUBE_LIMITS.about);
  if ("speaker" in b) out.speaker = tubeLine(b.speaker, TUBE_LIMITS.speaker);
  if ("topic" in b) out.topic = tubeLine(b.topic, TUBE_LIMITS.topic);
  if ("published" in b) {
    if (typeof b.published !== "boolean") return bad("البيانات غير صحيحة.");
    out.published = b.published;
  }
  if ("sortOrder" in b) {
    const n = whole(b.sortOrder);
    if (n === null || n < -100000 || n > 100000) return bad("البيانات غير صحيحة.");
    out.sortOrder = n;
  }
  if ("parts" in b) {
    if (!Array.isArray(b.parts) || b.parts.length > TUBE_LIMITS.maxParts) return bad("البيانات غير صحيحة.");
    const parts: NonNullable<TubePatch["parts"]> = [];
    for (const raw of b.parts) {
      const p = obj(raw);
      if (!p || typeof p.id !== "string" || !UUID.test(p.id)) return bad("البيانات غير صحيحة.");
      parts.push({ id: p.id, ...("title" in p ? { title: tubeLine(p.title, TUBE_LIMITS.partTitle) } : {}), ...("points" in p ? { points: p.points } : {}) });
    }
    out.parts = parts;
  }
  if (!Object.keys(out).length) return bad("ما في شي يتغيّر.");
  return { ok: true, value: out };
}

/**
 * «أهم اللحظات» are typed once for the whole source; each goes to the part that plays its second. `outside` are the
 * moments no part plays (in a stretch the owner cut out): the page says so instead of dropping them in silence.
 */
export function pointsByPart(points: readonly TubePoint[], parts: readonly { startSec: number; endSec: number }[]): { byPart: TubePoint[][]; outside: TubePoint[] } {
  const byPart: TubePoint[][] = parts.map(() => []);
  const outside: TubePoint[] = [];
  for (const p of points) {
    const i = parts.findIndex((x) => p.at >= x.startSec && p.at < x.endSec);
    if (i < 0) outside.push(p);
    else byPart[i].push(p);
  }
  return { byPart, outside };
}
