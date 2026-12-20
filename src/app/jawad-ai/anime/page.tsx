import Link from "next/link";
import { notFound } from "next/navigation";
import "@/app/jawad-ai/film/film-theme.css";
import "@/app/film/stage/stage.css";
import { createClient } from "@/lib/supabase/server";
import { requireFilmUser } from "@/lib/film/access";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import type { FilmProject } from "@/lib/film/types";
import { FILM_STAGES } from "@config/film";
import { FILM_STYLES } from "@config/film-styles";
import { ANIME_PATH, ANIME_STYLE_IDS, isAnimeProject } from "@config/film-anime";
import { stylePicturesSafe } from "@/lib/film/style-pictures";
import { FilmBaseProvider } from "@/app/film/FilmBase";
import FilmDecor from "@/app/film/FilmDecor";
import NewAnime from "./NewAnime";
import { readAnimeState } from "@config/film-anime-studio";

export const dynamic = "force-dynamic";
export const metadata = { title: "ستوديو الأنمي", description: "أنمي من السكربت للحلقة: استخرج الشخصيات والأماكن والأغراض، ارسم كل عنصر ونسخه، وابنِ كل مشهد بأداة الأنمي، والمخرج الذكي يكتب البرومبت ويولّد ويركّب الحلقة — بكل مولدات الفيديو." };

const FILM = "/jawad-ai/film";
const stageLabel = (key: string) => FILM_STAGES.find((s) => s.key === key)?.label ?? key;
const stageIcon = (key: string) => FILM_STAGES.find((s) => s.key === key)?.icon ?? "🎞️";

/** «ستوديو الأنمي»: the anime branch of the film maker — its projects, a new anime scene or film, and its styles. */
export default async function AnimeStudio() {
  const { user, allowed } = await requireFilmUser(ANIME_PATH);
  const rt = await loadRuntime();
  const section = rt.sections.find((s) => s.implementation === "anime");
  if (!section || (!section.enabled && !user)) notFound();
  if (!allowed) {
    return (
      <div className="card mx-auto max-w-lg space-y-3 p-6 text-center">
        <p className="text-5xl">🌸</p>
        <h1 className="display text-3xl">ستوديو الأنمي</h1>
        <p className="font-bold text-muted">ستوديو الأنمي جزء من صانع الأفلام. افتح صانع الأفلام أول وبعدها ارجع هنا.</p>
        <Link href={FILM} className="btn btn-primary">صانع الأفلام ←</Link>
      </div>
    );
  }
  const supabase = await createClient();
  const [{ data }, pictures] = await Promise.all([supabase.from("film_projects").select("*").order("updated_at", { ascending: false }), stylePicturesSafe()]);
  const projects = ((data ?? []) as FilmProject[]).filter((p) => !p.series_id && isAnimeProject(p));
  const styles = ANIME_STYLE_IDS.map((id) => FILM_STYLES.find((s) => s.id === id)).filter((s) => !!s);

  return (
    <FilmBaseProvider base={FILM}>
      <div className="jw-sec" data-jw-section="film">
        <FilmDecor />
        <div className="fs">
          <div className="fs-room" aria-hidden><div className="beam" /><div className="dust" /><div className="grain" /></div>
          <div className="mx-auto max-w-5xl space-y-8 px-3 pb-20 pt-6">
            <header className="fs-hero">
              <p className="fs-kicker">🌸 ستوديو الأنمي</p>
              <h1>أنميك، من الفكرة إلى الشاشة</h1>
              <p>نفس مسار ستوديو الأنمي في هقسفيلد: ترفع السكربت وتستخرج منه الحلقات والمشاهد والشخصيات والأماكن والأغراض، ترسم كل عنصر ونسخه، تبني كل مشهد بأداة الأنمي (الستايل والباليت والنوع والإيقاع والرسمات في الثانية)، والمخرج الذكي يكتب البرومبت على حد كل مولّد ويولّد الحلقة ويركّبها. كل المولدات: Kling 4.5 وKling 4.0 وSeedance وWan وHappyWan وPixVerse.</p>
            </header>

            <section className="space-y-3" aria-labelledby="an-start">
              <h2 id="an-start" className="fs-group">وش تبي تصنع؟</h2>
              <NewAnime />
            </section>

            <section className="space-y-3" aria-labelledby="an-styles">
              <h2 id="an-styles" className="fs-group">ستايلات الأنمي <small>({styles.length})</small></h2>
              <p className="text-xs font-bold text-muted">تختار واحد منها في ملخص مشروعك، وكل مشهد يقدر ياخذ ستايله في أداة الأنمي.</p>
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {styles.map((s) => (
                  <div key={s.id} className="fs-glass overflow-hidden rounded-2xl">
                    {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                    {pictures[s.id] ? <img src={pictures[s.id]} alt={s.name} className="aspect-video w-full object-cover" loading="lazy" /> : <div className="aspect-video w-full bg-black/10" />}
                    <div className="space-y-1 p-2">
                      <b className="block text-sm">{s.name}</b>
                      <small className="block text-xs text-muted">{s.school}</small>
                    </div>
                  </div>
                ))}
              </div>
            </section>

            <section className="space-y-3" aria-labelledby="an-mine">
              <h2 id="an-mine" className="fs-group">مشاريع الأنمي {projects.length > 0 && <small>({projects.length})</small>}</h2>
              {projects.length ? (
                <div className="fs-posters">
                  {projects.map((p) => (
                    <Link key={p.id} href={readAnimeState(p.intake) ? `${ANIME_PATH}/${p.id}` : `${FILM}/${p.id}`} className="fs-poster">
                      <span className="ic" aria-hidden>{readAnimeState(p.intake) ? "🌸" : stageIcon(p.stage)}</span>
                      <span className="st">{readAnimeState(p.intake) ? "ستوديو الأنمي" : stageLabel(p.stage)}</span>
                      <h3 className="line-clamp-3">{p.title}</h3>
                      <p>آخر تعديل {new Date(p.updated_at).toLocaleDateString("ar-SA")}</p>
                    </Link>
                  ))}
                </div>
              ) : (
                <p className="fs-glass p-4 text-sm font-bold text-muted">ما عندك مشاريع أنمي للحين. ابدأ مشروع أنمي فوق.</p>
              )}
            </section>
          </div>
        </div>
      </div>
    </FilmBaseProvider>
  );
}
