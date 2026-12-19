import NewFilmView from "@/app/film/_views/NewFilm";

export const metadata = { title: "مشروع فيلم جديد" };

export default async function JawadNewFilm({ searchParams }: { searchParams: Promise<{ map?: string; anime?: string }> }) {
  const q = await searchParams;
  return <NewFilmView base="/jawad-ai/film" map={q.map === "1"} anime={q.anime === "1"} />;
}
