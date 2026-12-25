import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { MAKE_BASE, USE_CASE_GROUPS, USE_CASES } from "@config/jawad/use-cases";
import { SITE_URL } from "@config/site";
import "../models/models.css";
import "./make.css";

const title = "وش تقدر تصنع بالذكاء الاصطناعي بالعربي";
const description = "قصص أطفال، دعوات مجالس، بطاقات تهنئة، صفحات تلوين، إعلانات محلات، مشاهد سينمائية وأكثر: لكل وحدة أفكار جاهزة وطريقتها ونصايح، وتجربها من وصفك بالعربي.";

export async function generateMetadata(_: object, parent: ResolvingMetadata): Promise<Metadata> {
  const url = `${SITE_URL}${MAKE_BASE}`;
  // the platform's own picture (a page's openGraph replaces the layout's whole)
  const images = (await parent).openGraph?.images ?? [];
  return {
    title,
    description,
    alternates: { canonical: url },
    openGraph: { title, description, url, siteName: "الجواد الذكي", locale: "ar_SA", type: "website", images },
    twitter: { card: "summary_large_image", title, description, images },
  };
}

const LD = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "ItemList",
  name: title,
  itemListElement: USE_CASES.map((u, i) => ({ "@type": "ListItem", position: i + 1, url: `${SITE_URL}${MAKE_BASE}/${u.slug}`, name: u.name })),
}).replace(/</g, "\\u003c");

/** «وش تقدر تصنع»: every use case, grouped by who needs it, each linking to its own page. */
export default function MakePage() {
  return (
    <main className="md" dir="rtl">
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: LD }} />
      <nav className="md-crumbs" aria-label="مسار الصفحة">
        <Link href="/jawad-ai">الجواد الذكي</Link> ‹ <span>وش تقدر تصنع</span>
      </nav>
      <h1>وش تقدر تصنع؟</h1>
      <p className="md-lead">اختر اللي تحتاجه. في كل صفحة ثلاث أفكار مكتوبة لك، والطريقة خطوة بخطوة، ونصايح تفرق في النتيجة، وإجابات صريحة عن المجاني والمدفوع.</p>
      {USE_CASE_GROUPS.map((g) => (
        <section key={g.id} id={g.id} className="mk-group">
          <h2 className="md-h2">{g.name}</h2>
          <div className="md-grid">
            {USE_CASES.filter((u) => u.group === g.id).map((u) => (
              <Link key={u.slug} href={`${MAKE_BASE}/${u.slug}`} className="md-card">
                <div className="md-card-b">
                  <span className="md-card-n">{u.name}</span>
                  <span className="md-card-p">{u.line}</span>
                </div>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </main>
  );
}
