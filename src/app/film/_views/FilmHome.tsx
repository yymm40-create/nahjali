import Link from "next/link";
import "@/app/jawad-ai/film/film-theme.css";
import "../stage/stage.css";
import { createClient } from "@/lib/supabase/server";
import { requireFilmUser } from "@/lib/film/access";
import type { FilmProject } from "@/lib/film/types";
import { FILM_STAGES } from "@config/film";
import { STEPS } from "../stage/steps";
import { sharedWithAdmin } from "@/lib/film/admin-access";
import { isAdmin } from "@config/site";
import FilmTrialCode from "./FilmTrialCode";
import { after } from "next/server";
import { countUse } from "@/lib/feature-use";
import { filmTrialState } from "@/lib/jawad/server/subscriptions";
import { SUBSCRIPTIONS, secondsText } from "@config/jawad/subscriptions";

const stageLabel = (key: string) => FILM_STAGES.find((s) => s.key === key)?.label ?? key;
const stageIcon = (key: string) => FILM_STAGES.find((s) => s.key === key)?.icon ?? "🎞️";

/** The screening room's lobby: start a scene, open one of yours, or go to the series. */
export default async function FilmHomeView({ base, code }: { base: string; code?: string }) {
  const { user, allowed } = await requireFilmUser(code ? `${base}?code=${encodeURIComponent(code)}` : base);

  if (!allowed) {
    return (
      <div className="fs">
        <div className="fs-room" aria-hidden><div className="beam" /><div className="grain" /></div>
        <div className="card mx-auto max-w-lg space-y-3 p-6 text-center">
          <p className="text-5xl">🎬</p>
          <h1 className="display text-3xl">صانع الأفلام الذكي: قريبًا</h1>
          <p className="font-bold text-muted">هذا القسم تحت التطوير ومتاح لحسابات محددة حاليًا. بنعلن عنه أول ما يجهز إن شاء الله.</p>
          <Link href={base === "/film" ? "/" : "/jawad-ai"} className="btn btn-ghost">الرئيسية</Link>
        </div>
      </div>
    );
  }

  // Read through RLS: the user only ever sees their own projects
  const supabase = await createClient();
  const { data } = await supabase.from("film_projects").select("*").order("updated_at", { ascending: false });
  // a series' scenes live in their series («المسلسل الذكي»)
  const projects = ((data ?? []) as FilmProject[]).filter((p) => !p.series_id);
  // «اسمح للأدمن بالدخول»: the projects their owners let this admin into (worked on directly, in their owners' accounts)
  const shared = isAdmin(user.email) ? await sharedWithAdmin(user.id) : [];
  // «🎁 تجربة صانع الأفلام»: what is left of it while it runs, a way on once it is over, else the code box
  const trial = base.startsWith("/jawad-ai") ? await filmTrialState(user.id).catch(() => ({ running: null, used: false })) : { running: null, used: false };
  const t = trial.running;
  // «استخدام المزايا»: the first step of the film maker's road
  if (base.startsWith("/jawad-ai")) after(() => countUse(user.id, "film.home_open"));

  return (
    <div className="fs">
      <div className="fs-room" aria-hidden><div className="beam" /><div className="dust" /><div className="grain" /></div>
      <div className="mx-auto max-w-5xl space-y-8 px-3 pb-20">
        <header className="fs-hero">
          <p className="fs-kicker">استوديو الجواد</p>
          <h1>قصتك، من الفكرة إلى الشاشة</h1>
          <p>مشهد قصير أو فيلم كامل أو مسلسل: سجاد يفهمك ويسأل الناقص، ثم يمشي كل مشهد في نفس رحلة الجودة وأنت تعتمد كل خطوة.</p>
        </header>

        {/* «🎁 عندك كود؟»: the free film attempt («ali14») — or, once taken, what is left of it */}
        {t ? (
          <section className="card mx-auto max-w-xl space-y-2 p-5 text-center" aria-label="تجربتك المجانية">
            <p className="text-lg font-extrabold">🎁 تجربتك المجانية شغالة</p>
            <p className="font-bold text-muted">
              باقي فيها: {[t.video ? `${secondsText(t.video.fastLeft)} فيديو Wan 3.0` : "", t.images ? `${t.images.fastLeft} صورة` : "", t.robots ? `حوالي ${t.robots.repliesLeft} رد` : ""].filter(Boolean).join(" · ")}
            </p>
            <p className="text-sm font-bold text-muted">تنتهي بعد {t.daysLeft} {t.daysLeft === 1 ? "يوم" : "أيام"}.</p>
            <Link href={projects.length ? `${base}/${projects[0].id}` : `${base}/new`} className="btn btn-primary">{projects.length ? "كمّل فيلمك ←" : "ابدأ فيلمك الحين ←"}</Link>
          </section>
        ) : trial.used ? (
          <section className="card mx-auto max-w-xl space-y-2 p-5 text-center" aria-label="تجربتك المجانية">
            <p className="text-lg font-extrabold">خلصت تجربتك المجانية 🎬</p>
            <p className="font-bold text-muted">تقدر تكمل بالمحفظة، أو بباقة صانع الأفلام الأسبوعية أو الشهرية.</p>
            <Link href={`${SUBSCRIPTIONS.path}#g-film`} className="btn btn-primary">شوف باقات صانع الأفلام ←</Link>
          </section>
        ) : (
          <FilmTrialCode initialCode={code} startHref={`${base}/new`} />
        )}

        {/* what to start — kept apart from the person's own projects */}
        <section className="space-y-3" aria-labelledby="fs-start">
          <h2 id="fs-start" className="fs-group">وش تبي تصنع؟</h2>
          <div className="fs-posters fs-starts">
            <Link href={`${base}/new`} className="fs-poster new">
              <span className="ic" aria-hidden>🎬</span>
              <span className="st">جديد</span>
              <h3>مشهد أو فيلم جديد</h3>
              <p>سجاد يفهم الفكرة أول، ثم يسلّمها للسيناريست بدون تخمين.</p>
            </Link>
            <Link href={`${base}/series`} className="fs-poster series">
              <span className="ic" aria-hidden>📺</span>
              <span className="st">مع سجاد</span>
              <h3>المسلسل الذكي</h3>
              <p>حلقات ومشاهد، لحالك أو مع فريقك.</p>
            </Link>
          </div>
        </section>

        <section className="space-y-3" aria-labelledby="fs-mine">
          <h2 id="fs-mine" className="fs-group">
            مشاريعي {projects.length > 0 && <small>({projects.length})</small>}
          </h2>
          {projects.length ? (
            <div className="fs-posters">
              {projects.map((p, i) => (
                <Link key={p.id} href={`${base}/${p.id}`} className="fs-poster" style={{ animationDelay: `${Math.min(i, 8) * 0.05}s` }}>
                  <span className="ic" aria-hidden>{stageIcon(p.stage)}</span>
                  <span className="st">{stageLabel(p.stage)}</span>
                  <h3 className="line-clamp-3">{p.title}</h3>
                  <p>آخر تعديل {new Date(p.updated_at).toLocaleDateString("ar-SA")}</p>
                </Link>
              ))}
            </div>
          ) : (
            <p className="fs-glass p-4 text-sm font-bold text-muted">ما عندك مشاريع للحين. ابدأ «مشهد جديد» فوق، ومشاريعك تطلع هنا.</p>
          )}
        </section>

        {shared.length > 0 && (
          <section className="space-y-3" aria-labelledby="fs-shared">
            <h2 id="fs-shared" className="fs-group">
              🔑 مشاريع سمحوا لك فيها <small>({shared.length})</small>
            </h2>
            <p className="text-xs font-bold text-muted">كل تعديل تسويه هنا يصير في مشروع صاحبه نفسه، وتكلفته عليك.</p>
            <div className="fs-posters">
              {shared.map((p) => (
                <Link key={p.id} href={`${base}/${p.id}`} className="fs-poster">
                  <span className="ic" aria-hidden>{stageIcon(p.stage)}</span>
                  <span className="st">{stageLabel(p.stage)}</span>
                  <h3 className="line-clamp-3">{p.title}</h3>
                  <p dir="ltr">{p.ownerEmail}</p>
                </Link>
              ))}
            </div>
          </section>
        )}

        <section className="fs-glass space-y-3 p-4" aria-label="كيف يمشي المشهد">
          <h2 className="font-black">كيف يمشي المشهد؟</h2>
          <ol className="grid gap-2 sm:grid-cols-2 lg:grid-cols-4">
            {STEPS.filter((s) => s.key !== "story").map((s, i) => (
              <li key={s.key} className="fs-step" style={{ pointerEvents: "none" }}>
                <span className="n">{i + 1}</span>
                <span className="t"><b>{s.icon} {s.label}</b><small>{s.hint}</small></span>
              </li>
            ))}
          </ol>
          <p className="text-xs font-bold text-muted">كل الخطوات في صفحة وحدة: تتقدّم وترجع متى ما تبي، واللي تغيّره ما يعيد إلا اللي يتأثر فيه فعلًا.</p>
        </section>
      </div>
    </div>
  );
}
