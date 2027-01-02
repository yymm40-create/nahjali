import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import "@/app/jawad-ai/film/film-theme.css";
import "@/app/film/stage/stage.css";
import "../../anime.css";
import FilmDecor from "@/app/film/FilmDecor";
import { requireFilmUser } from "@/lib/film/access";
import { ANIME_PATH } from "@config/film-anime";
import { isReadyId, readyPath, readyPoster, readyShot } from "@config/film-anime-ready";
import OpenReady from "./OpenReady";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "مشروع جاهز · ستوديو الأنمي", robots: { index: false } };

/** «افتح المشروع جاهز» of «ملف التعليم»: signs the visitor in, then opens the shot as his own project of the studio. */
export default async function ReadyProjectPage({ params }: { params: Promise<{ shot: string }> }) {
  const { shot } = await params;
  if (!isReadyId(shot)) notFound();
  const { allowed } = await requireFilmUser(readyPath(shot));
  if (!allowed) redirect(ANIME_PATH);
  return (
    <div className="jw-sec" data-jw-section="film">
      <FilmDecor />
      <div className="fs">
        <div className="fs-room" aria-hidden><div className="beam" /><div className="dust" /><div className="grain" /></div>
        <OpenReady shot={shot} title={readyShot(shot).title} poster={readyPoster(shot)} />
      </div>
    </div>
  );
}
