import type { Metadata } from "next";
import { notFound } from "next/navigation";
import CounterView from "@/components/mahdi/months/CounterView";
import { byId } from "@/lib/mahdi/months/content";
import { COUNTERS } from "@/lib/mahdi/months/plan";

export const metadata: Metadata = { title: "شهر رجب · العدّاد" };

/** A month counter (only the counters the plan knows). */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = decodeURIComponent((await params).id);
  const item = COUNTERS[id] ? byId(id) : null;
  if (!item) notFound();
  const short = item.recite.length === 1 && item.recite[0].text.length <= 160 ? item.recite[0].text : null;
  return <CounterView id={item.id} title={item.title} text={short} />;
}
