import type { Metadata } from "next";
import NowView from "@/components/mahdi/months/NowView";
import { INDEX } from "@/lib/mahdi/months/content";
import { dayPoints } from "@/lib/mahdi/months/lectures";

export const metadata: Metadata = { title: "شهر رجب" };

/** «الآن»: the night or the day of Rajab the person is in. */
export default function Page() {
  return <NowView index={INDEX} points={dayPoints()} />;
}
