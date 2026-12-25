import type { Metadata } from "next";
import Link from "next/link";
import { requireUser } from "@/lib/auth";
import ContestCountdown from "@/components/jawad/ContestCountdown";
import Riyal from "@/components/Riyal";
import { contestPaid, contestSettings, isJudge, myVideos } from "@/lib/contest/server";
import { CONTEST, contestPhase, type ContestPhase, type ContestSettings } from "@config/contest";
import { CREDITS } from "@config/credits";
import { MyVideos } from "./ContestClient";

// «مسابقة الفيلم السينمائي»: reached ONLY by its link until the owner opens a contest (config/contest.ts); while it is open the signed-in
// home points here, and the page shows its prize, its time and what each condition still needs. The person signs in with their
// account and sees the videos they made in the cinematic film maker; «أضف إلى المنصة» enters one in the contest.
export const metadata: Metadata = { title: "مسابقة الفيلم السينمائي", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

export default async function ContestPage() {
  const user = await requireUser("/jawad-ai/contest");
  const [videos, judge, s] = await Promise.all([myVideos(user.id), isJudge(user.email), contestSettings()]);
  const phase = contestPhase(s);
  const running = phase === "running";
  const paid = running && s.needPay ? await contestPaid(user.id, s) : false;
  const canAdd = phase === "legacy" || (running && (!s.needPay || paid));
  const n = videos.filter((v) => v.entered).length;
  return (
    <main dir="rtl" className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <header className="space-y-1">
        <h1 className="m-0 text-3xl font-extrabold">🏆 {phase === "legacy" ? CONTEST.title : s.title}</h1>
        <p className="m-0 text-jw-muted">هذي الفيديوهات اللي صنعتها في «صانع الفيلم السينمائي». اختر اللي تبي تشارك فيه واضغط «➕ أضف إلى المنصة» — يوصل للجنة على طول. تقدر تسحبه متى ما تبي.</p>
        <p className="m-0 text-sm font-bold">{n ? `✓ مشارك بـ ${n} ${n === 1 ? "فيديو" : "فيديوهات"}` : "ما أضفت شي للحين."}</p>
        {judge && (
          <Link href="/jawad-ai/contest/judge" className="jw-btn inline-flex !min-h-10">
            ⚖️ صفحة التحكيم
          </Link>
        )}
      </header>
      {phase !== "legacy" && <Terms s={s} phase={phase} paid={paid} linked={videos.some((v) => v.entered && v.link)} />}
      {videos.length ? (
        <MyVideos videos={videos} askLink={running && s.needLink} canAdd={canAdd} />
      ) : (
        <p className="rounded-2xl border border-jw-line p-4 text-jw-muted">
          ما عندك فيديوهات جاهزة في صانع الفيلم السينمائي للحين. <Link href="/film" className="underline">ابدأ مشهدك</Link> وارجع هنا لما يطلع الفيديو.
        </p>
      )}
    </main>
  );
}

const fmt = (iso: string) => new Date(iso).toLocaleString("ar-SA-u-ca-gregory-nu-latn", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });

/** The open contest: the prize, the time left, and each condition with a tick or what is missing. */
function Terms({ s, phase, paid, linked }: { s: ContestSettings; phase: ContestPhase; paid: boolean; linked: boolean }) {
  if (phase === "closed") return <p className="jw-panel p-4 font-bold">🔒 المسابقة مقفلة الحين.</p>;
  if (phase === "ended") return <p className="jw-panel p-4 font-bold">⏰ انتهى وقت المسابقة. شكرًا لكل من شارك.</p>;
  return (
    <section className="jw-panel space-y-3 p-4">
      <p className="m-0 text-lg font-extrabold">🎁 {s.prize}</p>
      <p className="m-0 text-sm">
        {phase === "soon" ? (
          <ContestCountdown key="soon" to={s.startsAt!} label="تبدأ بعد" />
        ) : (
          <ContestCountdown key="running" to={s.endsAt!} label="باقي على النهاية" />
        )}
        <span className="block text-jw-muted">{phase === "soon" ? `البداية: ${fmt(s.startsAt!)} · ` : ""}النهاية: {fmt(s.endsAt!)} بتوقيت السعودية</span>
      </p>
      {(s.needPay || s.needLink) && (
        <ul className="m-0 list-none space-y-2 p-0">
          {s.needPay && (
            <li className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-jw-line p-3">
              <span>
                {paid ? "✅" : "⬜"} شحن <Riyal halalas={Math.round(s.minSar * 100)} /> أو أكثر بالبطاقة، دفعة وحدة خلال فترة المسابقة
              </span>
              {!paid && phase === "running" && (
                <Link href={CREDITS.base} className="jw-btn jw-btn-primary !min-h-11">
                  💳 اشحن رصيدك
                </Link>
              )}
            </li>
          )}
          {s.needLink && (
            <li className="rounded-xl border border-jw-line p-3">
              {linked ? "✅" : "⬜"} انشر العمل في انستغرام أو تيك توك أو إكس أو يوتيوب، وحط رابطه تحت الفيديو قبل ما تضيفه
            </li>
          )}
        </ul>
      )}
    </section>
  );
}
