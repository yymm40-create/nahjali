// «الجواد الذكي» — the home of a signed-in person, in the front page's colours: a hero that greets them and asks what to make
// (QuickStart), their latest works, every section as a bright card, a line to the packages, and the ads. Mobile first.

import Link from "next/link";
import type { ReactNode } from "react";
import SubsOffer from "./SubsOffer";
import QuickStart, { type QuickSection } from "./QuickStart";
import type { LandingTool } from "./Landing";
import { CREDITS } from "@config/credits";
import type { FirstStepLink } from "@config/jawad/first-steps";
import { REFERRAL } from "@config/referral";
import "./landing.css";
import "./home.css";

export interface RecentWork {
  url: string;
  kind: "image" | "video" | "audio";
  href: string;
  label: string;
}

export default function Home({ now, first, owner, userId, freeImageAvailable, sections, tools, siteTools = [], recent, firstSteps = [], ads, invite = null, contest = null }: { firstSteps?: FirstStepLink[]; now: number; first: string; owner: boolean; userId: string; freeImageAvailable: boolean; sections: QuickSection[]; tools: LandingTool[]; siteTools?: LandingTool[]; recent: RecentWork[]; ads: ReactNode; /** the inviter's percent while «ادعُ واربح» is on */ invite?: number | null; /** the open contest's card */ contest?: ReactNode }) {
  const works = `/jawad-ai/${sections.find((s) => s.output)?.id ?? "images"}?tab=works`;
  return (
    <div className="ld hm jw-light-ok" dir="rtl">
      <Link href={CREDITS.base} className="ld-promo">🎁 بدون اشتراك: كل ريال تشحنه يصير ريال رصيد، وما ينتهي — <b>اشحن رصيدك</b></Link>

      <header className="ld-hero hm-hero">
        <div className="ld-in">
          <span className="ld-eyebrow hm-hi"><i aria-hidden />هلا{first ? ` ${first}` : ""} 👋 حيّاك في الجواد الذكي</span>
          <h1>
            وش <span className="ld-grad">نصنع اليوم</span>؟
          </h1>
          <QuickStart hero sections={sections} userId={userId} loginHref={null} freeImageAvailable={freeImageAvailable} />
          <nav className="hm-links" aria-label="روابط سريعة">
            <Link href={CREDITS.base} className="hot">💳 اشحن رصيدك</Link>
            <Link href="/jawad-ai/subscriptions">📅 الاشتراكات</Link>
            <Link href={works}>🗂️ أعمالي</Link>
            {invite != null && <Link href={REFERRAL.path}>🎁 {REFERRAL.name} {invite}٪</Link>}
            {owner && <Link href="/jawad-ai/admin">⚙️ مركز الإدارة</Link>}
          </nav>
        </div>
      </header>

      {/* an account that has made nothing yet: three ready starts, the idea already written (the owner, 25 December 2026) */}
      {firstSteps.length > 0 && (
        <section className="hm-sec" aria-labelledby="jw-first">
          <div className="ld-in">
            <div className="hm-head">
              <div>
                <h2 id="jw-first">ابدأ من هنا</h2>
                <p style={{ color: "var(--ld-mute)", fontSize: 14, marginTop: 4 }}>
                  {firstSteps[0].free ? "اختر وحدة، والفكرة مكتوبة لك. أول صورة علينا." : "اختر وحدة، والفكرة مكتوبة لك. عدّلها واضغط توليد."}
                </p>
              </div>
            </div>
            <ul className="ld-tools">
              {firstSteps.map((t) => (
                <li key={t.id}>
                  <Link href={t.href} className="ld-tool" style={{ ["--t" as string]: t.tint }}>
                    <span className="ld-ticon" aria-hidden>{t.icon}</span>
                    <b>{t.title}</b>
                    <span>{t.line}</span>
                    <em>{t.free ? "جرّبها مجانًا ←" : "ابدأ ←"}</em>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}
      {contest}

      {/* the weekly and monthly plans, always on the home (the owner, 2 December 2026) */}
      <SubsOffer now={now} />

      {recent.length > 0 && (
        <section className="hm-sec" aria-labelledby="jw-recent">
          <div className="ld-in">
            <div className="hm-head">
              <h2 id="jw-recent">آخر أعمالك</h2>
              <Link href={works}>كل أعمالي ←</Link>
            </div>
            <div className="hm-works">
              {recent.map((t, i) => (
                <Link key={i} href={t.href} className="hm-work" title={t.label}>
                  <span>
                    {t.kind === "video" ? (
                      <video src={`${t.url}#t=0.1`} muted playsInline preload="metadata" />
                    ) : t.kind === "audio" ? (
                      <span className="hm-aud" aria-hidden>🎧</span>
                    ) : (
                      // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL
                      <img src={t.url} alt="" loading="lazy" />
                    )}
                    {t.kind === "video" && <span className="hm-play" aria-hidden>▶</span>}
                  </span>
                  <b dir="auto">{t.label}</b>
                </Link>
              ))}
            </div>
          </div>
        </section>
      )}

      <section className="hm-sec" aria-labelledby="jw-sections">
        <div className="ld-in">
          <div className="hm-head">
            <h2 id="jw-sections">كل أدواتك</h2>
          </div>
          <ul className="ld-tools">
            {tools.map((t) => (
              <li key={t.href}>
                <Link href={t.href} className="ld-tool" style={{ ["--t" as string]: t.tint }}>
                  <span className="ld-ticon" aria-hidden>{t.icon}</span>
                  <b>{t.name}</b>
                  <span>{t.line}</span>
                  <em>افتح ←</em>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {siteTools.length > 0 && (
        <section className="hm-sec hm-branches" aria-labelledby="jw-site-branches">
          <div className="ld-in">
            <div className="hm-head">
              <div>
                <h2 id="jw-site-branches">فروع الموقع</h2>
                <p>انتقل مباشرة للفرع الذي تريده.</p>
              </div>
            </div>
            <ul className="hm-branch-grid">
              {siteTools.map((tool) => (
                <li key={tool.href}>
                  <Link href={tool.href} className="hm-branch-card" style={{ ["--t" as string]: tool.tint }}>
                    <span className="hm-branch-icon" aria-hidden>{tool.icon}</span>
                    <span className="hm-branch-copy"><b>{tool.name}</b><small>{tool.line}</small></span>
                    <em aria-hidden>←</em>
                  </Link>
                </li>
              ))}
            </ul>
          </div>
        </section>
      )}

      <section className="hm-sec">
        <div className="ld-in">
          <div className="hm-packs">
            <div>
              <b>رصيدك يخلص؟ اشحن بباقة 🎁</b>
              <span>بالبطاقة أو مدى أو Apple Pay، ورصيدك ما ينتهي.</span>
            </div>
            <Link href={CREDITS.base} className="ld-cta">شوف الباقات ←</Link>
          </div>
        </div>
      </section>

      {ads && (
        <section className="hm-sec hm-ads" aria-label="إعلانات">
          <div className="ld-in">{ads}</div>
        </section>
      )}
      {!ads && owner && (
        <p className="hm-sec" style={{ textAlign: "center", fontSize: 13, color: "var(--ld-mute)" }}>
          لا توجد إعلانات منشورة. <Link href="/jawad-ai/admin/ads" style={{ color: "var(--ld-gold)" }}>أضف الإعلانات</Link>
        </p>
      )}
    </div>
  );
}
