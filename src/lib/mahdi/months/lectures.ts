// «المجالس» data (config/mahdi/months/rajab-lectures.json, compiled by build_lectures.py). Server use: pages hand the
// screens what they need.

import LECTURES from "@config/mahdi/months/rajab-lectures.json";

export interface Lectures {
  scholars: { name: string; videos: { id: string; title: string; durationSec: number; topic: string; summary: string | null; points: { text: string; atSec: number }[] }[] }[];
}
export const LECTURE_DATA = LECTURES as unknown as Lectures;

/** One point a day for «الآن» (spread over the scholars and videos). */
export function dayPoints(n = 30) {
  const all = LECTURE_DATA.scholars.flatMap((s) => s.videos.flatMap((v) => v.points.slice(0, 2).map((p) => ({ scholar: s.name, videoId: v.id, title: v.title, text: p.text, atSec: p.atSec }))));
  if (!all.length) return [];
  const step = Math.max(1, Math.floor(all.length / n));
  return Array.from({ length: Math.min(n, all.length) }, (_, i) => all[(i * step) % all.length]);
}
