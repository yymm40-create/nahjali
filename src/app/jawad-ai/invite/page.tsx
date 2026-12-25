import type { Metadata } from "next";
import Link from "next/link";
import Riyal from "@/components/Riyal";
import { requireJawadUser } from "@/lib/jawad/server/access";
import { myReferrals, referralSettings } from "@/lib/referral/server";
import { createClient } from "@/lib/supabase/server";
import { getUsername } from "@/lib/username";
import { JAWAD } from "@config/jawad/brand";
import { inviteLink, REFERRAL } from "@config/referral";
import { SITE_URL } from "@config/site";
import InviteLink from "./InviteLink";

export const metadata: Metadata = { title: REFERRAL.name, robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

/** «ادعُ واربح»: the person's own link, how it works, and what it brought them. */
export default async function InvitePage() {
  const { user } = await requireJawadUser(REFERRAL.path);
  const [s, username, n] = await Promise.all([
    referralSettings(),
    createClient().then((c) => getUsername(c, user.id)).catch(() => null),
    myReferrals(user.id).catch((e) => {
      console.error("referral numbers", user.id, e);
      return null;
    }),
  ]);
  return (
    <div className="mx-auto max-w-xl space-y-4 px-4 py-8">
      <header className="space-y-1">
        <h1 className="text-3xl font-extrabold">🎁 {REFERRAL.name}</h1>
        <p className="text-jw-muted">{s.on ? <>أرسل رابطك لأصحابك، ولك <b className="text-jw-ink">{s.percent}٪</b> من اللي يدفعونه، رصيد في حسابك.</> : "الدعوات متوقفة الحين. اللي كسبته من قبل باقي في رصيدك."}</p>
      </header>

      {s.on && (
        <section className="jw-panel space-y-4 p-5">
          <h2 className="text-lg font-bold">رابطك</h2>
          {username ? (
            <InviteLink link={inviteLink(SITE_URL, username)} />
          ) : (
            <Link href={`${JAWAD.base}/username?next=${encodeURIComponent(REFERRAL.path)}`} className="jw-btn jw-btn-primary w-full !min-h-12">
              اختر اسم المستخدم ويطلع لك رابطك
            </Link>
          )}
          <ol className="space-y-2 text-sm">
            <li>١. أرسل رابطك لأي واحد ما عنده حساب عندنا.</li>
            <li>٢. يفتح الرابط ويسجّل حساب جديد خلال {REFERRAL.cookieDays} يوم.</li>
            <li>
              ٣. كل ما دفع بالبطاقة خلال {s.windowDays} يوم من تسجيله، ينضاف لك {s.percent}٪ من المبلغ في رصيدك على طول.
            </li>
          </ol>
          <p className="text-xs text-jw-muted">النصيب رصيد تستخدمه في الموقع، ما يُسحب كاش. الرابط مربوط باسم المستخدم: لو غيّرته، أرسل الرابط الجديد.</p>
        </section>
      )}

      <section className="jw-panel space-y-3 p-5">
        <h2 className="text-lg font-bold">أرقامك</h2>
        {n ? (
          <dl className="grid grid-cols-3 gap-2 text-center">
            <Stat label="سجّلوا برابطك">{n.joined}</Stat>
            <Stat label="دفعوا منهم">{n.paid}</Stat>
            <Stat label="كسبت رصيد">
              <Riyal halalas={n.earned} size={18} />
            </Stat>
          </dl>
        ) : (
          <p className="text-sm text-jw-muted">ما قدرنا نجيب أرقامك الحين. حدّث الصفحة بعد شوي.</p>
        )}
      </section>
    </div>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex flex-col-reverse gap-1 rounded-2xl border border-jw-line p-3">
      <dt className="text-xs text-jw-muted">{label}</dt>
      <dd className="m-0 text-xl font-extrabold tabular-nums">{children}</dd>
    </div>
  );
}
