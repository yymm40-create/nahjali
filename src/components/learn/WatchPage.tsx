"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import type { CourseView } from "@/lib/learn/server";
import { episodesText, LEARN, watchedPercent, type WatchMarks } from "@config/learn";
import SecurePlayer from "./SecurePlayer";
import Thumb from "./Thumb";
import { useMarks } from "./watch-store";

/** One episode: the player large, its name and words under it, and the other episodes beside it (under it on the phone). */
export default function WatchPage({ course, first, who, saved }: { course: CourseView; first: string; who: string; saved: WatchMarks }) {
  const marks = useMarks(who, saved);
  const days = course.days.map((d) => ({ ...d, lessons: d.lessons.filter((l) => l.status === "ready") })).filter((d) => d.lessons.length);
  const eps = days.flatMap((d) => d.lessons);
  // the address says which episode it is; going from one to the next changes it without a new page, so full screen stays
  const path = usePathname();
  const open = path?.split("/").pop();
  const i = Math.max(0, eps.findIndex((l) => l.id === (eps.some((x) => x.id === open) ? open : first)));
  const cur = eps[i];
  const next = eps[i + 1] ?? null;
  const base = `${LEARN.base}/${course.id}`;
  const show = (id: string) => {
    if (id === cur.id) return;
    window.history.pushState(null, "", `${base}/${id}`);
    if (!document.fullscreenElement) window.scrollTo({ top: 0, behavior: "smooth" });
  };
  return (
    <div className="yt-watch">
      <div className="yt-main">
        <SecurePlayer lessonId={cur.id} title={cur.title} poster={cur.thumb} who={who} mark={marks[cur.id]} next={next ? { id: next.id, title: next.title, thumb: next.thumb } : null} onNext={() => next && show(next.id)} />
        <h1 className="yt-title">{i + 1}. {cur.title}</h1>
        <p className="yt-meta"><Link href={base}>{course.title}</Link> · الحلقة {i + 1} من {eps.length}</p>
        {cur.about && <p className="yt-about">{cur.about}</p>}
      </div>
      <aside className="yt-list" aria-label="حلقات الدورة">
        <h2>الحلقات <span className="yt-meta">{episodesText(eps.length)}</span></h2>
        {days.map((d) => (
          <div key={d.id}>
            {days.length > 1 && <h3 className="yt-meta">{d.title}</h3>}
            {d.lessons.map((l) => (
              <a key={l.id} href={`${base}/${l.id}`} className="yt-row" aria-current={l.id === cur.id ? "true" : undefined} onClick={(e) => { if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return; e.preventDefault(); show(l.id); }}>
                <Thumb src={l.thumb} n={eps.indexOf(l) + 1} duration={l.duration} percent={watchedPercent(marks[l.id], l.duration)} />
                <span>
                  <span className="yt-name">{eps.indexOf(l) + 1}. {l.title}</span>
                  <span className="yt-meta">{l.id === cur.id ? "تشوفها الحين" : marks[l.id]?.done ? "شفتها ✓" : ""}</span>
                </span>
              </a>
            ))}
          </div>
        ))}
      </aside>
    </div>
  );
}
