import { creditsByService } from "@/lib/film/credits";
import Coined from "@/components/Coined";
import RewindCard from "../[id]/RewindCard";
import Link from "next/link";
import { redirect } from "next/navigation";
import { requireFilmUser, requireProject } from "@/lib/film/access";
import { projectCost } from "@/lib/film/usage";
import { FILM_BUCKET, type FilmAsset } from "@/lib/film/types";
import { createAdminClient } from "@/lib/supabase/admin";
import { FILM_STAGES, STATUS_LABELS } from "@config/film";
import ProjectEditor from "../[id]/ProjectEditor";
import References from "../[id]/References";
import AdConvert from "../[id]/AdConvert";
import AdReferenceVideo from "../[id]/AdReferenceVideo";
import AdStudioTools from "../[id]/AdStudioTools";
import { normalizePrediction } from "@/lib/film/ad-variants";
import { projectKind } from "@config/film";
import { adBrandRole } from "@config/film-ad";
import { adPlanOf, adReferenceVideo } from "@/lib/film/ad-brand";

import { storage } from "@/lib/storage";
import JourneyUpgrade from "../JourneyUpgrade";
/** Where each project stage continues. */
const NEXT_PATH: Record<string, string> = { screenwriter: "/script", sheets: "/sheets", director: "/director", voices: "/voices", done: "/videos" };


export default async function ProjectView({ id, base }: { id: string; base: string }) {
  const { user, allowed } = await requireFilmUser(`${base}/${id}`);
  if (!allowed) redirect(base);
  const project = await requireProject(id, user.id);

  const db = createAdminClient();
  const { data } = await db
    .from("film_assets")
    .select("*")
    .eq("project_id", project.id)
    .eq("kind", "upload")
    .order("created_at", { ascending: true });
  const uploads = (data ?? []) as FilmAsset[];
  // Short-lived links: the files stay private
  const urls = uploads.length
    ? (await storage.from(FILM_BUCKET).createSignedUrls(uploads.map((u) => u.storage_path!), 3600)).data ?? []
    : [];
  // «📣 إعلان»: the brand's pictures are the project's own references, each marked with what it is; the reference ad's
  // frames are kept for the director and not listed
  const references = uploads
    .map((u, i) => ({ id: u.id, name: u.file_name ?? "", url: urls[i]?.signedUrl ?? "", brand: adBrandRole(u.meta?.brand)?.id ?? null }))
    .filter((_, i) => !uploads[i].meta?.ad_reference && !uploads[i].meta?.ad_reference_video && !uploads[i].meta?.style_role);
  const kind = projectKind(project);
  const adPlan = adPlanOf(project);
  const refVideo = kind === "ad" ? await adReferenceVideo(project.id) : null;
  // «🎬 استوديو الإعلان»: whether the ad has a screenplay (to score) and an approved one (to copy), and its last score
  const { data: plays } = kind === "ad" ? await db.from("film_versions").select("status").eq("project_id", project.id).eq("kind", "screenplay") : { data: null };
  const lastPrediction = kind === "ad" && project.intake && typeof project.intake === "object" && (project.intake as Record<string, unknown>).adPrediction ? normalizePrediction((project.intake as Record<string, unknown>).adPrediction) : null;

  const cost = await projectCost(project.id);
  const { count: messageCount } = await db.from("film_messages").select("id", { count: "exact", head: true }).eq("project_id", project.id);
  const scriptStarted = (messageCount ?? 0) > 0;
  const current = FILM_STAGES.findIndex((s) => s.key === project.stage);

  const stage = !project.series_id;
  return (
    <div className="space-y-6">
      {!stage && (
        <header className="space-y-3">
          <h1 className="display text-4xl">{project.title}</h1>
        </header>
      )}

      {(project.workflow_version ?? 1) < 2 && (
        <JourneyUpgrade targetType="project" targetId={project.id} initialKind={project.kind === "film" ? "film" : "scene"} title={project.title} story={project.story} fixedFacts={project.fixed_facts} targetDurationSec={project.target_duration_sec} />
      )}

      <section className="card space-y-3 p-4">
        <div className="flex items-center justify-between">
          <h2 className="text-lg font-extrabold">المرحلة الحالية: {FILM_STAGES[current]?.label}</h2>
          <span className="chip">{scriptStarted ? `${FILM_STAGES[current]?.icon ?? ""} ${current + 1}/${FILM_STAGES.length}` : STATUS_LABELS.draft}</span>
        </div>
        {/* One button to the current section; the sections bar above opens the others */}
        {project.stage === "screenwriter" && !scriptStarted && <p className="text-sm font-bold text-muted">💡 اكتب قصتك تحت 👇 وبعدين اضغط الزر، والسيناريست يبدأ على طول.</p>}
        <Link href={`${base}/${project.id}${NEXT_PATH[project.stage] ?? "/director"}${project.stage === "screenwriter" && !scriptStarted ? "?start=1" : ""}`} className="btn btn-primary w-full">
          {project.stage === "screenwriter"
            ? `✍️ ${scriptStarted ? "كمّل مع السيناريست" : "ابدأ مع السيناريست"}`
            : project.stage === "voices"
              ? "🎙️ كمّل: الأصوات"
              : project.stage === "done"
              ? "🎬 فيديوهاتك (حمّلها قبل ما تنحذف)"
              : `${FILM_STAGES[current]?.icon} كمّل: ${FILM_STAGES[current]?.label}`}
        </Link>
      </section>

      <ProjectEditor
        projectId={project.id}
        locked={scriptStarted}
        kind={project.kind}
        initial={{
          title: project.title,
          story: project.story,
          fixedFacts: project.fixed_facts,
          targetDurationSec: project.target_duration_sec ? String(project.target_duration_sec) : "",
        }}
      />

      {!stage && project.stage !== "screenwriter" && <RewindCard projectId={project.id} />}

      {/* «📣 خلّه إعلان»: a scene or a film becomes an ad before the director starts (or an ad changes its reference) */}
      {!project.series_id && kind !== "lesson" && (project.stage === "screenwriter" || project.stage === "sheets") && <AdConvert projectId={project.id} ad={kind === "ad"} reference={adPlan?.reference ?? ""} />}

      {/* «📼»: an ad's reference clip, sent with every Wan 3.0 generation (any step) */}
      {kind === "ad" && <AdReferenceVideo projectId={project.id} current={refVideo ? { seconds: refVideo.seconds, name: refVideo.name } : null} />}

      {/* «🎬 استوديو الإعلان»: score the ad before generating, and copies that change one thing */}
      {kind === "ad" && <AdStudioTools projectId={project.id} hasScreenplay={(plays ?? []).length > 0} approved={(plays ?? []).some((p) => p.status === "approved")} last={lastPrediction} />}

      <References projectId={project.id} initial={references} ad={kind === "ad"} />

      <section className="card space-y-2 p-4">
        <h2 className="text-lg font-extrabold">تكلفة المشروع إلى الآن</h2>
        <p className="display text-3xl"><Coined text={creditsByService(cost.byService)} size={28} /></p>
        <p className="text-sm font-bold text-muted">كل عملية توليد تنحسب هنا بتكلفتها الفعلية، والعمليات اللي تفشل ما تنحسب.</p>
      </section>
    </div>
  );
}
