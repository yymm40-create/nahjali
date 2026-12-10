"use client";

// «المهدي تيوب» — the watch screen of a project: the player, its parts (the current one lit, each with its mark), «أهم
// اللحظات» that jump inside the video, «احفظه», «شارك» and «اربطه بعادة». When a part ends the next one follows by
// itself. My place is saved every ten seconds, on pause and on leaving; a part is watched from 95% of it.

import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import { partNoOf, TUBE, watchHref } from "@/lib/mahdi/tube/links";
import { nextPart, partAtSec, partByNo, partLength, partName, partRatio, secOf } from "@/lib/mahdi/tube/list";
import { fmtClock, partsLabel } from "@/lib/mahdi/tube/split";
import type { TubeData, TubePart, TubeProject } from "@/lib/mahdi/tube/types";
import ConfirmSheet from "../ConfirmSheet";
import HabitLinkButton from "../HabitLinkButton";
import { useView } from "../health/useView";
import Icon from "../Icon";
import { useMahdi } from "../Provider";
import { Empty, ErrorState, Skeleton } from "../social/States";
import { TubeThumb } from "./TubeCard";
import TubeEdit from "./TubeEdit";
import TubePlayer, { type TubePlayerHandle, type TubePlayerSource } from "./TubePlayer";
import { useTube } from "./TubeProvider";
import { usePlace } from "./usePlace";
import { useTubeHabit } from "./useTubeHabit";

/** The link that plays an uploaded file (it works for a few hours; asked again when it stops). */
export function useFileLink(project: Pick<TubeProject, "id" | "source">) {
  const [link, setLink] = useState<{ id: string; url: string } | null>(null);
  const [error, setError] = useState("");
  const isFile = project.source === "file";
  const load = useCallback(() => {
    mahdiFetch<{ url: string }>(`/api/mahdi/tube/play?id=${project.id}`)
      .then((r) => {
        setLink({ id: project.id, url: r.url });
        setError("");
      })
      .catch((e) => setError((e as Error).message));
  }, [project.id]);
  useEffect(() => {
    if (isFile) load();
  }, [isFile, load]);
  return { url: link?.id === project.id ? link.url : null, error, reload: load };
}

