"use client";

// «المهدي تيوب» — the list. On top «كمّل من وين وقفت» (when something is unfinished), then three tabs: «القصار» (parts
// up to 3 minutes), «الطوال» (parts up to an hour) and «محفوظاتي»; chips filter by topic and by speaker when there is
// more than one, and «الأحدث / الأكثر مشاهدة» orders them. The tab, the filters and the order live in the link. Every
// member of the community sees «أضف» (the owner, 11 December 2026: «الكل يحق له يرفع مقاطع»).

import Link from "next/link";
import { useEffect, useMemo } from "react";
import { addHref, TUBE_TABS, tubeTabOf, type TubeTab } from "@/lib/mahdi/tube/links";
import { resumeList, savedList, tagsOf, tubeBySpeaker, tubeByTopic } from "@/lib/mahdi/tube/list";
import { sortTube, tubeSortOf } from "@/lib/mahdi/tube/open";
import { useView } from "../health/useView";
import Icon from "../Icon";
import PageHead from "../social/PageHead";
import { Empty, ErrorState, Skeleton } from "../social/States";
import { PartCard, ProjectCard } from "./TubeCard";
import { useTube } from "./TubeProvider";

const EMPTY: Record<TubeTab, { title: string; body: string }> = {
  short: { title: "ما في مقاطع قصيرة للحين", body: "المقاطع القصيرة (حتى 3 دقايق) تنزل هنا أول ما تنضاف، وتقدر أنت بعد تضيف." },
  long: { title: "ما في محاضرات للحين", body: "المحاضرات الطويلة تنزل هنا، واللي أطول من ساعة تتقسّم أجزاء. وتقدر أنت بعد تضيف." },
  saved: { title: "ما حفظت شي للحين", body: "اضغط «احفظه» على أي مقطع يعجبك وتلقاه هنا." },
};

/** A row of chips that picks one value of a tag (tapping the picked one clears it). */
function Chips({ label, values, picked, onPick }: { label: string; values: string[]; picked: string; onPick: (v: string | null) => void }) {
  if (values.length < 2) return null;
  return (
    <div className="m-scroll-x -mx-4 px-4 sm:mx-0 sm:px-0" role="group" aria-label={label}>
      <div className="flex w-max items-center gap-2">
        <span className="m-eyebrow">{label}</span>
        {values.map((v) => (
          <button key={v} type="button" className="m-chip tube-filter" aria-pressed={v === picked} onClick={() => onPick(v === picked ? null : v)}>
            {v}
          </button>
        ))}
      </div>
    </div>
  );
}

