import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Reader from "@/components/mahdi/months/Reader";
import { GROUPS, groupOf } from "@/lib/mahdi/months/catalog";
import { byId, datesOf, guideOf, ITEMS, refsOf } from "@/lib/mahdi/months/content";
import { COUNTER_IDS } from "@/lib/mahdi/months/plan";
import { parseItemId } from "@/lib/mahdi/months/route";

export const metadata: Metadata = { title: "شهر رجب · العمل" };

/** The reader of one deed: only that item (and the titles of its neighbours and refs) go to the page. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const id = parseItemId(decodeURIComponent((await params).id));
  const item = id ? byId(id) : null;
  if (!item) notFound();
  const g = groupOf(item, COUNTER_IDS);
  const same = ITEMS.filter((i) => groupOf(i, COUNTER_IDS) === g && !(i.scope === "dated" && i.kind === "info" && i.day === null));
  const at = same.findIndex((i) => i.id === item.id);
  const link = (i: (typeof ITEMS)[number] | undefined) => (i ? { id: i.id, title: i.title } : null);
  return (
    <Reader
      item={item}
      refs={refsOf(item).map((r) => ({ id: r.id, title: r.title }))}
      prev={link(same[at - 1])}
      next={link(same[at + 1])}
      group={GROUPS.find((x) => x.id === g)!.label}
      hasGuide={!!guideOf(item.id)}
      days={datesOf(item)}
    />
  );
}
