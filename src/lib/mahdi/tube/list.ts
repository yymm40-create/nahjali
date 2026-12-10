// «المهدي تيوب» — reading the list: what is finished, where I stopped, what I kept, and the clips of a topic (so another
// section, like «رجب», lists its own). Pure.

import { partTitle } from "./split";
import type { TubePart, TubeProgress, TubeProject } from "./types";

export type ProgressMap = Record<string, TubeProgress | undefined>;

/** A part counts as watched from 95% of it (the last seconds are usually the goodbye). */
export const DONE_AT = 0.95;

export const partLength = (p: Pick<TubePart, "startSec" | "endSec">) => Math.max(0, p.endSec - p.startSec);
/** What a project plays in all: the sum of its parts (a range may leave some of the source out). */
export const projectLength = (p: TubeProject) => p.parts.reduce((sum, x) => sum + partLength(x), 0);

/** Is this second of the source far enough into the part to call it watched? */
export function reachedEnd(part: Pick<TubePart, "startSec" | "endSec">, positionSec: number): boolean {
  const len = partLength(part);
  return len > 0 && positionSec - part.startSec >= len * DONE_AT;
}

/** How much of a part I watched, 0…1 (1 once it is done). */
export function partRatio(part: Pick<TubePart, "id" | "startSec" | "endSec">, progress: ProgressMap): number {
  const g = progress[part.id];
  if (!g) return 0;
  if (g.done) return 1;
  const len = partLength(part);
  return len > 0 ? Math.min(1, Math.max(0, (g.positionSec - part.startSec) / len)) : 0;
}

/** A project's line: seconds watched over all its seconds, and done when every part is. */
export function projectRatio(project: TubeProject, progress: ProgressMap): { ratio: number; done: boolean; doneParts: number } {
  const total = projectLength(project);
  let watched = 0;
  let doneParts = 0;
  for (const part of project.parts) {
    watched += partRatio(part, progress) * partLength(part);
    if (progress[part.id]?.done) doneParts++;
  }
  return { ratio: total > 0 ? Math.min(1, watched / total) : 0, done: project.parts.length > 0 && doneParts === project.parts.length, doneParts };
}

/** The name a part shows: its own, else «الجزء n من m» (nothing for a single part). */
export const partName = (project: Pick<TubeProject, "parts">, part: Pick<TubePart, "partNo" | "title">) => part.title || partTitle(part.partNo, project.parts.length);

export const partByNo = (project: TubeProject, partNo: number) => project.parts.find((p) => p.partNo === partNo) ?? null;
export const nextPart = (project: TubeProject, partNo: number) => project.parts.find((p) => p.partNo > partNo) ?? null;

/** The part to open: the first one not finished (a finished project starts again from its first). */
export const partToOpen = (project: TubeProject, progress: ProgressMap) => project.parts.find((p) => !progress[p.id]?.done) ?? project.parts[0] ?? null;

export interface TubeItem {
  project: TubeProject;
  part: TubePart;
}

/** «كمّل من وين وقفت»: parts I started (3 seconds in at least) and did not finish, the latest first. */
export function resumeList(projects: readonly TubeProject[], progress: ProgressMap, limit = 8): TubeItem[] {
  const out: (TubeItem & { at: string })[] = [];
  for (const project of projects)
    for (const part of project.parts) {
      const g = progress[part.id];
      if (g && !g.done && g.positionSec - part.startSec >= 3) out.push({ project, part, at: g.updatedAt });
    }
  return out.sort((a, b) => b.at.localeCompare(a.at)).slice(0, limit).map(({ project, part }) => ({ project, part }));
}

/** «محفوظاتي»: the parts I kept, the latest first. */
export function savedList(projects: readonly TubeProject[], progress: ProgressMap): TubeItem[] {
  const out: (TubeItem & { at: string })[] = [];
  for (const project of projects) for (const part of project.parts) if (progress[part.id]?.saved) out.push({ project, part, at: progress[part.id]!.updatedAt });
  return out.sort((a, b) => b.at.localeCompare(a.at)).map(({ project, part }) => ({ project, part }));
}

/** The swipe viewer's row: every part of every short project, in the list's order. */
export const shortsFeed = (projects: readonly TubeProject[]): TubeItem[] => projects.filter((p) => p.kind === "short").flatMap((project) => project.parts.map((part) => ({ project, part })));

const same = (a: string, b: string) => a.trim().toLocaleLowerCase("ar") === b.trim().toLocaleLowerCase("ar");

/** The projects of one topic (the owner's free tag, compared without case or outer spaces). For other sections of the app. */
export const tubeByTopic = (projects: readonly TubeProject[], topic: string): TubeProject[] => (topic.trim() ? projects.filter((p) => same(p.topic, topic)) : []);
export const tubeBySpeaker = (projects: readonly TubeProject[], speaker: string): TubeProject[] => (speaker.trim() ? projects.filter((p) => same(p.speaker, speaker)) : []);

/** The distinct values of a tag, the most used first (the filter chips show only when there is more than one). */
export function tagsOf(projects: readonly TubeProject[], key: "topic" | "speaker"): string[] {
  const count = new Map<string, number>();
  for (const p of projects) {
    const v = p[key].trim();
    if (v) count.set(v, (count.get(v) ?? 0) + 1);
  }
  return [...count].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "ar")).map(([v]) => v);
}

/**
 * The part that plays a second of the source (a link like «?t=754» from the Rajab lectures), or null when no part plays
 * it (a stretch the owner cut out, or past the end).
 */
export const partAtSec = (project: Pick<TubeProject, "parts">, sec: number) => (Number.isFinite(sec) && sec >= 0 ? (project.parts.find((p) => sec >= p.startSec && sec < p.endSec) ?? null) : null);

/** A second from the link (`t=754`), or null. */
export function secOf(raw: string | null | undefined): number | null {
  if (!raw || !/^\d{1,5}$/.test(raw)) return null;
  return Number(raw);
}
