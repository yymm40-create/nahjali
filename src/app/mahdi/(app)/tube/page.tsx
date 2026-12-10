import type { Metadata } from "next";
import TubeHome from "@/components/mahdi/tube/TubeHome";

export const metadata: Metadata = { title: "المهدي تيوب" };

/** «المهدي تيوب»: the short clips, the lectures and what I kept. */
export default function TubePage() {
  return <TubeHome />;
}
