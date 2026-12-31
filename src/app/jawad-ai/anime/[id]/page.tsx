import { redirect } from "next/navigation";
import "@/app/jawad-ai/film/film-theme.css";
import "@/app/film/stage/stage.css";
import "../anime.css";
import { requireFilmUser, requireProject } from "@/lib/film/access";
import { animeView } from "@/lib/film/anime-studio";
import { stylePicturesSafe } from "@/lib/film/style-pictures";
import { FILM_STYLES } from "@config/film-styles";
import { ANIME_PATH, ANIME_STYLE_IDS } from "@config/film-anime";
import { readAnimeState } from "@config/film-anime-studio";
import FilmDecor from "@/app/film/FilmDecor";
import AnimeWorkspace from "./AnimeWorkspace";

export const dynamic = "force-dynamic";
export const metadata = { title: "ستوديو الأنمي" };

/** One anime project on Higgsfield's path: the brief, the script, the elements, the scenes, the smart director, every generation. */
export default async function AnimeProjectPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ go?: string | string[] }> }) {
  const { id } = await params;
  // «?go=1»: started from the studio's chat — its idea is read at once into scenes and characters
  const go = (await searchParams).go === "1";
  const { user, allowed } = await requireFilmUser(`${ANIME_PATH}/${id}`);
  if (!allowed) redirect(ANIME_PATH);
  const project = await requireProject(id, user.id);
  // an older anime project (on the film maker's steps) opens there
  if (!readAnimeState(project.intake)) redirect(`/jawad-ai/film/${id}`);
  const [view, pictures] = await Promise.all([animeView(project, user), stylePicturesSafe()]);
  const styles = ANIME_STYLE_IDS.flatMap((sid) => {
    const s = FILM_STYLES.find((x) => x.id === sid);
    return s ? [{ id: s.id, name: s.name, school: s.school, picture: pictures[s.id] ?? null, real: !!s.photoreal }] : [];
  });
  return (
    <div className="jw-sec" data-jw-section="film">
      <FilmDecor />
      <div className="fs">
        <div className="fs-room" aria-hidden><div className="beam" /><div className="dust" /><div className="grain" /></div>
        <AnimeWorkspace projectId={id} title={project.title} initial={view} styles={styles} autoRead={go} />
      </div>
    </div>
  );
}
