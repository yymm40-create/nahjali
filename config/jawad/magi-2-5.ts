// «الجواد الذكي!» | JAWAD AI — MAGI-2.5 (Sand AI, released 28 December 2026): the pure part — ids, limits, prices and
// reference names. Shared by the registry (config/jawad/generators.ts), the server (src/lib/jawad/server/magi.ts sends it
// through src/lib/jawad/server/providers/sand.ts) and tests/jawad/magi-2-5.test.ts.
//
// Checked on 2027-01-01 on both partners' API pages: 1080p only, 4–30 s, sound made with the picture when asked, references
// up to 50 pictures, 10 videos (30 s in all) and 10 sounds (30 s in all), never billed. The first partner takes $0.08 a second
// of video made, the second $0.10. The site's price stands on the first one's; the real cost kept is the one of whoever made it.

export const MAGI_ID = "magi-2-5";
export const MAGI_EDIT_ID = "magi-2-5-edit";
export const MAGI_CHECKED = "2027-01-01";
/** What the site's price stands on: USD per second of video made. */
export const MAGI_SECOND_USD = 0.08;
/** What each partner really takes per second. */
export const MAGI_PARTNER_USD = { p1: 0.08, p2: 0.1 } as const;
export type MagiPartner = keyof typeof MAGI_PARTNER_USD;
export const MAGI_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
export const MAGI_MIN_S = 4;
export const MAGI_MAX_S = 30;
/** The shorter of the two partners' limits (20,000 and 15,000 characters), so either can take it. */
export const MAGI_PROMPT_MAX = 15_000;
export const MAGI_MAX_IMAGES = 50;
export const MAGI_MAX_VIDEOS = 10;
export const MAGI_MAX_AUDIOS = 10;
/** References are named «@image_1», «@video_1», «@audio_1» in the prompt, in the order they are sent. */
export const magiRefName = (kind: string, n: number) => `${kind}_${n}`;

type Ref = { kind: string; durationMs?: number | null };
export const magiSec = (s: Record<string, unknown>) => Math.max(MAGI_MIN_S, Math.min(MAGI_MAX_S, Math.round(Number(s.duration) || 5)));
/** «عدّل المقطع» or «كمّل المقطع». */
export const magiTask = (s: Record<string, unknown>) => (s.task === "extend" ? "extend" : "edit");
/** The clip's own seconds, rounded up (an edit is as long as its clip, and billed so). */
const clipSec = (refs: Ref[]) => Math.min(MAGI_MAX_S, Math.ceil((refs.find((r) => r.kind === "video")?.durationMs ?? 0) / 1000 - 1e-9));
/** Seconds billed: an edit bills its clip's seconds (at least 4 at the first partner, 2 at the second); the rest, what is made. */
export const magiEditSec = (s: Record<string, unknown>, refs: Ref[], partner: MagiPartner = "p1") =>
  magiTask(s) === "extend" ? magiSec(s) : Math.max(partner === "p1" ? 4 : 2, clipSec(refs));
export const magiUsd = (s: Record<string, unknown>) => magiSec(s) * MAGI_SECOND_USD;
export const magiEditUsd = (s: Record<string, unknown>, refs: Ref[]) => magiEditSec(s, refs) * MAGI_SECOND_USD;
