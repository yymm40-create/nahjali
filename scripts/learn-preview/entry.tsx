// Runs in the browser (bundled by run.mjs): «دوراتي», a course and an episode with made-up courses, and the owner's screen.
import Link from "next/link";
import { createRoot } from "react-dom/client";
import LearnAdmin from "@/app/admin/learn/LearnAdmin";
import CourseEpisodes from "@/components/learn/CourseEpisodes";
import CourseShelf from "@/components/learn/CourseShelf";
import { ingest } from "@/components/learn/ingest";
import WatchPage from "@/components/learn/WatchPage";
import type { CourseView } from "@/lib/learn/server";
import "@/components/learn/learn.css";

const w = window as unknown as Record<string, unknown>;
w.ingest = async (key: string) => {
  const file = new File([await (await fetch("/test.mp4")).blob()], "test.mp4", { type: "video/mp4" });
  return ingest(file, { lessonId: "seed", key, sign: async (ns) => Object.fromEntries(ns.map((n) => [String(n), `/__store/${n}`])) });
};

const root = createRoot(document.getElementById("root")!);
const [, , , id, lesson] = window.location.pathname.split("/");
void (async () => {
  if (window.location.pathname === "/blank") return;
  if (window.location.pathname === "/admin/learn") return root.render(<div className="mx-auto max-w-5xl p-4"><LearnAdmin /></div>);
  const { courses, marks } = (await (await fetch("/__data")).json()) as { courses: CourseView[]; marks: Record<string, never> };
  const c = courses.find((x) => x.id === id);
  root.render(
    <div className="ln-page" dir="rtl">
      <div className={`ln-wrap ${lesson ? "ln-wide" : ""}`}>
        {!c ? (
          <>
            <header className="yt-head yt-top"><h1>دوراتي</h1><Link className="ln-btn" href="/jawad-ai/course">🛒 كل الدورات</Link></header>
            <CourseShelf who="me" saved={marks} list={courses.map((course, i) => ({ course, cover: null, opens: i === 2 ? "الخميس ٣١ ديسمبر" : "" }))} />
          </>
        ) : lesson ? <WatchPage course={c} first={lesson} who="me" saved={marks} /> : (
          <>
            <Link href="/jawad-ai/learn" className="yt-back">→ دوراتي</Link>
            <CourseEpisodes course={c} who="me" saved={marks} />
          </>
        )}
      </div>
    </div>,
  );
})();
