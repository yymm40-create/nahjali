// «المهدي تيوب» — the shapes. Every added video is a PROJECT with one or more PARTS; a part is a stretch of the same
// source (from a second to a second), so splitting never re-encodes anything (the owner, 10 December 2026). Pure.

/** «القصار» (a part is at most 3 minutes) or «الطوال» (a part is at most one hour). */
export type TubeKind = "short" | "long";
/** A YouTube link (played in YouTube's own frame) or a file the owner uploaded. */
export type TubeSource = "youtube" | "file";

/** «أهم اللحظات»: a second of the source and what is said there. */
export interface TubePoint {
  at: number;
  text: string;
}

/** A stretch of a source, before it is saved. */
export interface PartSpan {
  partNo: number;
  startSec: number;
  endSec: number;
}

export interface TubePart extends PartSpan {
  id: string;
  /** empty = «الجزء n من m» */
  title: string;
  points: TubePoint[];
}

export interface TubeProject {
  id: string;
  title: string;
  about: string;
  kind: TubeKind;
  speaker: string;
  /** a free tag («رجب»…), so another section can list its own clips */
  topic: string;
  source: TubeSource;
  youtubeId: string | null;
  durationSec: number;
  /** a short link to the picture of an uploaded file (YouTube has its own) */
  coverUrl: string | null;
  /** false: only the owner sees it */
  published: boolean;
  sortOrder: number;
  createdAt: string;
  parts: TubePart[];
  /** views, once per person per day (0 before SQL 0140) */
  views: number;
  /** who added it (null: an account that is gone) */
  createdBy: string | null;
  /** added by me: I may edit or delete it */
  mine: boolean;
  /** «رفعه …»: the uploader's public name and picture (null when they are not in the community) */
  by: TubeUploader | null;
}

export interface TubeUploader {
  displayName: string;
  username: string | null;
  avatarUrl: string | null;
}

/** Where I stopped in one part (seconds of the source), and whether I finished or kept it. */
export interface TubeProgress {
  positionSec: number;
  done: boolean;
  saved: boolean;
  updatedAt: string;
}

/** What the section's pages load. `ready` is false until SQL 0138 runs. */
export interface TubeData {
  ready: boolean;
  admin: boolean;
  /** I joined the community, so I may add clips (the owner always may) */
  canAdd: boolean;
  projects: TubeProject[];
  progress: Record<string, TubeProgress>;
}

export const TUBE_LIMITS = {
  title: 120,
  about: 1000,
  speaker: 60,
  topic: 40,
  partTitle: 120,
  pointText: 140,
  pointsPerPart: 30,
  maxParts: 200,
  /** the longest source: 12 hours */
  maxDuration: 12 * 3600,
  /** the biggest uploaded file: 4 GB */
  maxBytes: 4 * 1024 ** 3,
} as const;

/** Uploaded files live in the private «mahdi-media» bucket under tube/. */
export const TUBE_FILE_RE = /^tube\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.(mp4|mov|webm)$/;
export const TUBE_COVER_RE = /^tube\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\.jpg$/;

/** The stored type of a chosen file (by its type, else its name), or null when it is not a video we play. */
export function tubeFileType(type: string, name: string): { ext: "mp4" | "mov" | "webm"; mime: string } | null {
  const t = type.toLowerCase();
  const n = name.toLowerCase();
  if (t === "video/mp4" || (!t && n.endsWith(".mp4")) || n.endsWith(".m4v")) return { ext: "mp4", mime: "video/mp4" };
  if (t === "video/quicktime" || (!t && n.endsWith(".mov"))) return { ext: "mov", mime: "video/quicktime" };
  if (t === "video/webm" || (!t && n.endsWith(".webm"))) return { ext: "webm", mime: "video/webm" };
  return null;
}
