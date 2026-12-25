import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import Riyal from "@/components/Riyal";
import GuestTry from "@/components/jawad/GuestTry";
import { unitPrices } from "@/lib/credits/yields";
import { jawadSession } from "@/lib/jawad/server/access";
import { signupFreeImageEligible } from "@/lib/jawad/server/free-image";
import { guestTryOpen } from "@/lib/jawad/server/guest-try";
import { MAKE_BASE, studioIdeaHref, useCase as caseOf } from "@config/jawad/use-cases";
import { SITE_URL } from "@config/site";
import "@/components/jawad/landing.css";
import "../../models/models.css";
import "../make.css";

// the words are the same for everyone; only the top differs (a visitor's try box, or the ideas opening the studio)
export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props, parent: ResolvingMetadata): Promise<Metadata> {
  const u = caseOf((await params).slug);
  if (!u) return { title: "غير موجود", robots: { index: false } };
  const url = `${SITE_URL}${MAKE_BASE}/${u.slug}`;
  const { title, description } = u;
  // the platform's own picture: these pages have no picture of their own
  const images = (await parent).openGraph?.images ?? [];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: "الجواد الذكي", locale: "ar_SA", type: "article", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

/** One use case's public page: its ideas to try at once, how it is made, what a beginner would not know, and honest answers. */
export default async function MakeDetail({ params }: Props) {
  const u = caseOf((await params).slug);
  if (!u) notFound();
  const { user } = await jawadSession();
  const [tryOn, freeImageOn, units] = await Promise.all([
    user ? false : guestTryOpen().catch(() => false),
    user ? false : signupFreeImageEligible(new Date().toISOString()).catch(() => false),
    unitPrices().catch(() => null),
  ]);
  const url = `${SITE_URL}${MAKE_BASE}/${u.slug}`;
  const ld = JSON.stringify({
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "BreadcrumbList",
        itemListElement: [
          { "@type": "ListItem", position: 1, name: "الجواد الذكي", item: `${SITE_URL}/jawad-ai` },
          { "@type": "ListItem", position: 2, name: "وش تقدر تصنع", item: `${SITE_URL}${MAKE_BASE}` },
          { "@type": "ListItem", position: 3, name: u.name, item: url },
        ],
      },
      { "@type": "FAQPage", mainEntity: u.faq.map((f) => ({ "@type": "Question", name: f.q, acceptedAnswer: { "@type": "Answer", text: f.a } })) },
    ],
  }).replace(/</g, "\\u003c");

  return (
    <main className="md" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: ld }} />
      <nav className="md-crumbs" aria-label="مسار الصفحة">
        <Link href="/jawad-ai">الجواد الذكي</Link> ‹ <Link href={MAKE_BASE}>وش تقدر تصنع</Link> ‹ <span>{u.name}</span>
      </nav>
      <h1>{u.h1}</h1>
      <p className="md-lead">{u.intro}</p>
      {tryOn && (
        <div className="ld mk-try">
          <GuestTry key={u.slug} freeImageOn={freeImageOn} ideas={u.ideas} text={u.ideas[0].text} />
        </div>
      )}

      <section>
        <h2 className="md-h2">ثلاث أفكار جاهزة</h2>
        <ul className="md-list">
          {u.ideas.map((x) => (
            <li key={x.label}>
              <b>{x.label}</b>
              <span>{x.text}</span>
              {!tryOn && <div><Link href={studioIdeaHref(x.text)}>افتحها في الاستوديو ←</Link></div>}
            </li>
          ))}
        </ul>
        <p className="md-note">{tryOn ? "تلقاها أزرار في المربع فوق: اضغط وحدة وتنكتب لك." : "تنفتح لك مكتوبة، تعدّل عليها، وما يبدأ شي لين تضغط أنت."}</p>
      </section>

      <section>
        <h2 className="md-h2">كيف تسويها</h2>
        <ol className="md-list mk-steps">
          {u.steps.map((s) => <li key={s.title}><b>{s.title}</b><span>{s.text}</span></li>)}
        </ol>
      </section>

      <section>
        <h2 className="md-h2">نصايح تفرق في النتيجة</h2>
        <ul className="md-list mk-two">
          {u.tips.map((t) => <li key={t.title}><b>{t.title}</b><span>{t.text}</span></li>)}
        </ul>
      </section>

      <section>
        <h2 className="md-h2">أسئلة يسألونها الناس</h2>
        <ul className="md-list">
          {u.faq.map((f) => <li key={f.q}><b>{f.q}</b><span>{f.a}</span></li>)}
        </ul>
      </section>

      <section>
        <h2 className="md-h2">كمّل شغلك في الجواد</h2>
        {units && units.image > 0 && <p className="md-note">الصورة من رصيدك تبدأ من <Riyal halalas={units.image} size={13} />، والسعر الدقيق يبين لك قبل ما تضغط.</p>}
        <div className="md-actions">
          {u.next.map((n) => <Link key={n.href} href={n.href} className="md-ghost">{n.label}</Link>)}
          <Link href="/jawad-ai/credits" className="md-ghost">شوف الباقات</Link>
        </div>
      </section>

      <section>
        <h2 className="md-h2">قريب منها</h2>
        <div className="md-grid">
          {u.related.map(caseOf).filter((r) => r !== undefined).map((r) => (
            <Link key={r.slug} href={`${MAKE_BASE}/${r.slug}`} className="md-card">
              <div className="md-card-b">
                <span className="md-card-n">{r.name}</span>
                <span className="md-card-p">{r.line}</span>
              </div>
            </Link>
          ))}
        </div>
        <p className="md-note"><Link href={MAKE_BASE}>كل اللي تقدر تصنعه ←</Link></p>
      </section>
    </main>
  );
}
