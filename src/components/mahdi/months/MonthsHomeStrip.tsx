"use client";

// «أعمال الأشهر الثلاثة»: its own section on the home screen, always there (the owner, 11 Dec 2026: «سو قسم … فالقائمة
// الرئيسية: اعمال الاشهر الثلاثة، بعدين يدخل على رجب»). The section opens the three months; inside it, its live line
// («ليلة ١٣ رجب · …» and what is left today of the plan) goes straight to Rajab.

import Link from "next/link";
import Icon from "@/components/mahdi/Icon";
import { useEffect, useState } from "react";
import { useMahdi } from "@/components/mahdi/Provider";
import { generalKey, HABITS } from "@/lib/mahdi/months/plan";
import { arNum, CURRENT, momentOf, momentTitle, weekdayOfDay, type Adjust } from "@/lib/mahdi/months/season";
import { occasionNights } from "@/lib/mahdi/months/alerts";
import { versionAt } from "@/lib/mahdi/engine";
import type { MonthsPlan } from "@/lib/mahdi/months/plan";
import { readDevicePlan, useNow } from "./MonthsProvider";
import Moon from "./Moon";
import { moonPhase } from "@/lib/mahdi/months/season";
import "./months.css";

export default function MonthsHomeStrip() {
  const { state } = useMahdi();
  const profile = state.snap.profile;
  const now = useNow(60_000);
  const [plan, setPlan] = useState<MonthsPlan | null>(null);
  const [occ, setOcc] = useState<Record<number, { night: string[]; day: string[] }> | null>(null);
  // eslint-disable-next-line react-hooks/set-state-in-effect -- read once from the device after the first paint
  useEffect(() => setPlan(readDevicePlan(profile.userId, CURRENT.id)), [profile.userId]);
  const adjust: Adjust = plan?.adjust ?? 0;
  useEffect(() => {
    fetch(`/api/mahdi/months/occasions?adjust=${adjust}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j?.occasions && setOcc(j.occasions))
      .catch(() => {});
  }, [adjust]);
  const m = momentOf(CURRENT, profile, now, adjust);

  // the live line: a countdown before the season, the night/day and the plan during it, nothing after it
  let line: React.ReactNode = null;
  if (m.phase === "before") {
    const n = m.toStart ?? 0;
    line = (
      <Link href="/mahdi/months/rajab" className="mo-strip">
        <Moon phase={0.03} size={22} />
        <span className="flex-1 font-semibold">{n <= 1 ? "رجب يبدأ الليلة" : n === 2 ? "باقي يومين على رجب" : `باقي ${arNum(n)} أيام على رجب`}</span>
      </Link>
    );
  } else if (m.phase === "in") {
    const named = occ?.[m.day]?.[m.time]?.[0] ?? (m.time === "night" ? occasionNights(CURRENT, adjust).get(m.day)?.replace(/^الليلة /, "") : null);
    // what is left today of the person's daily plan
    let left = 0;
    if (plan) {
      const wd = weekdayOfDay(CURRENT, m.day, adjust);
      for (const k of plan.picks) {
        const h = HABITS[k];
        if (!h || (h.days.length && !h.days.includes(wd))) continue;
        const habit = plan.links[k] ? state.snap.habits.find((x) => x.id === plan.links[k]) : null;
        if (habit) {
          const v = versionAt({ id: habit.id, projectId: habit.projectId, versions: habit.versions, logs: {} }, state.today);
          if (!v || v.state !== "active") continue;
          if ((state.logs[habit.id]?.[state.today] ?? 0) < (v.measure === "check" ? 1 : v.target)) left++;
        } else if (!(plan.done[generalKey(state.today)] ?? []).includes(h.itemId)) left++;
      }
    }
    line = (
      <Link href="/mahdi/months/rajab" className="mo-strip">
        <Moon phase={moonPhase(m.day)} size={22} />
        <span className="min-w-0 flex-1 truncate font-semibold">
          {momentTitle(CURRENT, m.day, m.time)}
          {named ? ` · ${named}` : ""}
        </span>
        <span className="shrink-0 text-xs m-muted">{plan?.picks.length ? (left ? `باقي ${arNum(left)} من وردك` : "خلّصت وردك") : "ابنِ خطتك"}</span>
      </Link>
    );
  }

  return (
    <section className="m-card mo-home space-y-3 p-4" aria-label="أعمال الأشهر الثلاثة">
      <Link href="/mahdi/months" className="mo-home-head">
        <span className="mo-home-ic" aria-hidden="true">
          <Icon name="moon" size={22} />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-bold">أعمال الأشهر الثلاثة</span>
          <span className="m-hint block font-normal">رجب · شعبان · شهر رمضان</span>
        </span>
        <Icon name="chevronLeft" size={18} />
      </Link>
      {line}
    </section>
  );
}
