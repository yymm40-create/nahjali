"use client";

// The way into «نظام اليوم» from «اليوم»: one line with a small clock of the day, saying what is on now or what comes next.

import Link from "next/link";
import { blockAt, clockText, isSleep, lengthOf, nextAfter } from "@/lib/mahdi/day-plan";
import Icon from "../Icon";
import { useMahdi } from "../Provider";
import { dayDeg, sector } from "./geometry";
import { useDayPlan } from "./useDayPlan";
import { useKeepLinks } from "./useTaskHours";
import { useNowMinute } from "./useNowMinute";
import "./day-plan.css";

export default function DayPlanStrip() {
  const { state } = useMahdi();
  const day = useDayPlan(state.today);
  const { blocks, startMin } = day;
  // what the hours put in the lists today (a repeating thing comes into them on its day)
  useKeepLinks(state.today, day);
  const now = useNowMinute(state.snap.profile.timeZone);
  const current = blockAt(blocks, now);
  const next = nextAfter(blocks, now, startMin);
  const line = current ? `الحين: ${current.title}، لين ${clockText(current.to)}` : next ? `الجاي: ${next.title}، ${clockText(next.from)}` : blocks.length ? "خلص جدول اليوم" : "24 ساعتك قدامك، رتّبها بالدقيقة";
  return (
    <Link href="/mahdi/day-plan" className="m-card dp-strip">
      <svg className="dp-strip-ic" viewBox="0 0 400 400" aria-hidden="true">
        <path d={sector(130, 196, 0, 360)} fillRule="evenodd" />
        {blocks.map((b) => (
          <path key={b.id} data-level={isSleep(b) ? "sleep" : b.level} d={sector(130, 196, dayDeg(b.from), dayDeg(b.from) + Math.max(3, lengthOf(b) / 4), 0.1)} />
        ))}
        <g transform={`rotate(${dayDeg(now)} 200 200)`}>
          <line x1="200" x2="200" y1="200" y2="40" stroke="var(--m-ink)" strokeWidth="22" strokeLinecap="round" />
        </g>
      </svg>
      <span className="min-w-0 flex-1">
        <span className="block font-bold">نظام اليوم</span>
        <span className="m-hint m-num block truncate">{line}</span>
      </span>
      <Icon name="chevronLeft" size={18} />
    </Link>
  );
}
