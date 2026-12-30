import type { Metadata } from "next";
import Link from "next/link";
import { cache } from "react";
import FriendClaim from "@/components/jawad/course/FriendClaim";
import FriendShare from "@/components/jawad/course/FriendShare";
import { friendPlace } from "@/lib/course/friend";
import { jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { thumbOf } from "@/lib/storage/public";
import { COURSE } from "@config/course";
import { LEARN } from "@config/learn";
import "../../course.css";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ token: string }> };

const placeOf = cache(async (token: string) => {
  const { user } = await jawadSession();
  return friendPlace(token, user);
});

/** What the chat shows under the link: whose gift it is and the course's picture (opening it takes nothing). */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const p = await placeOf((await params).token).catch(() => null);
  const robots = { index: false, follow: false };
  if (!p) return { title: "رابط الدورة", robots };
  const title = `مكانك محجوز في «${p.course.title}» 🎁`;
  const description = `وصلك من ${p.from}: مكانك مدفوع. افتح الرابط وسجّل دخولك، وتنفتح لك الدورة.`;
  return { title, description, robots, openGraph: { title, description, type: "website", ...(p.course.cover ? { images: [{ url: p.course.cover }] } : {}) } };
}

/** The link of the second person (/jawad-ai/course/friend/<token>): one of the two paid for both and sent it (src/lib/course/friend.ts). */
export default async function CourseFriendPage({ params }: Props) {
  const { token } = await params;
  const [{ user }, p] = await Promise.all([jawadSession(), placeOf(token)]);
  const login = jawadLogin(`${COURSE.friend}/${token}`);
  if (!p)
    return (
      <Shell>
        <h1>هذا الرابط ما يشتغل</h1>
        <p className="cr-sub">تأكد إنك فتحته كامل، أو اطلب من اللي أرسله لك يرسله مرة ثانية.</p>
        <Link className="cr-btn cr-primary" href={COURSE.base}>شوف الدورات</Link>
      </Shell>
    );
  const { title, cover, opens } = p.course;
  const when = opens ? <p className="cr-early"><b>📅 الدروس تفتح {opens}</b><span>تلقاها في «دوراتي» يوم تنزل.</span></p> : null;
  const mine = <Link className="cr-cta" href={LEARN.base}><span className="cr-cta-main">📚 افتح دوراتي</span></Link>;
  return (
    <Shell>
      {/* eslint-disable-next-line @next/next/no-img-element -- the course's picture, already made small by /files/thumb */}
      {cover && <img className="cr-cover" src={thumbOf(cover, 960) ?? cover} alt={title} fetchPriority="high" />}
      {(p.state === "guest" || p.state === "free") && (
        <>
          <span className="cr-eyebrow">🎁 وصلك من {p.from}</span>
          <h1>مكانك محجوز في «{title}»</h1>
          <p className="cr-sub">مكانك مدفوع، وما عليك ولا شي. {p.state === "guest" ? "سجّل دخولك، وتنفتح لك الدورة على حسابك." : "اضغط الزر، وتنفتح لك الدورة."}</p>
          {when}
          {p.state === "guest" ? (
            <>
              <Link className="cr-cta" href={login}><span className="cr-cta-main">سجّل دخولك وخذ مكانك</span></Link>
              <p className="cr-mute">الرابط لشخص واحد، والدورة تبقى على الحساب اللي تدخل فيه.</p>
            </>
          ) : (
            <FriendClaim token={token} email={user?.email ?? ""} loginHref={login} />
          )}
        </>
      )}
      {p.state === "mine" && (
        <>
          <span className="cr-eyebrow">✅ انفتحت لك الدورة</span>
          <h1>أهلًا فيك في «{title}»</h1>
          {when}
          {mine}
        </>
      )}
      {p.state === "has" && (
        <>
          <span className="cr-eyebrow">✅ الدورة عندك من قبل</span>
          <h1>{title}</h1>
          <p className="cr-sub">{p.taken ? "تلقاها في «دوراتي»." : "الرابط باقي: تقدر ترسله لشخص ثاني."}</p>
          {mine}
        </>
      )}
      {p.state === "buyer" && (
        <>
          <span className="cr-eyebrow">👥 {title}</span>
          <h1>{p.taken ? "الشخص الثاني دخل الدورة ✅" : "هذا رابط الشخص الثاني"}</h1>
          <p className="cr-sub">{p.taken ? "وأنت تلقاها في «دوراتي»." : "أرسله له: يفتحه ويسجّل دخوله، وتنفتح له الدورة على حسابه."}</p>
          {p.taken ? mine : <FriendShare url={p.url} title={title} />}
        </>
      )}
      {p.state === "used" && (
        <>
          <h1>هذا الرابط انأخذ من قبل</h1>
          <p className="cr-sub">كل رابط لشخص واحد. إذا أنت اللي أخذته، ادخل بنفس الحساب وتلقى الدورة في «دوراتي».</p>
          {mine}
          <Link className="cr-btn" href={`${COURSE.base}/${p.course.id}`}>صفحة الدورة</Link>
        </>
      )}
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="cr" dir="rtl">
      <section className="cr-hero">
        <div className="cr-in cr-gate">{children}</div>
      </section>
      <p className="cr-foot"><Link href={COURSE.base}>← كل الدورات</Link> · <Link href="/jawad-ai">الجواد الذكي</Link></p>
    </div>
  );
}
