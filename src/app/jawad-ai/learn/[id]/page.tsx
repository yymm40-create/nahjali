import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import CourseEpisodes from "@/components/learn/CourseEpisodes";
import { opensOf } from "@/lib/course/page-store";
import { requireJawadUser } from "@/lib/jawad/server/access";
import { loadMarks, withExtras } from "@/lib/learn/extras";
import { myCourses } from "@/lib/learn/server";
import { LEARN } from "@config/learn";
import "@/components/learn/learn.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "الدورة", robots: { index: false } };

/** One course: its episodes as boxes. */
export default async function LearnCoursePage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ l?: string }> }) {
  const { id } = await params;
  const { l } = await searchParams;
  const { user } = await requireJawadUser(`${LEARN.base}/${id}`);
  const course = (await myCourses(user)).find((c) => c.id === id);
  if (!course) notFound();
  // the older link of one lesson
  if (l && course.days.some((d) => d.lessons.some((x) => x.id === l))) redirect(`${LEARN.base}/${id}/${l}`);
  const [[full], opens, marks] = await Promise.all([withExtras([course]), opensOf(course.id).catch(() => null), loadMarks(user.id).catch(() => ({}))]);
  return (
    <div className="ln-page" dir="rtl">
      <div className="ln-wrap">
        <Link href={LEARN.base} className="yt-back">→ دوراتي</Link>
        <CourseEpisodes course={full} who={user.id} saved={marks} opens={opens ?? ""} />
      </div>
    </div>
  );
}
