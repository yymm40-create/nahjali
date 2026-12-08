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

const stageLabel = (key: string) => FILM_STAGES.find((s) => s.key === key)?.label ?? key;
const stageIcon = (key: string) => FILM_STAGES.find((s) => s.key === key)?.icon ?? "🎞️";

/** The screening room's lobby: start a scene, open one of yours, or go to the series. */
export default async function FilmHomeView({ base }: { base: string }) {
  const { user, allowed } = await requireFilmUser(base);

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

  return (
    <div className="fs">
      <div className="fs-room" aria-hidden><div className="beam" /><div className="dust" /><div className="grain" /></div>
      <div className="mx-auto max-w-5xl space-y-8 px-3 pb-20">
        <header className="fs-hero">
          <p className="fs-kicker">استوديو الجواد</p>
          <h1>قصتك، من الفكرة إلى الشاشة</h1>
          <p>مشهد قصير أو فيلم كامل أو مسلسل: سجاد يفهمك ويسأل الناقص، ثم يمشي كل مشهد في نفس رحلة الجودة وأنت تعتمد كل خطوة.</p>
        </header>

        {/* «🎁 عندك كود؟»: the free film attempt («ali14») */}
        <FilmTrialCode />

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
