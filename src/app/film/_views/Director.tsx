import { credits } from "@/lib/film/credits";
import Coined from "@/components/Coined";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireFilmUser, requireProject } from "@/lib/film/access";
import { checkVideos, directorVersions, directorVideos, referenceLibrary, superDirectorOn } from "@/lib/film/director";
import { latestJob, sheetAssets } from "@/lib/film/sheets";
import { isGenBoard } from "@/lib/film/blocking";
import { planJobs, plansOf } from "@/lib/film/video-plan";
import { styleRefsView } from "@/lib/film/style-refs";
import { projectCost } from "@/lib/film/usage";
import { FILM_BUCKET } from "@/lib/film/types";
import DirectorWorkspace from "../[id]/director/DirectorWorkspace";


import { storage } from "@/lib/storage";
export default async function DirectorView({ id, base }: { id: string; base: string }) {
  const { user, allowed } = await requireFilmUser(`${base}/${id}/director`);
  if (!allowed) redirect(base);
  const project = await requireProject(id, user.id);
  if (project.stage === "screenwriter") redirect(`${base}/${id}/script`);
  if (project.stage === "sheets") redirect(`${base}/${id}/sheets`);

  const videosRunning = await checkVideos(project);
  const [versions, videos, library, job, cost, sheetPics, plans, planning, styleRefs] = await Promise.all([
    directorVersions(id),
    directorVideos(id),
    referenceLibrary(id),
    latestJob(id, "director"),
    projectCost(id),
    sheetAssets(id),
    plansOf(id),
    planJobs(id),
    styleRefsView(id),
  ]);
  // «📐 صورة التموضع» of each generation (drawn after its analysis), the latest few of each
  const boards = sheetPics.filter((a) => a.kind === "image" && isGenBoard(a.ref_key) && a.status !== "rejected");
  // Short-lived links: every file stays private
  const refs = Object.entries(library);
  const paths = [...videos.filter((v) => v.storage_path).map((v) => v.storage_path!), ...refs.map(([, a]) => a.storage_path!).filter(Boolean), ...boards.map((b) => b.storage_path!).filter(Boolean), ...plans.map((p) => p.storage_path!).filter(Boolean)];
  const signed = paths.length ? ((await storage.from(FILM_BUCKET).createSignedUrls(paths, 3600)).data ?? []) : [];
  const url: Record<string, string> = {};
  signed.forEach((s, i) => s.signedUrl && (url[paths[i]] = s.signedUrl));

  return (
    <div className="space-y-5">
      <header className="space-y-1">
        {project.series_id && <Link href={`${base}/${id}`} className="text-sm font-bold text-muted">→ {project.title}</Link>}
        <h1 className={project.series_id ? "display text-4xl" : "display text-2xl"}>🎥 المخرج السينمائي</h1>
        <p className="text-sm font-bold text-muted">
          الفهم ← أسئلة الإخراج ← خريطة التوليدات ← تحليل وبرومبت لكل توليد، والاعتماد يولّد الفيديو.
          النصوص <span><Coined text={credits(cost.byService.anthropic ?? 0, "claude")} /></span> · الفيديو <span><Coined text={credits(cost.byService.seedance ?? 0, "video")} /></span>
        </p>
      </header>
      <DirectorWorkspace
        editsLeft={null}
        projectId={id}
        planning={planning}
        styleRefs={styleRefs}
        stage={project.stage}
        versions={versions}
        superDirector={superDirectorOn(versions)}
        videos={videos.map((v) => ({ id: v.id, ref_key: v.ref_key, status: v.status, error: v.error, meta: v.meta, url: v.storage_path ? (url[v.storage_path] ?? "") : "" }))}
        library={refs.map(([name, a]) => ({ name, sheetId: a.ref_key, url: a.storage_path ? (url[a.storage_path] ?? "") : "" }))}
        boards={boards.map((b) => ({ id: b.id, ref_key: b.ref_key, status: b.status, error: b.error, meta: b.meta ?? {}, url: b.storage_path ? (url[b.storage_path] ?? "") : "" }))}
        plans={plans.map((p) => ({ id: p.id, ref_key: p.ref_key, status: p.status, meta: p.meta ?? {}, url: p.storage_path ? (url[p.storage_path] ?? "") : "" }))}
        job={job ? { status: job.status, error: job.error } : null}
        videosRunning={videosRunning}
      />
    </div>
  );
}
