// «الاشتراكات الأسبوعية والشهرية» on the home page and the offers page (the owner, 2 December 2026): each kind of plan at its cheapest
// real price, read from the plans themselves (config/jawad/subscriptions.ts) so a price changed there changes here. While the
// offer «مب عرض واحد عرضين!!» is on (15% off for 3 days, decided by the server's clock in `subPrice`) the old price is struck, the
// new one shown and a count-down runs; when it ends the same pages show the usual prices. Server components.

import Link from "next/link";
import Riyal from "@/components/Riyal";
import SubsClock from "./SubsClock";
import { PERIOD_LABEL, SUBSCRIPTIONS, SUB_GROUPS, SUB_OFFER, SUB_PLANS, subOfferEnd, subOfferOn, subPrice, type SubPeriod, type SubPlan } from "@config/jawad/subscriptions";

/** the groups the block shows (the carousel plan only works in one section, so it stays on the plans page) */
const SHOWN: SubPlan["group"][] = ["images", "video", "all", "robots", "film"];

/** the cheapest plan of each shown group */
function cheapestPerGroup() {
  return SUB_GROUPS.filter((g) => SHOWN.includes(g.key))
    .map((g) => {
      const cheapest = SUB_PLANS.filter((p) => p.group === g.key).reduce<SubPlan | null>((a, p) => (!a || p.price.week < a.price.week ? p : a), null);
      return cheapest ? { ...g, plan: cheapest } : null;
    })
    .filter((c): c is NonNullable<typeof c> => !!c);
}

/** The offer's headline, the clock and the line under it (nothing while the offer is off). */
export function OfferHead({ now, big = false }: { now: number; big?: boolean }) {
  if (!subOfferOn(now)) return null;
  return (
    <div className={`so-head${big ? " so-head-big" : ""}`}>
      <span className="so-fire">🔥 خصم {SUB_OFFER.percent}٪ · {SUB_OFFER.hours / 24} أيام بس</span>
      <p className="so-headline">{SUB_OFFER.headline}</p>
      <p className="so-two">
        <span>العرض الأول: كل الاشتراكات <b>الأسبوعية</b></span> <span>العرض الثاني: كل الاشتراكات <b>الشهرية</b></span>
      </p>
      <SubsClock endsAt={subOfferEnd()} serverNow={now} />
    </div>
  );
}

/** One price, with the old one struck while the offer is on. */
function Price({ plan, period, now, size = 18 }: { plan: SubPlan; period: SubPeriod; now: number; size?: number }) {
  const p = subPrice(plan, period, now);
  return <Riyal halalas={p.halalas} was={p.was} size={size} className="so-pn" />;
}

/** Home: the block under the first screen. */
export default function SubsOffer({ className = "", now }: { className?: string; now: number }) {
  const cards = cheapestPerGroup();
  if (!cards.length) return null;
  const on = subOfferOn(now);
  return (
    <section className={`so ${on ? "so-on" : ""} ${className}`} aria-labelledby="so-h">
      <div className="ld-in">
        <div className="so-box">
          {on ? <OfferHead now={now} /> : <span className="so-pill">📅 اشتراك أسبوعي أو شهري</span>}
          <h2 id="so-h" className={on ? "sr-only" : "so-h"}>
            {on ? SUB_OFFER.headline : <>حصتك <span className="ld-grad">كل يوم</span>، وما توقف أبدًا</>}
          </h2>
          <p className="so-lead">بدون نقاط وبدون عدّ رصيد: حصة تتجدد كل يوم الساعة ١٢ بالليل، وإذا خلصت تكمل مجانًا بانتظار بسيط (ما عدا ردود صانع الأفلام).</p>
          <ul className="so-cards">
            {cards.map((c) => (
              <li key={c.key}>
                <Link href={`${SUBSCRIPTIONS.path}#g-${c.key}`} className="so-card">
                  <span className="so-title">
                    <span aria-hidden>{c.icon}</span> {c.title}
                  </span>
                  <span className="so-line">{c.plan.line}</span>
                  <span className="so-prices">
                    <small>تبدأ من</small>
                    <span>
                      <small>أسبوعي</small> <Price plan={c.plan} period="week" now={now} />
                    </span>
                    <span>
                      <small>شهري</small> <Price plan={c.plan} period="month" now={now} />
                    </span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
          <div className="so-actions">
            {on ? (
              <>
                <Link href={`${SUBSCRIPTIONS.path}?p=week`} className="ld-cta">العرض الأسبوعي ←</Link>
                <Link href={`${SUBSCRIPTIONS.path}?p=month`} className="ld-cta">العرض الشهري ←</Link>
              </>
            ) : (
              <Link href={SUBSCRIPTIONS.path} className="ld-cta">شوف الاشتراكات واشترك ←</Link>
            )}
          </div>
          <Link href={SUB_OFFER.path} className="so-more">كل العروض ←</Link>
        </div>
      </div>
    </section>
  );
}

/** The offers page's top: the two offers, weekly and monthly, each with its prices and its own button. */
export function TwoOffers({ now }: { now: number }) {
  const cards = cheapestPerGroup();
  const on = subOfferOn(now);
  return (
    <section className={`so so-hub ${on ? "so-on" : ""}`} aria-label="الاشتراكات">
      <div className="ld-in">
        <div className="so-box">
          {on ? <OfferHead now={now} big /> : <span className="so-pill">📅 الاشتراكات · حصتك كل يوم</span>}
          <div className="so-two-cols">
            {(["week", "month"] as SubPeriod[]).map((period) => (
              <div key={period} className="so-offer">
                <h2 className="so-offer-h">{on ? `العرض ${period === "week" ? "الأول" : "الثاني"}: ` : ""}الاشتراك {PERIOD_LABEL[period]}</h2>
                <p className="so-offer-d">{on ? `خصم ${SUB_OFFER.percent}٪ على كل الاشتراكات ${period === "week" ? "الأسبوعية" : "الشهرية"} · ` : ""}الأسعار تبدأ من:</p>
                <ul className="so-rows">
                  {cards.map((c) => (
                    <li key={c.key}>
                      <span><span aria-hidden>{c.icon}</span> {c.title}</span>
                      <Price plan={c.plan} period={period} now={now} />
                    </li>
                  ))}
                </ul>
                <Link href={`${SUBSCRIPTIONS.path}?p=${period}`} className="ld-cta">اشترك {PERIOD_LABEL[period]} ←</Link>
              </div>
            ))}
          </div>
          <p className="so-lead">كل اشتراك: حصة تتجدد كل يوم الساعة ١٢ بالليل، وإذا خلصت تكمل مجانًا بانتظار بسيط (ما عدا ردود صانع الأفلام).</p>
          <Link href={SUBSCRIPTIONS.path} className="so-more">كل الباقات بتفاصيلها ←</Link>
        </div>
      </div>
    </section>
  );
}
