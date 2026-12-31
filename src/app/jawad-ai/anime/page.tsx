import { cookies } from "next/headers";
import Link from "next/link";
import { notFound } from "next/navigation";
import "@/app/jawad-ai/film/film-theme.css";
import "@/app/film/stage/stage.css";
import "./anime.css";
import { createClient } from "@/lib/supabase/server";
import { canUseFilm } from "@/lib/film/access";
import { DRAFT_COOKIE, readDraft } from "@/lib/film/anime-draft";
import { giftDoor, trialDoor } from "@/lib/film/anime-gift";
import { courseTrialView } from "@/lib/film/course-trial";
import { coursePriceView } from "@/lib/film/course-price";
import { ANIME_GIFT } from "@config/anime-gift";
import { jawadLogin } from "@/lib/jawad/server/access";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import type { FilmProject } from "@/lib/film/types";
import { FILM_STAGES } from "@config/film";
import { FILM_STYLES } from "@config/film-styles";
import { ANIME_PATH, ANIME_STYLE_IDS, isAnimeProject } from "@config/film-anime";
import { stylePicturesSafe } from "@/lib/film/style-pictures";
import { FilmBaseProvider } from "@/app/film/FilmBase";
import FilmDecor from "@/app/film/FilmDecor";
import NewAnime from "./NewAnime";
import DoorTrial from "./DoorTrial";
import { readAnimeState } from "@config/film-anime-studio";
import { passCoversList } from "@/lib/jawad/server/unlimited";
import { generatorOfFilmModel } from "@/lib/film/studio-models";

// the lengths in the box's list (0 = تلقائي); a running «لامحدود» pass marks the ones it makes free
const LENGTHS = [5, 10, 15, 20, 25, 30, 35, 40, 45];

export const dynamic = "force-dynamic";
export const metadata = { title: "ستوديو الأنمي", description: "اكتب فكرتك للمخرج الذكي، ويصنع لك الأنمي من السكربت للحلقة." };

const FILM = "/jawad-ai/film";
const stageLabel = (key: string) => FILM_STAGES.find((s) => s.key === key)?.label ?? key;
const stageIcon = (key: string) => FILM_STAGES.find((s) => s.key === key)?.icon ?? "🎞️";

/** «ستوديو الأنمي»: the anime branch of the film maker — its projects, a new anime scene or film, and its styles. */
export default async function AnimeStudio() {
  // open to visitors (the Instagram DM button lands here): they see the studio and write their idea; sign-in only on «ابدأ»
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  const allowed = user ? await canUseFilm(user) : true;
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
  const jar = await cookies();
  const [{ data }, pictures, covered, gift, draft, trialOn, trial, price] = await Promise.all([
    user ? supabase.from("film_projects").select("*").order("updated_at", { ascending: false }) : Promise.resolve({ data: [] as FilmProject[] }),
    stylePicturesSafe(),
    user ? passCoversList(user.id, generatorOfFilmModel("kling-4.5"), LENGTHS.map((d) => ({ resolution: "480p", duration: d }))).catch(() => [] as boolean[]) : Promise.resolve([] as boolean[]),
    giftDoor(user?.id ?? null, jar.get(ANIME_GIFT.cookie)?.value ?? null),
    // what they wrote in Instagram's own browser, opened here in the phone's
    readDraft(jar.get(DRAFT_COOKIE)?.value),
    // «تجربة الدورة»: the student's running 24 hours, or where to write the course's code
    user ? trialDoor(user.id) : null,
    courseTrialView(user?.id),
    // «سعر الدورة»: where to write its code (the same box), or that it is on
    coursePriceView(user?.id),
  ]);
  const freeLengths: number[] = LENGTHS.filter((_, i) => covered[i]);
  const free = freeLengths;
  const projects = ((data ?? []) as FilmProject[]).filter((p) => !p.series_id && isAnimeProject(p));
  const styles = ANIME_STYLE_IDS.map((id) => FILM_STYLES.find((s) => s.id === id)).filter((s) => !!s);

  return (
    <FilmBaseProvider base={FILM}>
      <div className="jw-sec" data-jw-section="film">
        <FilmDecor />
        <div className="fs">
          <div className="fs-room" aria-hidden><div className="beam" /><div className="dust" /><div className="grain" /></div>
          <div className="mx-auto max-w-5xl space-y-5 px-3 pb-20 pt-4">
            {gift.until && !gift.why && (
              <div className="an-gift" role="note" data-jw-gift>
                <b>🎁 فيلمك التجريبي مجاني</b>
                <p>فيلم واحد لكل شخص: لين ٤ شخصيات و١٥ ثانية، على HappyWan بجودة 480p.</p>
                <p>العرض ينتهي {gift.until} بتوقيت السعودية.{user ? "" : " اكتب فكرتك تحت، وتسجّل دخولك لما تضغط «ولّد»، بدون بطاقة."}</p>
              </div>
            )}
            <div className="an-top">
              <video className="an-ad" src="/jawad-ai/anime/ad.mp4" poster="/jawad-ai/anime/ad-poster.jpg" autoPlay muted loop playsInline controls preload="metadata" />
              {/* eslint-disable-next-line @next/next/no-img-element -- our own sticker logo */}
              <img className="an-logo" src="/jawad-ai/anime/logo.webp" alt="ستوديو الأنمي" width={589} height={720} />
              <h1 className="sr-only">ستوديو الأنمي</h1>
            </div>
            <DoorTrial gift={trialOn} trial={trial} price={price} login={user ? null : jawadLogin(ANIME_PATH)} />
            <NewAnime login={user ? null : jawadLogin(ANIME_PATH)} styles={styles.map((st) => ({ id: st.id, name: st.name, picture: pictures[st.id] ?? null }))} free={free} gift={gift} draft={draft} />

            {user && (<section className="space-y-3" aria-labelledby="an-mine">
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
            </section>)}
          </div>
        </div>
      </div>
    </FilmBaseProvider>
  );
}
