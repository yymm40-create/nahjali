import TubeFrame from "@/components/mahdi/tube/TubeFrame";

/** «المهدي تيوب» is a part of «القراءة»: inside the app's own frame, with one load shared by its screens. */
export default function TubeLayout({ children }: { children: React.ReactNode }) {
  return <TubeFrame>{children}</TubeFrame>;
}
