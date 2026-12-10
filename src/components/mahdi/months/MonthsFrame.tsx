"use client";

// «الأشهر الثلاثة» inside the app's own frame: one MonthsProvider for all its pages, and the row of the month's five
// views on top of them (not on the reader, the counter or the guide).

import Link from "next/link";
import { usePathname } from "next/navigation";
import { MONTHS_VIEWS, monthsViewOf } from "@/lib/mahdi/months/route";
import MonthsProvider, { useMonths } from "./MonthsProvider";
import "./months.css";

function Frame({ children }: { children: React.ReactNode }) {
  const path = usePathname() ?? "";
  const on = monthsViewOf(path);
  const { loaded } = useMonths();
  return (
    <div className="space-y-4" dir="rtl">
      {on && (
        <nav className="mo-views" aria-label="أقسام شهر رجب">
          {MONTHS_VIEWS.map((v) => (
            <Link key={v.href} href={v.href} scroll={false} aria-current={v === on ? "page" : undefined}>
              {v.label}
            </Link>
          ))}
        </nav>
      )}
      {loaded ? (
        children
      ) : (
        <div className="space-y-3" aria-busy="true" aria-label="لحظة">
          <div className="m-skel h-28" />
          <div className="m-skel h-16" />
          <div className="m-skel h-16" />
        </div>
      )}
    </div>
  );
}

export default function MonthsFrame({ children }: { children: React.ReactNode }) {
  return (
    <MonthsProvider>
      <Frame>{children}</Frame>
    </MonthsProvider>
  );
}
