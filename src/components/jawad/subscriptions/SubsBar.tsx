"use client";

// «الاشتراكات»: one thin bar over every page of JAWAD AI for whoever has a plan running — what is left of today's share
// (pictures, video seconds — in minutes past 100 —, robots' replies), and two days before a plan ends, «جدد بضغطة».
// Nothing for anyone without a plan.

import Link from "next/link";
import { useEffect, useState } from "react";
import { secondsText, SUBSCRIPTIONS } from "@config/jawad/subscriptions";

interface Lane {
  fastLeft: number;
  daily: number;
  slowLeft: number;
}
interface Sub {
  plan: string;
  name: string;
  period: "week" | "month";
  start: string;
  end: string;
  live: boolean;
  daysLeft: number;
  endsSoon: boolean;
  images?: Lane;
  video?: Lane;
  robots?: { repliesLeft: number; replies: number; exact?: boolean; slowLeft: number };
  /** works only in this part of the site */
  only?: string;
  /** the film maker's trial by code: one share for its whole time, never renewed */
  once?: boolean;
}

export default function SubsBar() {
  const [subs, setSubs] = useState<Sub[]>([]);
  useEffect(() => {
    let live = true;
    const load = () =>
      fetch("/api/jawad/subscriptions", { cache: "no-store" })
        .then((r) => (r.ok ? (r.json() as Promise<{ subs: Sub[] }>) : { subs: [] }))
        .then((j) => live && setSubs(j.subs ?? []))
        .catch(() => {});
    void load();
    const t = setInterval(load, 60_000);
    return () => {
      live = false;
      clearInterval(t);
    };
  }, []);
  const running = subs.filter((s) => s.live);
  if (!running.length) return null;
  // today's share of all the running plans together
  const add = (pick: (s: Sub) => Lane | undefined) => running.reduce((n, s) => n + (pick(s)?.fastLeft ?? 0), 0);
  const images = running.some((s) => s.images) ? add((s) => s.images) : null;
  const video = running.some((s) => s.video) ? add((s) => s.video) : null;
  const replies = running.some((s) => s.robots) ? running.reduce((n, s) => n + (s.robots?.repliesLeft ?? 0), 0) : null;
  const soon = running.find((s) => s.endsSoon);
  // only the free trial (code ali14): its share is for its whole 24 hours, it is not renewed and has no free wait after it
  const trialOnly = running.every((s) => s.once);
  // the film maker's replies have no free wait after their share (its pictures and videos do)
  const paidReplies = replies === 0 && running.every((s) => !s.robots || s.only === "film");
  const freeAfter = images === 0 || video === 0 || (replies === 0 && !paidReplies);
  const parts = [images != null ? `${images} صورة` : "", video != null ? secondsText(video) : "", replies != null ? `${running.every((s) => !s.robots || s.robots.exact) ? "" : "حوالي "}${replies} رد` : ""].filter(Boolean);
  return (
    <Link href={trialOnly ? `${SUBSCRIPTIONS.path}#g-film` : SUBSCRIPTIONS.path} className="ul-bar" dir="rtl">
      <span className="ul-bar-glow" aria-hidden />
      <span className="ul-bar-tag">{trialOnly ? "🎁 تجربتك" : "📅 اشتراكك"}</span>
      <span className="ul-bar-txt">
        {trialOnly ? "باقي في تجربتك" : "باقي لك اليوم"}: <b>{parts.join(" · ")}</b>
      </span>
      {!trialOnly && freeAfter && <span className="ul-bar-txt">{paidReplies ? "الصور والفيديو تكمل مجانًا بانتظار" : "وبعدها تكمل مجانًا بانتظار"}</span>}
      {!trialOnly && paidReplies && <span className="ul-bar-txt">الردود الحين بالسعر العادي من رصيدك</span>}
      {soon && (soon.once ? <span className="ul-bar-go">تنتهي تجربتك بعد {soon.daysLeft} يوم · شوف باقات الأفلام ←</span> : <span className="ul-bar-go">ينتهي «{soon.name}» بعد {soon.daysLeft} يوم · جدد ←</span>)}
    </Link>
  );
}
