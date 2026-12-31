"use client";

import Link from "next/link";
import type { CourseView } from "@/lib/learn/server";
import { continueWith, episodesText, fmtDuration, LEARN, resumeAt, totalText, watchedPercent, type WatchMarks } from "@config/learn";
import Thumb from "./Thumb";
import { useMarks } from "./watch-store";

/** A course opened: its episodes as boxes, and «أكمل المشاهدة» first. */
export default function CourseEpisodes({ course, who, saved, opens = "" }: { course: CourseView; who: string; saved: WatchMarks; /** when the lessons open, while none is up («تسجيل مبكر») */ opens?: string }) {
  const marks = useMarks(who, saved);
  const days = course.days.map((d) => ({ ...d, lessons: d.lessons.filter((l) => l.status === "ready") })).filter((d) => d.lessons.length);
  const eps = days.flatMap((d) => d.lessons);
  const nth = new Map(eps.map((l, i) => [l.id, i + 1]));
  const href = (id: string) => `${LEARN.base}/${course.id}/${id}`;
  const go = continueWith(eps, marks);
  const at = go ? resumeAt(marks[go.id], go.duration) : 0;
  return (
    <>
      <header className="yt-head">
        <h1>{course.title}</h1>
        {eps.length > 0 && <p className="yt-meta">{episodesText(eps.length)} · {totalText(eps.reduce((n, l) => n + l.duration, 0))}</p>}
        {course.summary && <p className="yt-sum">{course.summary}</p>}
      </header>
      {!eps.length && <p className="yt-empty">{opens ? `اشتراكك محفوظ ✅ الدروس تفتح ${opens}، وتلقاها هنا.` : "الحلقات تنزل هنا قريبًا بإذن الله."}</p>}
      {go && (
        <Link href={href(go.id)} className="yt-go">
          <Thumb src={go.thumb} n={nth.get(go.id)} duration={go.duration} percent={marks[go.id]?.done && !at ? 0 : watchedPercent(marks[go.id], go.duration)} />
          <span>
            <b>{at ? "أكمل المشاهدة" : "الحلقة التالية"}</b>
            <span className="yt-name">{nth.get(go.id)}. {go.title}</span>
            {at > 0 && <span className="yt-meta">وقفت عند <bdi dir="ltr">{fmtDuration(at)}</bdi></span>}
          </span>
        </Link>
      )}
      {days.map((d) => (
        <section key={d.id}>
          {days.length > 1 && <h2 className="yt-day">{d.title}</h2>}
          <ul className="yt-grid">
            {d.lessons.map((l) => (
              <li key={l.id}>
                <Link href={href(l.id)} className="yt-card">
                  <Thumb src={l.thumb} n={nth.get(l.id)} duration={l.duration} percent={watchedPercent(marks[l.id], l.duration)} big />
                  <span className="yt-name">{nth.get(l.id)}. {l.title}</span>
                  {marks[l.id]?.done && <span className="yt-meta">شفتها ✓</span>}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ))}
    </>
  );
}
