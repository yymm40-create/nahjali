// «الجواد الذكي!» | JAWAD AI — PixVerse V7 (on fal.ai since 2026-12-15): the pure part — id, the three fal endpoints, the
// price per second and the reference names. Shared by the registry (config/jawad/generators.ts), the server
// (src/lib/jawad/server/pixverse-v7.ts) and tests/jawad/pixverse-v7.test.ts.
//
// Checked on 2026-12-15 against fal's pages (https://fal.ai/models/pixverse/v7/{text,image,reference}-to-video/llms.txt):
// per second by resolution — $0.03552 (480p) · $0.07104 (720p) · $0.14208 (1080p) · $0.26640 (2K); sound is included at no
// charge; image and audio references are free; in «reference» mode the reference VIDEOS' combined length is billed with
// the output, the sum rounded up to the next whole second. 3–60 s, 8 aspect ratios, prompt up to 2,048 UTF-8 bytes.

export const PV7_ID = "pixverse-v7";
export const PV7_CHECKED = "2026-12-15";
export const PV7_BASE = "pixverse/v7";
export const PV7_RESOLUTIONS = ["480p", "720p", "1080p", "2k"] as const;
export const PV7_SECOND_USD: Record<string, number> = { "480p": 0.03552, "720p": 0.07104, "1080p": 0.14208, "2k": 0.2664 };
export const PV7_RES_LABEL: Record<string, string> = { "480p": "480p", "720p": "720p", "1080p": "1080p", "2k": "2K" };
export const PV7_RATIOS = ["16:9", "9:16", "1:1", "4:3", "3:4", "3:2", "2:3", "21:9"];
export const PV7_PROMPT_BYTES = 2048;
export const PV7_MIN_S = 3;
export const PV7_MAX_S = 60;
/** What the model is told to call the n-th reference of a kind (the prompt says «@image1», «@video1», «@audio1»). */
export const pv7RefName = (kind: string, n: number) => `${kind}${n}`;

/** The prompt's size in UTF-8 bytes (the provider counts bytes, not letters: an Arabic letter is two). */
export const pv7PromptBytes = (text: string) => new TextEncoder().encode(text).length;
const res = (v: unknown) => (PV7_SECOND_USD[String(v)] != null ? String(v) : "720p");
/** The output length sent: 3 to 60 seconds. */
export const pv7Sec = (s: Record<string, unknown>) => Math.max(PV7_MIN_S, Math.min(PV7_MAX_S, Math.round(Number(s.duration) || 5)));
/** Seconds of every reference video together. */
export const pv7RefVideoMs = (refs: { kind: string; durationMs?: number | null }[]) => refs.filter((r) => r.kind === "video").reduce((a, r) => a + (r.durationMs ?? 0), 0);
/** Seconds billed: the output plus the reference videos (references mode only), the sum rounded up. */
export const pv7BilledSec = (s: Record<string, unknown>, refs: { kind: string; durationMs?: number | null }[], references: boolean) =>
  Math.ceil(pv7Sec(s) + (references ? pv7RefVideoMs(refs) / 1000 : 0) - 1e-9);
export const pv7Usd = (s: Record<string, unknown>, refs: { kind: string; durationMs?: number | null }[], references: boolean) => pv7BilledSec(s, refs, references) * PV7_SECOND_USD[res(s.resolution)];
export const pv7Res = res;
