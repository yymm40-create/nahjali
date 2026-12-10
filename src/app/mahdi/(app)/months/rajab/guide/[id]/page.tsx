import type { Metadata } from "next";
import { notFound } from "next/navigation";
import GuideView from "@/components/mahdi/months/GuideView";
import { byId, guideOf } from "@/lib/mahdi/months/content";
import { parseItemId } from "@/lib/mahdi/months/route";

export const metadata: Metadata = { title: "مرشد الصلاة" };

/** «مرشد الصلاة» of one prayer (only those whose form the instruction states in full). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = parseItemId(decodeURIComponent((await params).id));
  const guide = id ? guideOf(id) : null;
  const item = id ? byId(id) : null;
  if (!guide || !item) notFound();
  return <GuideView guide={guide} title={item.title} recite={item.recite} />;
}
