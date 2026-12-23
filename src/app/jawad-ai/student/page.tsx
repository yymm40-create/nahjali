import { notFound, redirect } from "next/navigation";
import GuestTalk from "@/components/jawad/student/GuestTalk";
import StudentTalkStart from "@/components/jawad/student/StudentTalkStart";
import { jawadLogin, jawadSession } from "@/lib/jawad/server/access";
import { loadRuntime } from "@/lib/jawad/server/runtime";
import { listProjects } from "@/lib/jawad/student/actions";
import { guestId, guestsWelcome, guestView, guestWaiting } from "@/lib/jawad/student/guest";
import { can } from "@/lib/access";
import SectionClosed from "@/components/jawad/SectionClosed";
import { STUDENT } from "@config/jawad/student";
import { GUEST } from "@config/jawad/student-guest";

export const dynamic = "force-dynamic";
export const metadata = { title: "الطالب الذكي", description: "الطالب الذكي: صوّر درسك أو اكتب سؤالك، وصادق يلخص ويشرح ويختبرك ويصحح لك، بالعربي وعلى طول." };

/** «الطالب الذكي»: the conversation with صادق — for a visitor at once (a few free messages), for a student a new one beside theirs. */
export default async function StudentPage({ searchParams }: PageProps<"/jawad-ai/student">) {
  const [{ user, owner }, rt] = await Promise.all([jawadSession(), loadRuntime()]);
  const section = rt.sections.find((s) => s.implementation === "student");
  if (!section || (!section.enabled && !owner)) notFound();
  if (user && !(await can(user.email, "student"))) return <SectionClosed icon="🎒" name={section.name} />;
  const title = <h1 className="sr-only">{section.name}: صادق يلخص ويشرح ويحضّر لك من ملفك</h1>;
  const gid = await guestId();
  if (!user && (await guestsWelcome()))
    return (
      <>
        {title}
        <GuestTalk initial={await guestView(gid)} />
      </>
    );
  // signed in by another way than the conversation's own button: what they wrote before comes with them
  if (user && gid && !(await searchParams).later && (await guestWaiting(gid))) redirect(GUEST.resume);
  const projects = user ? await listProjects(user.id).catch(() => null) : [];
  // the section opens AS the conversation with صادق (the owner, 20 December 2026)
  return (
    <>
      {title}
      <StudentTalkStart projects={projects} loginHref={user ? null : jawadLogin(STUDENT.base)} />
    </>
  );
}
