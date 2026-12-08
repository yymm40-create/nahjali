import Link from "next/link";
import Riyal from "@/components/Riyal";
import { FILM_TERMS, PERIOD_LABEL, S20, S25, SUBSCRIPTIONS, SUB_PLANS, WAN, filmPlanGives, subPrice, type SubPeriod } from "@config/jawad/subscriptions";

const MODEL_NAME: Record<string, string> = { [WAN]: "Wan 3.0", [S20]: "Seedance 2.0", [S25]: "Seedance 2.5" };
const MIND: Record<string, string> = { sonnet: "«الرشيق»", opus: "«الأصيل»" };
const ar = (n: number) => n.toLocaleString("ar-SA");

/**
 * «باقات صانع الأفلام» on the offers page: the three film plans, each leading with the number of videos (a day, a week, a
 * month — the share and the free slow lane together), the weekly and monthly price and the plans' terms word for word.
 */
export default function FilmPlans({ now }: { now: number }) {
  const plans = SUB_PLANS.filter((p) => p.group === "film");
  if (!plans.length) return null;
  return (
    <section className="ld-sec of-sec of-film" id="film-plans" aria-labelledby="of-film-h">
      <div className="ld-in">
        <span className="ld-eyebrow"><i aria-hidden />جديد · باقات صانع الأفلام</span>
        <h2 id="of-film-h" className="of-film-h">
          فيلمك <span className="ld-grad">كل يوم</span>: السيناريو والشيتات والفيديو في باقة وحدة
        </h2>
        <ul className="of-cards">
          {plans.map((p) => {
            const f = filmPlanGives(p);
            return (
              <li key={p.key} className={`of-card${p.basic ? " of-card-main" : ""}`}>
                {p.basic && <span className="of-badge">الأكثر طلبًا</span>}
                <h3>{p.name}</h3>
                <p className="of-big">
                  حتى <b>{ar(f.videosDay)}</b> فيديو يوميًا
                </p>
                <p className="of-sub">{ar(f.videosWeek)} فيديو بالأسبوع · {ar(f.videosMonth)} فيديو بالشهر</p>
                <ul className="of-bullets">
                  <li>
                    {ar(f.videosFast)} فيديو فوري بـ {f.fast.map((g) => MODEL_NAME[g] ?? g).join(" أو ")}، و{ar(f.videosFast)} مجانية بانتظار بسيط بـ {f.slow.map((g) => MODEL_NAME[g] ?? g).join(" أو ")}
                  </li>
                  <li>كل فيديو لين ١٠ ثواني (480p)</li>
                  <li>{ar(f.picturesDay)} صورة يوميًا للشيتات والستايل ({ar(f.picturesMonth)} بالشهر)</li>
                  <li>
                    حوالي {ar(f.replies)} رد يوميًا مع {MIND[p.robots?.per ?? ""] ?? ""}: السيناريست وصانع الشيت والمخرج
                  </li>
                </ul>
                <div className="of-prices">
                  {(["week", "month"] as SubPeriod[]).map((period) => {
                    const pr = subPrice(p, period, now);
                    return (
                      <Link key={period} href={`${SUBSCRIPTIONS.path}?p=${period}#g-film`} className={period === "month" ? "ld-cta" : "ld-ghost"}>
                        <span>{PERIOD_LABEL[period]}</span>
                        <Riyal halalas={pr.halalas} was={pr.was} size={18} />
                      </Link>
                    );
                  })}
                </div>
              </li>
            );
          })}
        </ul>
        <div className="of-terms" role="note" aria-label="شروط باقات صانع الأفلام">
          <b>الشروط</b>
          <ul>
            {FILM_TERMS.map((t) => (
              <li key={t}>{t}</li>
            ))}
          </ul>
        </div>
      </div>
    </section>
  );
}
