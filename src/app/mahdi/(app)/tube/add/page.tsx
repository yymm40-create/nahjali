import type { Metadata } from "next";
import TubeAdd from "@/components/mahdi/tube/TubeAdd";

export const metadata: Metadata = { title: "مقطع جديد · المهدي تيوب" };

/** The owner adds a clip or a lecture (its steps are kept in the link: ?step=…). */
export default function TubeAddPage() {
  return <TubeAdd />;
}
