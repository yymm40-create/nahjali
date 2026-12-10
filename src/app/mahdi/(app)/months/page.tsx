import type { Metadata } from "next";
import MonthsHub from "@/components/mahdi/months/MonthsHub";
import { byId } from "@/lib/mahdi/months/content";

export const metadata: Metadata = { title: "أعمال الأشهر الثلاثة" };

/** The hub: the road Rajab → Sha'ban → شهر رمضان, and Mafatih's own opening sentence about the three months. */
export default function Page() {
  const about = byId("intro-fadl-sawm-rajab")?.instruction.split("\n")[0] ?? null;
  return <MonthsHub about={about} />;
}
