"use client";

import Link from "next/link";
import type { CourseView } from "@/lib/learn/server";
import { episodesText, LEARN, totalText, watchedPercent, type WatchMarks } from "@config/learn";
import Thumb from "./Thumb";
import { useMarks } from "./watch-store";

export interface ShelfCourse {
  course: CourseView;
  cover: string | null;
  /** when its lessons open, while none is up */
  opens: string;
}

/** «دوراتي»: the person's courses, as a grid of pictures. */
export default function CourseShelf({ list, who, saved }: { list: ShelfCourse[]; who: string; saved: WatchMarks }) {
  const marks = useMarks(who, saved);
  return (
    <ul className="yt-grid">
      {list.map(({ course: c, cover, opens }) => {
        const eps = c.days.flatMap((d) => d.lessons).filter((l) => l.status === "ready");
        const total = eps.reduce((n, l) => n + l.duration, 0);
        const seen = eps.reduce((n, l) => n + (watchedPercent(marks[l.id], l.duration) / 100) * l.duration, 0);
        const done = eps.length > 0 && eps.every((l) => marks[l.id]?.done);
        return (
          <li key={c.id}>
            <Link href={`${LEARN.base}/${c.id}`} className="yt-card">
              <Thumb src={cover ?? eps.find((l) => l.thumb)?.thumb} badge={eps.length ? episodesText(eps.length) : undefined} percent={done ? 100 : total ? (seen / total) * 100 : 0} big />
              <span className="yt-name">{c.title}</span>
              <span className="yt-meta">
                {opens ? `الدروس تفتح ${opens}` : eps.length ? `${episodesText(eps.length)} · ${totalText(total)}${done ? " · خلّصتها ✓" : ""}` : "قريبًا"}
                {!c.published && " · مخفية عن الطلاب"}
              </span>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}
