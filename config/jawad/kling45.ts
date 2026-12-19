// «الجواد الذكي!» | JAWAD AI — Kling 4.5 (fal.ai «kling/v4.5-preview», December 2026): the pure part — ids, endpoints,
// prices and lengths. Shared by the registry (config/jawad/generators.ts), the server (src/lib/jawad/server/kling45.ts),
// the film maker's draft → final flow and tests/jawad/kling45.test.ts.
//
// Checked on 2026-12-20 against fal's OpenAPI schemas (kling/v4.5-preview/{text-to-video,image-to-video,draft-to-video}):
// 3–45 s; 480p («Draft Mode») or 1080p; text-to-video takes aspect_ratio (auto · 16:9 · 9:16 · 1:1 · 4:3 · 3:4 · 21:9);
// image-to-video takes start_image_url and/or end_image_url (named @image_1 / @image_2 in the prompt) and follows their
// shape; no sound, no negative prompt, no reference pictures. A 480p result returns a draft_id that draft-to-video turns into
// the same shot at 1080p within 14 days. Prices: $0.049 a second at 480p, $0.197 a second at 1080p and for draft-to-video.

export const K45_ID = "kling-4.5";
export const K45_FINAL_ID = "kling-4.5-final";
export const K45_CHECKED = "2026-12-20";
export const K45_BASE = "kling/v4.5-preview";
export const K45_USD = { "480p": 0.049, "1080p": 0.197 } as const;
export const K45_RES = ["480p", "1080p"] as const;
export const K45_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "21:9"];
export const K45_MIN_S = 3;
export const K45_MAX_S = 45;
/** A draft can be finished at 1080p for 14 days after it was made. */
export const K45_DRAFT_DAYS = 14;

/** The output length sent: 3 to 45 seconds. */
export const k45Sec = (s: Record<string, unknown>) => Math.max(K45_MIN_S, Math.min(K45_MAX_S, Math.round(Number(s.duration) || 5)));
/** 480p is the cheap draft; anything else is 1080p. */
export const k45Res = (s: Record<string, unknown>): "480p" | "1080p" => (s.resolution === "480p" ? "480p" : "1080p");
export const k45Usd = (s: Record<string, unknown>) => k45Sec(s) * K45_USD[k45Res(s)];
/** Finishing a draft bills its seconds at the 1080p rate. */
export const k45FinalUsd = (s: Record<string, unknown>) => k45Sec(s) * K45_USD["1080p"];
/** Whether a finished job can still be turned into its 1080p version. */
export const k45DraftOpen = (job: { generator_id: string; status: string; finished_at?: string | null; provider_units?: Record<string, unknown> | null }, now = Date.now()) =>
  job.generator_id === K45_ID &&
  job.status === "succeeded" &&
  typeof job.provider_units?.draftId === "string" &&
  !!job.finished_at &&
  now - new Date(job.finished_at).getTime() < K45_DRAFT_DAYS * 86_400_000 - 3_600_000;
