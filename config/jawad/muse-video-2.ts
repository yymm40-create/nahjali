// «الجواد الذكي!» | JAWAD AI — Meta Muse Video 2 (on fal.ai since 2026-12-16): the pure part — ids, the five fal endpoints,
// the price per second and the reference names. Shared by the registry (config/jawad/generators.ts), the server
// (src/lib/jawad/server/muse-video-2.ts) and tests/jawad/muse-video-2.test.ts.
//
// Checked on 2026-12-18 against fal's pages (https://fal.ai/models/meta/muse-video-2/<endpoint>/llms.txt): 720p only, 4–30 s,
// sound always made with the picture, 6 aspect ratios. $0.08 per second of video made; video-to-video and continue-video
// also bill $0.08 per second of the input video processed (continue-video sends only the clip's last 30 s). Image and audio
// references are not billed. fal ran a 50% launch promotion until 1 January 2027; we price at the published $0.08 rate.

export const MV2_ID = "muse-video-2";
export const MV2_EDIT_ID = "muse-video-2-edit";
export const MV2_CHECKED = "2026-12-18";
export const MV2_BASE = "meta/muse-video-2";
export const MV2_SECOND_USD = 0.08;
export const MV2_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
export const MV2_MIN_S = 4;
export const MV2_MAX_S = 30;
/** References are named «@Image1», «@Video1», «@Audio1» in the prompt, in the order they are sent. */
export const mv2RefName = (kind: string, n: number) => `${kind[0].toUpperCase()}${kind.slice(1)}${n}`;

type Ref = { kind: string; durationMs?: number | null };
/** The output length sent: 4 to 30 seconds. */
export const mv2Sec = (s: Record<string, unknown>) => Math.max(MV2_MIN_S, Math.min(MV2_MAX_S, Math.round(Number(s.duration) || 5)));
/** «عدّل المقطع» (video-to-video) or «كمّل المقطع» (continue-video). */
export const mv2Task = (s: Record<string, unknown>) => (s.task === "extend" ? "extend" : "edit");
/** Seconds of input video fal processes: every video for an edit; only the first clip's last 30 s for a continuation. */
export const mv2InputSec = (s: Record<string, unknown>, refs: Ref[]) => {
  const videos = refs.filter((r) => r.kind === "video").map((r) => (r.durationMs ?? 0) / 1000);
  const sec = mv2Task(s) === "extend" ? Math.min(30, videos[0] ?? 0) : videos.reduce((a, b) => a + b, 0);
  return Math.ceil(sec - 1e-9);
};
export const mv2Usd = (s: Record<string, unknown>) => mv2Sec(s) * MV2_SECOND_USD;
export const mv2EditUsd = (s: Record<string, unknown>, refs: Ref[]) => (mv2Sec(s) + mv2InputSec(s, refs)) * MV2_SECOND_USD;
