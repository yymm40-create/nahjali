import type { Metadata } from "next";
import Link from "next/link";
import FriendShare from "@/components/jawad/course/FriendShare";
import { waitingPlaces } from "@/lib/course/friend";
import { loadPages } from "@/lib/course/page-store";
import { requireJawadUser } from "@/lib/jawad/server/access";
import { myCourses } from "@/lib/learn/server";
import { COURSE, opensAt } from "@config/course";
import { LEARN } from "@config/learn";
import "@/components/learn/learn.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "دوراتي", robots: { index: false } };

/** The student's place: the courses they may watch. */
export default async function LearnHome() {
  const { user } = await requireJawadUser(LEARN.base);
  const courses = await myCourses(user);
  const [pages, waiting] = await Promise.all([loadPages(courses.map((c) => c.id)).catch(() => new Map<string, never>()), waitingPlaces(user.id, courses).catch(() => [])]);
  return (
    <div className="ln-page" dir="rtl">
      <div className="ln-wrap">
        <div>
          <span className="ln-kicker">دوراتي · {String(courses.length).padStart(2, "0")}</span>
          <h1 className="ln-title">دوراتك</h1>
        </div>
        {/* paid for two and the second is not in yet: his link stays here until somebody takes it */}
        {waiting.map((w) => (
          <div key={w.url} className="ln-card ln-friend">
            <h2 className="text-lg font-extrabold">👥 بقى الشخص الثاني في «{w.title}»</h2>
            <p className="ln-dim">دفعت عن اثنين. أرسل له هذا الرابط: يفتحه ويسجّل دخوله، وتنفتح له الدورة على حسابه.</p>
            <FriendShare url={w.url} title={w.title} btn="ln-btn" main="dark" />
          </div>
        ))}
        {courses.length ? (
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {courses.map((c) => {
              const lessons = c.days.flatMap((d) => d.lessons).filter((l) => l.status === "ready").length;
              // bought before its lessons are up: the card says when they open
              const opens = opensAt(pages.get(c.id.toLowerCase()), lessons);
              return (
                <Link key={c.id} href={`${LEARN.base}/${c.id}`} className="ln-card">
                  <div className="ln-art" aria-hidden>🎬</div>
                  <h2 className="text-lg font-extrabold">{c.title}</h2>
                  {c.summary && <p className="ln-dim">{c.summary}</p>}
                  <p className="ln-dim">{opens ? `📅 الدروس تفتح ${opens}` : <>{c.days.length} أيام · {lessons} فيديو</>}{!c.published && " · (مخفية عن الطلاب)"}</p>
                  <span className="ln-go">{opens ? "افتح الدورة ←" : "ابدأ المشاهدة ←"}</span>
                </Link>
              );
            })}
          </div>
        ) : (
          <div className="ln-card space-y-2">
            <p className="font-bold">ما عندك دورات مفتوحة لين الحين.</p>
            <p className="ln-dim">إذا حوّلت وأكّد المالك اشتراكك، تظهر دورتك هنا مباشرة.</p>
          </div>
        )}
        <Link href={COURSE.base} className="ln-btn dark justify-self-start">🛒 تصفّح الدورات واشترِ</Link>
      </div>
    </div>
  );
}
