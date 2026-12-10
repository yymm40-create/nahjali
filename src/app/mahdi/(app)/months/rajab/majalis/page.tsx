import type { Metadata } from "next";
import MajalisView from "@/components/mahdi/months/MajalisView";
import { LECTURE_DATA } from "@/lib/mahdi/months/lectures";

export const metadata: Metadata = { title: "شهر رجب · المجالس" };

/** «المجالس»: lectures about Rajab by scholar. */
export default function Page() {
  return <MajalisView data={LECTURE_DATA} />;
}
