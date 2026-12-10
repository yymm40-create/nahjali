import type { Metadata } from "next";
import CalendarView from "@/components/mahdi/months/CalendarView";
import { byId, INDEX } from "@/lib/mahdi/months/content";

export const metadata: Metadata = { title: "شهر رجب · الشهر" };

/** «الشهر»: the 30 nights, the fasting, the person's crescent. */
export default function Page() {
  const fastTexts = ["intro-fadl-sawm-rajab", "intro-sawm-akhir-rajab"].map((id) => byId(id)).filter((x) => !!x).map((i) => ({ id: i!.id, title: i!.title, instruction: i!.instruction }));
  return <CalendarView index={INDEX} fastTexts={fastTexts} />;
}
