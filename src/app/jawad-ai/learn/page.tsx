import type { Metadata } from "next";
import Link from "next/link";
import FriendShare from "@/components/jawad/course/FriendShare";
import CourseShelf from "@/components/learn/CourseShelf";
import { waitingPlaces } from "@/lib/course/friend";
import { loadPages } from "@/lib/course/page-store";
import { coverUrl } from "@/lib/course/pages";
import { requireJawadUser } from "@/lib/jawad/server/access";
import { loadMarks, withExtras } from "@/lib/learn/extras";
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
  const [full, pages, waiting, marks] = await Promise.all([
    withExtras(courses),
    loadPages(courses.map((c) => c.id)).catch(() => new Map<string, never>()),
    waitingPlaces(user.id, courses).catch(() => []),
    loadMarks(user.id).catch(() => ({})),
  ]);
  return (
    <div className="ln-page" dir="rtl">
      <div className="ln-wrap">
        <header className="yt-head yt-top">
          <h1>دوراتي</h1>
          <Link href={COURSE.base} className="ln-btn">🛒 كل الدورات</Link>
        </header>
        {/* paid for two and the second is not in yet: his link stays here until somebody takes it */}
        {waiting.map((w) => (
          <div key={w.url} className="ln-friend">
            <h2>👥 بقى الشخص الثاني في «{w.title}»</h2>
            <p className="yt-meta">دفعت عن اثنين. أرسل له هذا الرابط: يفتحه ويسجّل دخوله، وتنفتح له الدورة على حسابه.</p>
            <FriendShare url={w.url} title={w.title} btn="ln-btn" main="dark" />
          </div>
        ))}
        {courses.length ? (
          <CourseShelf
            who={user.id}
            saved={marks}
            list={full.map((course) => {
              const page = pages.get(course.id.toLowerCase());
              // bought before its lessons are up: the card says when they open
              return { course, cover: coverUrl(page), opens: opensAt(page, course.days.flatMap((d) => d.lessons).filter((l) => l.status === "ready").length) };
            })}
          />
        ) : (
          <div className="yt-empty">
            <b>ما عندك دورات مفتوحة لين الحين.</b>
            <p>إذا حوّلت وأكّد المالك اشتراكك، تظهر دورتك هنا مباشرة.</p>
          </div>
        )}
      </div>
    </div>
  );
}
