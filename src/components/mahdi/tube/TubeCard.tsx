"use client";

import Link from "next/link";
import { partName, partRatio, projectLength, projectRatio, partLength, partToOpen, type ProgressMap, type TubeItem } from "@/lib/mahdi/tube/list";
import { shortsHref, watchHref } from "@/lib/mahdi/tube/links";
import { viewsChip } from "@/lib/mahdi/tube/open";
import { fmtClock, partsLabel } from "@/lib/mahdi/tube/split";
import type { TubeProject } from "@/lib/mahdi/tube/types";
import { thumbOf } from "@/lib/mahdi/tube/youtube";
import Icon from "../Icon";

/** A clip's picture: YouTube's own, the first frame of an uploaded file, or a calm placeholder. */
export function TubeThumb({ project, tall = false, children }: { project: Pick<TubeProject, "source" | "youtubeId" | "coverUrl">; tall?: boolean; children?: React.ReactNode }) {
  const src = project.source === "youtube" && project.youtubeId ? thumbOf(project.youtubeId) : project.coverUrl;
  return (
    <span className="tube-thumb" data-shape={tall ? "tall" : undefined}>
      {src ? (
        // a picture from YouTube or a short signed link: nothing for the image optimiser to keep
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" />
      ) : (
        <span className="tube-thumb-empty" aria-hidden="true">
          <Icon name="video" size={34} />
        </span>
      )}
      {children}
    </span>
  );
}

function Line({ ratio }: { ratio: number }) {
  if (ratio <= 0) return null;
  return (
    <span className="tube-line" aria-hidden="true">
      <span style={{ width: `${Math.round(ratio * 100)}%` }} />
    </span>
  );
}

const Done = () => (
  <span className="tube-done" role="img" aria-label="شاهدته">
    <Icon name="check" size={16} strokeWidth={2.6} />
  </span>
);

/**
 * A project in the list: the picture, how long, how many parts, how far I got. A short one opens the swipe viewer on
 * its first unfinished part; a long one opens its watch screen there.
 */
export function ProjectCard({ project, progress }: { project: TubeProject; progress: ProgressMap }) {
  const { ratio, done, doneParts } = projectRatio(project, progress);
  const open = partToOpen(project, progress);
  const short = project.kind === "short";
  const href = short ? shortsHref(open?.id) : watchHref(project.id, open?.partNo);
  const parts = partsLabel(project.parts.length);
  return (
    <Link href={href} className="tube-card">
      <TubeThumb project={project} tall={short}>
        {done && <Done />}
        {!project.published && <span className="tube-badge" data-at="top">مخفي</span>}
        <span className="tube-badge m-num">{fmtClock(projectLength(project))}</span>
        {parts && <span className="tube-badge" data-at="start">{parts}</span>}
        {!done && <Line ratio={ratio} />}
      </TubeThumb>
      <span className="min-w-0">
        <span className="tube-card-title">{project.title}</span>
        <span className="tube-card-sub block">
          {[project.by ? `رفعه ${project.by.displayName}` : "", project.speaker, viewsChip(project.views), parts && doneParts > 0 && !done ? `شاهدت ${doneParts} من ${project.parts.length}` : ""].filter(Boolean).join(" · ")}
        </span>
      </span>
    </Link>
  );
}

/** One part (in «كمّل من وين وقفت» and «محفوظاتي»): opens that very part. */
export function PartCard({ item, progress }: { item: TubeItem; progress: ProgressMap }) {
  const { project, part } = item;
  const short = project.kind === "short";
  const name = partName(project, part);
  const g = progress[part.id];
  return (
    <Link href={short ? shortsHref(part.id) : watchHref(project.id, part.partNo)} className="tube-card">
      <TubeThumb project={project}>
        {g?.done && <Done />}
        <span className="tube-badge m-num">{fmtClock(partLength(part))}</span>
        {!g?.done && <Line ratio={partRatio(part, progress)} />}
      </TubeThumb>
      <span className="min-w-0">
        <span className="tube-card-title">{project.title}</span>
        <span className="tube-card-sub block">{[name, project.speaker, viewsChip(project.views)].filter(Boolean).join(" · ")}</span>
      </span>
    </Link>
  );
}
