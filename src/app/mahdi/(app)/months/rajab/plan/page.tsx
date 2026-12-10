import type { Metadata } from "next";
import PlanView from "@/components/mahdi/months/PlanView";
import { INDEX } from "@/lib/mahdi/months/content";

export const metadata: Metadata = { title: "شهر رجب · خطتي" };

/** «خطتي»: the builder, then the plan's dashboard. */
export default function Page() {
  return <PlanView index={INDEX} />;
}
