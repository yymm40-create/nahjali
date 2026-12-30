import DayPlanView from "@/components/mahdi/day-plan/DayPlanView";

export const metadata = { title: "نظام اليوم" };

/** «نظام اليوم»: the day as a 24-hour clock, each hour in its 60 minutes. */
export default function DayPlanPage() {
  return <DayPlanView />;
}
