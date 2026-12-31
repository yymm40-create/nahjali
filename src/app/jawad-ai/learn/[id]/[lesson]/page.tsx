import type { Metadata } from "next";
import { notFound, redirect } from "next/navigation";
import WatchPage from "@/components/learn/WatchPage";
import { requireJawadUser } from "@/lib/jawad/server/access";
import { loadMarks, withExtras } from "@/lib/learn/extras";
import { myCourses } from "@/lib/learn/server";
import { LEARN } from "@config/learn";
import "@/components/learn/learn.css";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "الحلقة", robots: { index: false } };

/** One episode: the protected player, and the rest of the course beside it. */
export default async function LearnWatchPage({ params }: { params: Promise<{ id: string; lesson: string }> }) {
  const { id, lesson } = await params;
  const { user } = await requireJawadUser(`${LEARN.base}/${id}/${lesson}`);
  const course = (await myCourses(user)).find((c) => c.id === id);
  if (!course) notFound();
  // deleted, or its video is being replaced: back to the episodes
  if (!course.days.some((d) => d.lessons.some((l) => l.id === lesson && l.status === "ready"))) redirect(`${LEARN.base}/${id}`);
  const [[full], marks] = await Promise.all([withExtras([course]), loadMarks(user.id).catch(() => ({}))]);
  return (
    <div className="ln-page" dir="rtl">
      <div className="ln-wrap ln-wide">
        <WatchPage course={full} first={lesson} who={user.id} saved={marks} />
      </div>
    </div>
  );
}
