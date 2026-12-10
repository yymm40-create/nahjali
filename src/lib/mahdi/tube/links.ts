// «المهدي تيوب» in the address: the tab and the filters of the list, the part being watched, the short on screen and
// the step of «مقطع جديد» are all kept in the link, so «رجوع», a refresh or a shared link land on the same screen. Pure.

export const TUBE = "/mahdi/tube";

/** A project's watch screen (its first part has the plain link). */
export const watchHref = (projectId: string, partNo = 1) => `${TUBE}/p/${projectId}${partNo > 1 ? `?part=${partNo}` : ""}`;
/** The swipe viewer, opened on one short part. */
export const shortsHref = (videoId?: string) => `${TUBE}/shorts${videoId ? `?at=${videoId}` : ""}`;

/** The uploader's own page («رفعه …»), when they have a username. */
export const uploaderHref = (by: { username: string | null } | null) => (by?.username ? `/mahdi/u/${encodeURIComponent(by.username)}` : null);

export const TUBE_TABS = [
  { key: "short", label: "القصار" },
  { key: "long", label: "الطوال" },
  { key: "saved", label: "محفوظاتي" },
] as const;
export type TubeTab = (typeof TUBE_TABS)[number]["key"];
/** The tab a link opens («القصار» has the plain link). */
export const tubeTabOf = (raw: string | null | undefined): TubeTab => (raw === "long" || raw === "saved" ? raw : "short");

/** A part number from the link, inside 1…total. */
export function partNoOf(raw: string | null | undefined, total: number): number {
  if (!raw || !/^\d{1,3}$/.test(raw)) return 1;
  return Math.min(Math.max(1, Number(raw)), Math.max(1, total));
}

/** The steps of «مقطع جديد», in order. */
export const ADD_STEPS = ["source", "kind", "parts", "info"] as const;
export type AddStep = (typeof ADD_STEPS)[number];
export const addHref = (step: AddStep = "source") => (step === "source" ? `${TUBE}/add` : `${TUBE}/add?step=${step}`);

/**
 * The step a link opens. A later step needs what the earlier ones gathered (a refresh in the middle loses the picked
 * source, which lives in the page): without it the flow starts again from the first step.
 */
export function resolveAddStep(raw: string | null | undefined, have: { source: boolean; parts: boolean }): AddStep {
  const step = (ADD_STEPS as readonly string[]).includes(raw ?? "") ? (raw as AddStep) : "source";
  if (step === "source" || !have.source) return "source";
  if ((step === "parts" || step === "info") && !have.parts) return "kind";
  return step;
}
