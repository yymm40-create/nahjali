import { requireFilmUser, requireProject } from "@/lib/film/access";
import { createAdminClient } from "@/lib/supabase/admin";
import Link from "next/link";
import { teamCoinBalance } from "@/lib/coins";
import { memberRights } from "@/lib/film/team";
import { rightsText } from "@/lib/film/team-rights";
import { creditsByService } from "@/lib/film/credits";
import { impactsOf } from "@/lib/film/impact";
import { filmProgress } from "@/lib/film/progress";
import { projectCost } from "@/lib/film/usage";
import FilmNav from "../[id]/FilmNav";
import SajjadPanel from "../SajjadPanel";
import FilmStage from "../stage/FilmStage";
import ContinuityAlerts from "../series/ContinuityAlerts";
import { openAlerts, readWatch } from "@/lib/film/watch";
import Riyal from "@/components/Riyal";
import FilmBackButton from "../FilmBackButton";
import ProjectAccessBar, { type AccessBar } from "@/components/film/ProjectAccessBar";
import { accessOfProject } from "@/lib/film/admin-access";
import { projectJourney } from "@/lib/film/journey";
import { JourneyBar, JourneyProvider } from "../JourneyPicker";
import { projectKind } from "@config/film";
import { redirect } from "next/navigation";
import { readAnimeState } from "@config/film-anime-studio";
import { ANIME_PATH } from "@config/film-anime";

/**
 * Every page of a film project lives inside the scene's one shell («المشهد»: the steps' rail, the meter, the library,
 * سجاد). A scene of «المسلسل الذكي» keeps the series' own look and bar.
 */
export default async function ProjectLayoutView({ id, base, children }: { id: string; base: string; children: React.ReactNode }) {
  const { user, allowed } = await requireFilmUser(`${base}/${id}`);
  // Without access the page itself redirects
  if (!allowed) return children;
  const project = await requireProject(id, user.id);
  // «ستوديو الأنمي» on Higgsfield's path: its own page with tabs, not the film maker's steps
  if (readAnimeState(project.intake)) redirect(`${ANIME_PATH}/${id}`);
  const bar = await accessBar(project.id, project.user_id, user.id);
  const access = bar ? <ProjectAccessBar bar={bar} /> : null;
  // «اختر رحلتك»: the mind that writes this film's texts, shown on every page of it (its owner may change it)
  const journey = await projectJourney(project.id).catch(() => null);
  const journeyBar = <JourneyBar projectId={id} journey={journey} canChange={project.user_id === user.id} />;
  const { count } = await createAdminClient()
    .from("film_versions")
    .select("id", { count: "exact", head: true })
    .eq("project_id", id)
    .eq("kind", "dir_generation")
    .eq("status", "approved");

  if (!project.series_id) {
    const [progress, impacts, cost] = await Promise.all([filmProgress(project), impactsOf(project.id), projectCost(project.id)]);
    return (
      <FilmStage projectId={id} title={project.title} kind={projectKind(project)} stage={project.stage} videosOpen={Boolean(count)} cost={creditsByService(cost.byService)} progress={progress} impacts={impacts}>
        {access}
        {journeyBar}
        <JourneyProvider journey={journey}>{children}</JourneyProvider>
        {/* سجاد: the consultant, who knows this film */}
        <SajjadPanel kind="film" id={id} />
      </FilmStage>
    );
  }

  // a scene of «المسلسل الذكي»: the way back to its series and episode
  let scene: { href: string; text: string; team: { balance: number; rights: string | null } | null } | null = null;
  // this scene's open continuity alerts from سجاد
  let alerts: ReturnType<typeof openAlerts> = [];
  if (project.series_id && project.episode_id) {
    const db = createAdminClient();
    const [{ data: s }, { data: e }] = await Promise.all([
      db.from("film_series").select("title,mode,watch").eq("id", project.series_id).maybeSingle(),
      db.from("film_episodes").select("number").eq("id", project.episode_id).maybeSingle(),
    ]);
    // a team series: what is made here comes out of «نقود الفريق الذكي», and a member sees what they may do
    let team: { balance: number; rights: string | null } | null = null;
    if (s?.mode === "team") {
      const [balance, r] = await Promise.all([teamCoinBalance(project.series_id).catch(() => 0), project.user_id === user.id ? null : memberRights(project.series_id, user.id)]);
      team = { balance, rights: r ? rightsText(r) : null };
    }
    if (s) scene = { href: `${base}/series/${project.series_id}`, text: `📺 ${s.title} · الحلقة ${e?.number ?? "؟"} · المشهد ${project.scene_number ?? "؟"}`, team };
    if (s) alerts = openAlerts(readWatch(s.watch), project.id);
  }
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <FilmBackButton fallback={base} className="film-back" />
        {scene && (
          <>
            <Link href={scene.href} className="inline-flex items-center gap-1 rounded-full bg-[var(--film-navy)] px-3 py-1 text-xs font-extrabold text-white">
              → {scene.text}
            </Link>
            {scene.team && (
              <span className="team-wallet inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-extrabold text-white" title="كل شي ينصنع في هذا المشهد ينقص من نقود الفريق الذكي">
                <Riyal halalas={scene.team.balance} size={18} /> للفريق
              </span>
            )}
            {scene.team?.rights && <span className="chip text-xs">🔑 {scene.team.rights}</span>}
          </>
        )}
      </div>
      <FilmNav projectId={id} stage={project.stage} videosOpen={Boolean(count)} />
      {project.series_id && (alerts.length > 0 || project.stage !== "screenwriter") && (
        <ContinuityAlerts seriesId={project.series_id} sceneId={id} sceneKind="film" canAct alerts={alerts.map((a) => ({ ...a }))} />
      )}
      {access}
      {journeyBar}
      <JourneyProvider journey={journey}>{children}</JourneyProvider>
      {/* سجاد: the consultant, who knows this film (and its series) */}
      <SajjadPanel kind="film" id={id} />
    </div>
  );
}

/** «اسمح للأدمن بالدخول»: the owner sees the admin he let in; the admin sees he works on someone else's project. */
async function accessBar(projectId: string, ownerId: string, userId: string): Promise<AccessBar | null> {
  const rows = (await accessOfProject(projectId)).filter((r) => r.status === "approved");
  if (!rows.length) return null;
  if (userId === ownerId) return { role: "owner", grants: rows.map((r) => ({ id: r.id })) };
  const mine = rows.find((r) => r.admin_id === userId);
  if (!mine) return null;
  const { data } = await createAdminClient().auth.admin.getUserById(ownerId);
  return { role: "admin", id: mine.id, ownerEmail: data.user?.email ?? "" };
}