function Watch({ project, data }: { project: TubeProject; data: TubeData }) {
  const router = useRouter();
  const view = useView();
  const { mark, reload, stale } = useTube();
  const { toast } = useMahdi();
  const habit = useTubeHabit();
  const player = useRef<TubePlayerHandle>(null);
  const file = useFileLink(project);

  // the part: from the link at first, then kept here so the next part follows at once (the link is updated behind it)
  // `?t=<second of the source>` (the Rajab lectures, a shared moment): the part that plays it, from that second
  const [jump, setJump] = useState(() => {
    const at = secOf(view.get("t"));
    const p = at === null ? null : partAtSec(project, at);
    return p && at !== null ? { partNo: p.partNo, at } : null;
  });
  const [partNo, setPartNo] = useState(() => jump?.partNo ?? partNoOf(view.get("part"), project.parts.length));
  const part = partByNo(project, partNo) ?? project.parts[0];
  const next = nextPart(project, part.partNo);
  const mine = data.progress[part.id];
  // after the first part ended or a part was picked, the next one starts by itself
  const [auto, setAuto] = useState(false);
  const [sec, setSec] = useState(part.startSec);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const place = usePlace(part, Boolean(mine?.done));
  const { onTime: placeTime, onPlaying, onEnd, save, open } = place;
  // what `go` needs of the newest render (the player calls it between renders)
  const tools = useRef({ set: view.set, progress: data.progress });
  useEffect(() => {
    tools.current = { set: view.set, progress: data.progress };
  });

  /** Opens another part: it starts by itself, with its own clean place. */
  const go = useCallback(
    (to: TubePart) => {
      open(to, Boolean(tools.current.progress[to.id]?.done));
      setAuto(true);
      setJump(null);
      setPartNo(to.partNo);
      tools.current.set({ part: to.partNo > 1 ? to.partNo : null, t: null });
    },
    [open],
  );

  const onTime = useCallback(
    (at: number) => {
      setSec(Math.floor(at));
      placeTime(at);
    },
    [placeTime],
  );
  const onEnded = useCallback(() => {
    onEnd();
    const after = nextPart(project, part.partNo);
    if (!after) return false;
    go(after);
    return true;
  }, [go, onEnd, part.partNo, project]);

  const pick = (p: TubePart) => {
    if (p.id === part.id) return player.current?.play();
    save();
    go(p);
  };

  const share = async () => {
    const url = `${window.location.origin}${watchHref(project.id, part.partNo)}`;
    try {
      await navigator.clipboard.writeText(url);
      toast("انتسخ الرابط، أرسله لمن تحب");
    } catch {
      toast("ما قدرنا ننسخ الرابط");
    }
  };

  const source: TubePlayerSource | null =
    project.source === "youtube" && project.youtubeId ? { kind: "youtube", id: project.youtubeId } : file.url ? { kind: "file", url: file.url, poster: project.coverUrl } : null;
  // where I stopped in this part (a finished part starts from its beginning)
  const startAt = jump && jump.partNo === part.partNo ? jump.at : mine && !mine.done && mine.positionSec > part.startSec && mine.positionSec < part.endSec ? mine.positionSec : part.startSec;
  const name = partName(project, part);
  const activePoint = [...part.points].reverse().find((p) => p.at <= sec) ?? null;

  return (
    <div className="mx-auto max-w-2xl space-y-5 pb-10">
      {source ? (
        <TubePlayer
          key={source.kind === "file" ? source.url : source.id}
          ref={player}
          source={source}
          title={project.title}
          start={part.startSec}
          end={part.endSec}
          startAt={startAt}
          autoPlay={auto}
          hasNext={project.parts.length > 1}
          onTime={onTime}
          onPlaying={onPlaying}
          onEnded={onEnded}
          onStale={file.reload}
        />
      ) : file.error ? (
        <ErrorState message={file.error} onRetry={file.reload} />
      ) : (
        <div className="tube-frame" aria-busy="true">
          <TubeThumb project={project} />
        </div>
      )}

      <header className="space-y-2">
        <h1 className="m-display text-2xl leading-snug">{project.title}</h1>
        <p className="flex flex-wrap items-center gap-2 text-sm m-muted">
          {project.speaker && <span className="font-semibold">{project.speaker}</span>}
          {name && <span className="m-chip">{name}</span>}
          {project.topic && <span className="m-chip">{project.topic}</span>}
          {!project.published && <span className="m-chip m-chip-gold">مخفي عن الأعضاء</span>}
          {mine?.done && (
            <span className="m-chip m-chip-gold">
              <Icon name="check" size={14} strokeWidth={2.6} /> شاهدته
            </span>
          )}
        </p>
      </header>

      <div className="tube-actions">
        {next && (
          <button type="button" className="m-btn m-btn-primary m-btn-sm" onClick={() => pick(next)}>
            <Icon name="skip" size={18} /> التالي
          </button>
        )}
        <button
          type="button"
          className="m-btn m-btn-ghost m-btn-sm"
          aria-pressed={Boolean(mine?.saved)}
          onClick={() => {
            const saved = !mine?.saved;
            mark(part.id, { positionSec: Math.floor(Math.min(Math.max(place.at(), part.startSec), part.endSec)), saved }, "now");
            toast(saved ? "انحفظ في «محفوظاتي»" : "انشال من «محفوظاتي»");
          }}
        >
          <Icon name="bookmark" size={18} fill={mine?.saved ? "currentColor" : "none"} /> {mine?.saved ? "محفوظ" : "احفظه"}
        </button>
        <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => void share()}>
          <Icon name="share" size={18} /> شارك
        </button>
      </div>

      {project.about && <p className="whitespace-pre-line leading-relaxed">{project.about}</p>}

      {part.points.length > 0 && (
        <section className="m-card space-y-1 p-3" aria-labelledby="tube-points">
          <h2 id="tube-points" className="m-eyebrow px-3 pt-1">أهم اللحظات</h2>
          {part.points.map((p) => (
            <button
              key={p.at}
              type="button"
              className="tube-point"
              data-on={p === activePoint ? "" : undefined}
              onClick={() => {
                player.current?.seek(p.at);
                player.current?.play();
              }}
            >
              <time>{fmtClock(p.at - part.startSec)}</time>
              <span>{p.text}</span>
            </button>
          ))}
        </section>
      )}

      {project.parts.length > 1 && (
        <section className="m-card space-y-2 p-3" aria-labelledby="tube-parts">
          <h2 id="tube-parts" className="m-eyebrow px-3 pt-1">
            {partsLabel(project.parts.length)} · {fmtClock(project.parts.reduce((sum, p) => sum + partLength(p), 0))}
          </h2>
          <div className="tube-parts">
            {project.parts.map((p) => {
              const g = data.progress[p.id];
              const ratio = partRatio(p, data.progress);
              return (
                <button key={p.id} type="button" className="tube-part" aria-current={p.id === part.id ? "true" : undefined} data-done={g?.done ? "" : undefined} onClick={() => pick(p)}>
                  <span className="tube-part-no m-num">{g?.done ? <Icon name="check" size={18} strokeWidth={2.6} /> : p.partNo}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-semibold">{partName(project, p)}</span>
                    {!g?.done && ratio > 0 ? (
                      <span className="m-bar mt-1.5 block !h-1.5" aria-label={`شاهدت ${Math.round(ratio * 100)}٪`}>
                        <span style={{ width: `${Math.round(ratio * 100)}%` }} />
                      </span>
                    ) : (
                      <span className="block text-xs m-muted">{g?.done ? "شاهدته" : "ما بدأته"}</span>
                    )}
                  </span>
                  <span className="m-num shrink-0 text-sm m-muted">{fmtClock(partLength(p))}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      <section className="m-card space-y-2 p-4" aria-labelledby="tube-habit">
        <h2 id="tube-habit" className="font-semibold">عادة المشاهدة</h2>
        <HabitLinkButton
          linked={habit.linked}
          habits={habit.habits}
          onChange={habit.setHabit}
          label="اربطه بعادة"
          what="كل جزء تخلّصه في «المهدي تيوب» ينحسب مرة في هالعادة اليوم."
          empty="ما عندك عادات اليوم. أضف عادة مثل «أسمع محاضرة» وتقدر تربطها."
        />
      </section>

      {data.admin && (
        <section className="m-card flex flex-wrap items-center gap-2 p-4" aria-label="أدوات المالك">
          <span className="m-eyebrow flex-1">للمالك</span>
          <button type="button" className="m-btn m-btn-ghost m-btn-sm" onClick={() => setEditing(true)}>
            <Icon name="edit" size={18} /> عدّل
          </button>
          <button type="button" className="m-btn m-btn-danger m-btn-sm" onClick={() => setDeleting(true)}>
            <Icon name="trash" size={18} /> احذف
          </button>
          <TubeEdit project={project} open={editing} onClose={() => setEditing(false)} onSaved={reload} now={() => Math.floor(player.current?.time() ?? part.startSec)} />
          <ConfirmSheet
            open={deleting}
            onClose={() => setDeleting(false)}
            title="تحذف المقطع؟"
            body={`«${project.title}» ينحذف مع ${project.parts.length > 1 ? "كل أجزائه" : "ملفه"} ومع علامات مشاهدة الأعضاء، وما يرجع.`}
            onConfirm={async () => {
              await mahdiFetch(`/api/mahdi/tube/${project.id}`, { method: "DELETE" });
              // the list reads again when it opens (reading here would flash «ما لقينا هذا المقطع» on the way out)
              stale();
              router.replace(TUBE);
            }}
          />
        </section>
      )}
    </div>
  );
}

export default function TubeWatch() {
  const { id } = useParams<{ id: string }>();
  const { data, error, reload } = useTube();
  if (error && !data) return <ErrorState message={error} onRetry={() => void reload()} />;
  if (!data) return <Skeleton kind="posts" count={1} />;
  const project = data.projects.find((p) => p.id === id);
  if (!data.ready || !project)
    return (
      <Empty icon="video" title="ما لقينا هذا المقطع" body="يمكن انحذف أو لسه ما انتشر.">
        <Link href={TUBE} className="m-btn m-btn-primary">
          كل المقاطع
        </Link>
      </Empty>
    );
  // a different project is a different screen: its own part, its own place
  return <Watch key={project.id} project={project} data={data} />;
}
