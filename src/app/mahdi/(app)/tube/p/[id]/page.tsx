import type { Metadata } from "next";
import TubeWatch from "@/components/mahdi/tube/TubeWatch";

export const metadata: Metadata = { title: "المقطع · المهدي تيوب" };

/** One project of «المهدي تيوب»: the player, its parts, «أهم اللحظات» (?part=n, ?t=second of the source). */
export default function TubeWatchPage() {
  return <TubeWatch />;
}