export default function TubeHome() {
  const { data, error, reload, freshen } = useTube();
  const view = useView();
  // back from deleting a project: the list reads again
  useEffect(() => freshen(), [freshen]);
  const tab = tubeTabOf(view.get("tab"));
  const topic = view.get("topic") ?? "";
  const speaker = view.get("speaker") ?? "";
  const sort = tubeSortOf(view.get("sort"));
  const k = TUBE_TABS.findIndex((x) => x.key === tab);

  const projects = data?.projects;
  const progress = data?.progress;
  const resume = useMemo(() => (projects && progress ? resumeList(projects, progress) : []), [projects, progress]);
  const ofKind = useMemo(() => (projects ?? []).filter((p) => p.kind === tab), [projects, tab]);
  const shown = useMemo(() => {
    let list = ofKind;
    if (topic) list = tubeByTopic(list, topic);
    if (speaker) list = tubeBySpeaker(list, speaker);
    return sortTube(list, sort);
  }, [ofKind, topic, speaker, sort]);
  const saved = useMemo(() => (projects && progress ? savedList(projects, progress) : []), [projects, progress]);

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-10">
      <PageHead title="المهدي تيوب" sub="مقاطع قصيرة ومحاضرات، تشاهدها وتكمّل من وين وقفت.">
        {data?.canAdd && data.ready && (
          <Link href={addHref()} className="m-btn m-btn-primary m-btn-sm">
            <Icon name="plus" size={18} /> أضف
          </Link>
        )}
      </PageHead>

      {error && !data ? (
        <ErrorState message={error} onRetry={() => void reload()} />
      ) : !data || !progress ? (
        <Skeleton kind="cards" count={3} />
      ) : !data.ready ? (
        <Empty icon="video" title="قريبًا" body="«المهدي تيوب» يجهّز: مقاطع قصيرة ومحاضرات داخل التطبيق.">
          {data.admin && <p className="m-hint max-w-sm">للمالك: شغّل ملف SQL رقم 0138 (mahdi_tube) في Supabase عشان يفتح القسم وتقدر تضيف.</p>}
        </Empty>
      ) : (
        <>
          {resume.length > 0 && (
            <section className="space-y-2" aria-labelledby="tube-resume">
              <h2 id="tube-resume" className="m-eyebrow">كمّل من وين وقفت</h2>
              <div className="m-scroll-x -mx-4 px-4 sm:mx-0 sm:px-0">
                <div className="tube-resume">
                  {resume.map((item) => (
                    <PartCard key={item.part.id} item={item} progress={progress} />
                  ))}
                </div>
              </div>
            </section>
          )}

          <div className="flex justify-center">
            <div className="m-slider" data-n="3" role="tablist" aria-label="أقسام المهدي تيوب" style={{ "--k": k } as React.CSSProperties}>
              <span className="m-slider-knob" aria-hidden="true" />
              {TUBE_TABS.map((x) => (
                // a tab keeps its own filters out of the next one
                <button key={x.key} type="button" role="tab" aria-selected={x.key === tab} onClick={() => view.set({ tab: x.key === "short" ? null : x.key, topic: null, speaker: null, sort: null })}>
                  {x.label}
                </button>
              ))}
            </div>
          </div>

          {tab === "saved" ? (
            saved.length ? (
              <div className="tube-grid" role="tabpanel">
                {saved.map((item) => (
                  <PartCard key={item.part.id} item={item} progress={progress} />
                ))}
              </div>
            ) : (
              <Empty icon="bookmark" {...EMPTY.saved} />
            )
          ) : (
            <div className="space-y-4" role="tabpanel">
              <Chips label="الموضوع" values={tagsOf(ofKind, "topic")} picked={topic} onPick={(v) => view.set({ topic: v })} />
              <Chips label="المتحدث" values={tagsOf(ofKind, "speaker")} picked={speaker} onPick={(v) => view.set({ speaker: v })} />
              {ofKind.length > 1 && (
                <div className="flex items-center gap-2" role="group" aria-label="الترتيب">
                  <span className="m-eyebrow">الترتيب</span>
                  <button type="button" className="m-chip tube-filter" aria-pressed={sort === "new"} onClick={() => view.set({ sort: null })}>
                    الأحدث
                  </button>
                  <button type="button" className="m-chip tube-filter" aria-pressed={sort === "views"} onClick={() => view.set({ sort: "views" })}>
                    الأكثر مشاهدة
                  </button>
                </div>
              )}
              {shown.length ? (
                <div className="tube-grid" data-kind={tab}>
                  {shown.map((p) => (
                    <ProjectCard key={p.id} project={p} progress={progress} />
                  ))}
                </div>
              ) : ofKind.length ? (
                <Empty icon="search" title="ما في مقاطع بهالاختيار" body="غيّر الموضوع أو المتحدث.">
                  <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => view.set({ topic: null, speaker: null })}>
                    اعرض الكل
                  </button>
                </Empty>
              ) : (
                <Empty icon="video" {...EMPTY[tab]}>
                  {data.canAdd && (
                    <Link href={addHref()} className="m-btn m-btn-primary">
                      <Icon name="plus" size={18} /> أضف أول مقطع
                    </Link>
                  )}
                </Empty>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
