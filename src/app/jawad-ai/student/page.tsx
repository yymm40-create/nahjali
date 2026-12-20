import { notFound } from "next/navigation";
import StudentTalkStart from "@/components/jawad/student/StudentTalkStart";
import { jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { listProjects } from "@/lib/jawad/student/actions";
import { can } from "@/lib/access";
import SectionClosed from "@/components/jawad/SectionClosed";
import { STUDENT } from "@config/jawad/student";

export const dynamic = "force-dynamic";
export const metadata = { title: "الطالب الذكي", description: "الطالب الذكي: ارفع ملف المادة PDF وخذ ملخصًا وشرحًا وخريطة ذهنية وأسئلة تدريب بالحل، بالعربي وخلال دقائق." };

/** «الطالب الذكي»: the student's materials and a new one. */
export default async function StudentPage() {
  // Browsing needs no account; making something asks to sign in, and is for those the dashboard's list lets in
  const [{ user, owner }, rt] = await Promise.all([jawadSession(), loadRuntime()]);
  const section = rt.sections.find((s) => s.implementation === "student");
  if (!section || (!section.enabled && !owner)) notFound();
  if (user && !(await can(user.email, "student"))) return <SectionClosed icon="🎒" name={section.name} />;
  const projects = user ? await listProjects(user.id).catch(() => null) : [];
  // the section opens AS the conversation with صادق (the owner, 20 December 2026)
  return (
    <>
      <h1 className="sr-only">{section.name}: صادق يلخص ويشرح ويحضّر لك من ملفك</h1>
      <StudentTalkStart projects={projects} loginHref={user ? null : jawadLogin(STUDENT.base)} />
    </>
  );
}

