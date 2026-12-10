import MonthsFrame from "@/components/mahdi/months/MonthsFrame";

/** «الأشهر الثلاثة» is a part of «عاداتي»: inside the app's own frame, with one provider for its pages. */
export default function MonthsLayout({ children }: { children: React.ReactNode }) {
  return <MonthsFrame>{children}</MonthsFrame>;
}
