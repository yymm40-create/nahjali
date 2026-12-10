import type { Metadata } from "next";
import DeedsView from "@/components/mahdi/months/DeedsView";
import { INDEX } from "@/lib/mahdi/months/content";

export const metadata: Metadata = { title: "شهر رجب · الأعمال" };

/** «الأعمال»: the whole library in Mafatih order. */
export default function Page() {
  return <DeedsView index={INDEX} />;
}
