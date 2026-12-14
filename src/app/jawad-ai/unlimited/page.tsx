import type { Metadata } from "next";
import Riyal from "@/components/Riyal";
import Link from "next/link";
import { jawadSession } from "@/lib/jawad/server/access";
import { unlimitedStatus } from "@/lib/jawad/server/unlimited";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { UNLIMITED, UNLIMITED_PASSES } from "@config/jawad/unlimited";
import MyPasses from "./MyPasses";

export const dynamic = "force-dynamic";
export const metadata: Metadata = {
  title: "لامحدود · UNLIMITED · فيديو وصور ١٢ ساعة، يوم، ٣ أيام أو أسبوع",
  description: "اختر مولّدك وولّد فيه ١٢ ساعة أو يوم أو ٣ أيام أو أسبوع: Seedance 2.5 وSeedance 2.0 وHappy Wan وWan 3.0، وGPT Image 2.6 وGPT Image 2 وNano Banana Pro. يبدأ من ١٠ ريال.",
};

/** «لامحدود» (config/jawad/unlimited.ts): first the choice — video or pictures — then that kind's generators. */
export default async function UnlimitedPage({ searchParams }: { searchParams: Promise<{ paid?: string; unpaid?: string }> }) {
  const sp = await searchParams;
  const { user } = await jawadSession();
  const mine = user ? (await unlimitedStatus(user.id).catch(() => [])).filter((p) => !p.sub) : [];
  // a generator the owner has not turned on is not sold (nor named here)
  const rt = await loadRuntime().catch(() => null);
  const onSale = UNLIMITED_PASSES.filter((p) => !rt || rt.generators.some((g) => g.id === p.generatorId && g.live));
  const minOf = (k: "video" | "image") => Math.min(...onSale.filter((p) => p.kind === k).map((p) => p.price24));
  const names = (k: "video" | "image") => [...new Set(onSale.filter((p) => p.kind === k).map((p) => p.name))].join(" · ");
  return (
    <div className="ul" dir="rtl">
      <header className="ul-hero">
        <div className="ul-hero-bg" aria-hidden><i /><i /><i /></div>
        <div className="ul-in">
          <span className="ul-pill" dir="ltr">⚡ UNLIMITED</span>
          <h1 className="ul-h1">
            ولّد <span className="ul-hl">بلا حدود</span>
            <br />
            يوم أو أسبوع
          </h1>
          <p className="ul-sub">اختر مولّدك والمدة: ١٢ ساعة، يوم، ٣ أيام أو أسبوع. بدون نقاط، بدون ما تفكر بالرصيد.</p>
        </div>
      </header>

      {sp.paid && <p className="ul-ok">تم الدفع ✓ لامحدودك شغّال الحين.</p>}
      {sp.unpaid && <p className="ul-err">ما وصلنا الدفع. إذا انخصم منك، تواصل معنا ونضبطها لك.</p>}
      {mine.length > 0 && <MyPasses passes={mine} />}

      <section className="ul-in ul-pick" aria-label="وش تبي تولّد؟">
        <h2 className="ul-h2">وش تبي تولّد؟</h2>
        <div className="ul-two">
          <Link href={`${UNLIMITED.path}/video`} className="ul-big ul-big-v">
            <span className="ul-big-ic" aria-hidden>🎬</span>
            <b>فيديو</b>
            <span dir="ltr">{names("video")}</span>
            <em>من <Riyal halalas={minOf("video") * 100} size={14} /></em>
            <span className="ul-big-go">اختر مولّد الفيديو ←</span>
          </Link>
          <Link href={`${UNLIMITED.path}/images`} className="ul-big ul-big-i">
            <span className="ul-big-ic" aria-hidden>🖼️</span>
            <b>صور</b>
            <span dir="ltr">{names("image")}</span>
            <em>من <Riyal halalas={minOf("image") * 100} size={14} /></em>
            <span className="ul-big-go">اختر مولّد الصور ←</span>
          </Link>
        </div>
      </section>
    </div>
  );
}
