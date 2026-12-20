import { notFound } from "next/navigation";
import { can } from "@/lib/access";
import SectionClosed from "@/components/jawad/SectionClosed";
import StudentProject from "@/components/jawad/student/StudentProject";
import StudentTalk from "@/components/jawad/student/StudentTalk";
import { UserError } from "@/lib/api";
import { requireJawadUser } from "@/lib/jawad/server/access";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { projectState } from "@/lib/jawad/student/actions";
import { STUDENT } from "@config/jawad/student";

export const dynamic = "force-dynamic";
export const maxDuration = 300;
export const metadata = { title: "الطالب الذكي" };

/** One material, from its sources to its outputs. Only its owner can open it. */
export default async function StudentProjectPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const [{ user, owner }, rt] = await Promise.all([requireJawadUser(`${STUDENT.base}/${id}`), loadRuntime()]);
  const section = rt.sections.find((s) => s.implementation === "student");
  if (!section || (!section.enabled && !owner)) notFound();
  if (!(await can(user.email, "student"))) return <SectionClosed icon="🎒" name={section.name} />;
  const state = await projectState(user, id).catch((e) => {
    if (e instanceof UserError) return null;
    throw e;
  });
  if (!state) notFound();
  // a material made by talking with صادق opens as the conversation; the older ones keep their step pages
  if (state.talk) return <StudentTalk initial={JSON.parse(JSON.stringify(state))} />;
  return <StudentProject initial={JSON.parse(JSON.stringify(state))} />;
}
