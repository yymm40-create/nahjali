import type { Metadata } from "next";
import TubeShorts from "@/components/mahdi/tube/TubeShorts";

export const metadata: Metadata = { title: "القصار · المهدي تيوب" };

/** The short clips, one a screen, swiped up and down (?at=<part>). */
export default function TubeShortsPage() {
  return <TubeShorts />;
}
