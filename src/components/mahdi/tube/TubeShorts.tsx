"use client";

// «القصار» — one short part a screen, swiped up and down (CSS scroll-snap). Only the part on screen has a player; the
// others are their pictures. The app's tab bar steps aside the way it does for the readers (data-mreading), and the
// part on screen is kept in the link (?at=…), so a shared link opens on the same clip.

import Link from "next/link";
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { shortsHref, TUBE, watchHref } from "@/lib/mahdi/tube/links";
import { partLength, partName, shortsFeed, type TubeItem } from "@/lib/mahdi/tube/list";
import { viewsChip } from "@/lib/mahdi/tube/open";
import { fmtClock } from "@/lib/mahdi/tube/split";
import type { TubeData } from "@/lib/mahdi/tube/types";
import { useView } from "../health/useView";
import Icon from "../Icon";
import { useReadingMode } from "../khatma/useReaderPrefs";
import { useMahdi } from "../Provider";
import { Empty, ErrorState, Skeleton } from "../social/States";
import { TubeThumb } from "./TubeCard";
import TubePlayer, { type TubePlayerSource } from "./TubePlayer";
import { useTube } from "./TubeProvider";
import { usePlace } from "./usePlace";
import { useFileLink } from "./TubeWatch";
import { useViewCount } from "./useViewCount";

/** The part on screen: the only one with a player. It starts by itself and stops at its end. */
function Playing({ item, data, tick }: { item: TubeItem; data: TubeData; tick: (projectId: string, sec: number) => void }) {
  const { project, part } = item;
  const mine = data.progress[part.id];
  const file = useFileLink(project);
  const { onTime: placeTime, onPlaying, onEnd } = usePlace(part, Boolean(mine?.done));
  const onTime = useCallback(
    (at: number) => {
      placeTime(at);
      tick(project.id, at);
    },
    [placeTime, tick, project.id],
  );
  // where I stopped, read once when the clip comes on screen
  const [startAt] = useState(() => (mine && !mine.done && mine.positionSec > part.startSec && mine.positionSec < part.endSec ? mine.positionSec : part.startSec));
  const source: TubePlayerSource | null =
    project.source === "youtube" && project.youtubeId ? { kind: "youtube", id: project.youtubeId } : file.url ? { kind: "file", url: file.url, poster: project.coverUrl } : null;
  if (!source)
    return file.error ? (
      <div className="tube-frame">
        <div className="tube-frame-note" role="alert">
          <p>{file.error}</p>
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={file.reload}>
            جرّب مرة ثانية
          </button>
        </div>
      </div>
    ) : (
      <TubeThumb project={project} />
    );
  return (
    <TubePlayer
      key={source.kind === "file" ? source.url : source.id}
      source={source}
      title={project.title}
      start={part.startSec}
      end={part.endSec}
      startAt={startAt}
      autoPlay
      onTime={onTime}
      onPlaying={onPlaying}
      onEnded={() => {
        onEnd();
        return false;
      }}
      onStale={file.reload}
    />
  );
}

function Feed({ feed, data }: { feed: TubeItem[]; data: TubeData }) {
  const view = useView();
  const { mark } = useTube();
  const { toast } = useMahdi();
  // one counter for the whole feed: each project is counted once while the viewer is open
  const tick = useViewCount();
  const box = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(() => Math.max(0, feed.findIndex((x) => x.part.id === view.get("at"))));

  // open on the clip of the link, before the first paint
  useLayoutEffect(() => {
    const el = box.current?.children[active];
    if (el instanceof HTMLElement && box.current) box.current.scrollTop = el.offsetTop - box.current.offsetTop;
    // once, on opening: later moves are the person's own swipes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the clip that fills the screen becomes the playing one, and the link follows it (no new step for «رجوع»)
  useEffect(() => {
    const root = box.current;
    if (!root) return;
    const seen = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (!e.isIntersecting) continue;
          const i = Number((e.target as HTMLElement).dataset.i);
          const id = (e.target as HTMLElement).dataset.id;
          setActive(i);
          if (id) window.history.replaceState(null, "", shortsHref(id));
        }
      },
      { root, threshold: 0.6 },
    );
    for (const el of root.children) seen.observe(el);
    return () => seen.disconnect();
  }, [feed]);

  const move = useCallback((to: number) => {
    const el = box.current?.children[to];
    if (el instanceof HTMLElement) el.scrollIntoView({ behavior: "smooth", block: "start" });
  }, []);

  return (
    <div ref={box} className="tube-shorts" aria-label="المقاطع القصيرة">
      {feed.map((item, i) => {
        const { project, part } = item;
        const mine = data.progress[part.id];
        const name = partName(project, part);
        return (
          <article key={part.id} className="tube-short" data-i={i} data-id={part.id} aria-label={project.title}>
            {i === active ? (
              <Playing item={item} data={data} tick={tick} />
            ) : (
              <button type="button" className="tube-thumb" onClick={() => move(i)} aria-label={`شغّل: ${project.title}`}>
                <TubeThumb project={project} />
              </button>
            )}
            <div className="tube-short-foot">
              <div className="min-w-0 flex-1 space-y-1">
                <h2 className="tube-card-title text-lg">{project.title}</h2>
                <p className="tube-card-sub m-num">
                  {[project.by ? `رفعه ${project.by.displayName}` : "", project.speaker, name, fmtClock(partLength(part)), viewsChip(project.views), mine?.done ? "شاهدته" : ""].filter(Boolean).join(" · ")}
                </p>
                {project.parts.length > 1 && (
                  <Link href={watchHref(project.id, part.partNo)} className="m-gold inline-flex items-center gap-1 text-sm font-semibold">
                    كل الأجزاء <Icon name="chevronLeft" size={16} />
                  </Link>
                )}
              </div>
              <div className="flex shrink-0 items-center gap-1">
                <button
                  type="button"
                  className="m-icon-btn"
                  aria-pressed={Boolean(mine?.saved)}
                  aria-label={mine?.saved ? "شيله من محفوظاتي" : "احفظه"}
                  onClick={() => {
                    const saved = !mine?.saved;
                    mark(part.id, { positionSec: mine?.positionSec ?? part.startSec, saved }, "now");
                    toast(saved ? "انحفظ في «محفوظاتي»" : "انشال من «محفوظاتي»");
                  }}
                >
                  <Icon name="bookmark" fill={mine?.saved ? "currentColor" : "none"} className={mine?.saved ? "m-gold" : undefined} />
                </button>
                <button type="button" className="m-icon-btn" disabled={i === 0} onClick={() => move(i - 1)} aria-label="السابق">
                  <Icon name="chevronUp" />
                </button>
                <button type="button" className="m-icon-btn" disabled={i === feed.length - 1} onClick={() => move(i + 1)} aria-label="التالي">
                  <Icon name="chevronDown" />
                </button>
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

export default function TubeShorts() {
  const { data, error, reload } = useTube();
  // the readers' way: the tab bar steps aside and the page sits on a plain light surface
  useReadingMode("day");
  const feed = useMemo(() => (data ? shortsFeed(data.projects) : []), [data]);
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />;
  if (!data) return <Skeleton kind="posts" count={1} />;
  if (!feed.length)
    return (
      <Empty icon="video" title="ما في مقاطع قصيرة للحين" body="المقاطع القصيرة (حتى 3 دقايق) تنزل هنا أول ما تنضاف.">
        <Link href={TUBE} className="m-btn m-btn-ghost">
          المهدي تيوب
        </Link>
      </Empty>
    );
  return <Feed feed={feed} data={data} />;
}
