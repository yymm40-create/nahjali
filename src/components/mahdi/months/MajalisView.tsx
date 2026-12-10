"use client";

// «المجالس»: lectures about Rajab, by scholar, with a topic filter. Each point opens the video at its minute — in
// «المهدي تيوب» when it holds the same video, else in an embedded player here (with «افتح في يوتيوب»). The points are
// faithful paraphrases from the captions, so they are always shown as «مما جاء في محاضرة …», never as a quote.
// The lectures show as pictures with their titles, like YouTube (the owner, 11 Dec 2026); a tap opens the lecture with
// its summary and its minutes under it.

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import Icon from "@/components/mahdi/Icon";
import Sheet from "@/components/mahdi/Sheet";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { isVideoId } from "@/lib/mahdi/months/route";
import { useView } from "@/components/mahdi/health/useView";
import type { Lectures } from "@/lib/mahdi/months/lectures";
import { mmss } from "./NowView";
import { TubeThumb } from "@/components/mahdi/tube/TubeCard";
import { fmtClock } from "@/lib/mahdi/tube/split";
import "@/components/mahdi/tube/tube.css";


const TOPICS: Record<string, string> = {
  "general-rajab": "رجب",
  "three-months-prep": "الاستعداد للأشهر الثلاثة",
  istighfar: "الاستغفار",
  deeds: "الأعمال",
  fasting: "الصيام",
  "white-days": "الأيام البيض",
  "imam-ali-birth": "ولادة أمير المؤمنين",
  mabath: "المبعث",
  other: "أخرى",
};
const topicName = (t: string) => TOPICS[t] ?? "أخرى";

export default function MajalisView({ data }: { data: Lectures }) {
  const view = useView();
  const router = useRouter();
  const topic = view.get("topic");
  const [tube, setTube] = useState<Record<string, string>>({});
  const v = view.get("v");
  const t = Number(view.get("t") ?? 0) || 0;
  const playing = isVideoId(v) ? v : null;

  useEffect(() => {
    // «المهدي تيوب» may not exist yet (another branch): a 404, {ready:false} or no network = no tube
    mahdiFetch<{ ready?: boolean; projects?: { id: string; youtubeId?: string | null }[] }>("/api/mahdi/tube")
      .then((r) => {
        const map: Record<string, string> = {};
        for (const p of r.projects ?? []) if (p.youtubeId) map[p.youtubeId] = p.id;
        setTube(map);
      })
      .catch(() => {});
  }, []);

  const topics = useMemo(() => [...new Set(data.scholars.flatMap((s) => s.videos.map((x) => topicName(x.topic))))], [data]);
  const open = (id: string, sec: number) => {
    if (tube[id]) router.push(`/mahdi/tube/p/${tube[id]}?t=${sec}`);
    else view.set({ v: id, t: sec || null });
  };
  const owner = playing ? data.scholars.find((sc) => sc.videos.some((x) => x.id === playing)) : undefined;
  const found = owner?.videos.find((x) => x.id === playing);
  const current = owner && found ? { scholar: owner.name, video: found } : null;
  const title = current?.video.title ?? "المحاضرة";

  return (
    <div className="space-y-4">
      <header className="space-y-1">
        <h1 className="m-display text-2xl">المجالس</h1>
        <p className="text-sm m-muted">محاضرات عن رجب. اضغط أي دقيقة تسمعها من مكانها.</p>
      </header>
      <div className="mo-chips" role="tablist" aria-label="الموضوع">
        <button type="button" role="tab" aria-selected={!topic} className={`m-chip shrink-0 ${!topic ? "m-chip-gold" : ""}`} onClick={() => view.set({ topic: null })}>الكل</button>
        {topics.map((x) => (
          <button key={x} type="button" role="tab" aria-selected={topic === x} className={`m-chip shrink-0 ${topic === x ? "m-chip-gold" : ""}`} onClick={() => view.set({ topic: x })}>{x}</button>
        ))}
      </div>
      {data.scholars.map((s) => {
        const videos = s.videos.filter((x) => !topic || topicName(x.topic) === topic);
        if (!videos.length) return null;
        return (
          <section key={s.name} className="space-y-3" aria-label={s.name}>
            <h2 className="mo-section-title">{s.name}</h2>
            <div className="tube-grid">
              {videos.map((x) => (
                <button key={x.id} type="button" className="tube-card" onClick={() => (tube[x.id] ? open(x.id, 0) : view.set({ v: x.id, t: null }))}>
                  <TubeThumb project={{ source: "youtube", youtubeId: x.id, coverUrl: null }}>
                    {x.durationSec ? (
                      <span className="tube-badge m-num" dir="ltr">
                        {fmtClock(x.durationSec)}
                      </span>
                    ) : null}
                  </TubeThumb>
                  <span className="tube-card-title">{x.title}</span>
                  <span className="tube-card-sub">
                    {s.name} · {topicName(x.topic)}
                  </span>
                </button>
              ))}
            </div>
          </section>
        );
      })}
      <Sheet open={!!playing} onClose={() => view.set({ v: null, t: null })} title={title} wide>
        {playing && (
          <div className="space-y-3">
            <div className="mo-video">
              <iframe src={`https://www.youtube.com/embed/${playing}?start=${Math.floor(t)}&rel=0`} title={title} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen />
            </div>
            <a className="m-btn m-btn-ghost m-btn-sm" href={`https://www.youtube.com/watch?v=${playing}&t=${Math.floor(t)}s`} target="_blank" rel="noopener noreferrer">
              <Icon name="video" size={16} /> افتح في يوتيوب
            </a>
            {current?.video.summary && <p className="text-sm leading-7">{current.video.summary}</p>}
            {current && current.video.points.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs m-muted">مما جاء في محاضرة {current.scholar}:</p>
                {current.video.points.map((p, i) => (
                  <button key={i} type="button" className="flex w-full items-start gap-2 text-start" onClick={() => open(current.video.id, p.atSec)}>
                    <span className="m-chip shrink-0 text-xs m-num" dir="ltr">د {mmss(p.atSec)}</span>
                    <span className="text-sm leading-7">{p.text}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </Sheet>
    </div>
  );
}
