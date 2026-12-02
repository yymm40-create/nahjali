"use client";

// The count-down of «مب عرض واحد عرضين!!»: the time left of the 3 days, ticking every second on the server's clock (so a wrong phone
// clock changes nothing). When it reaches zero the page asks the server again, and the prices go back by themselves.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const two = (n: number) => String(n).padStart(2, "0");

export default function SubsClock({ endsAt, serverNow, label = "ينتهي العرض بعد" }: { endsAt: number; serverNow: number; label?: string }) {
  const router = useRouter();
  const [skew] = useState(() => serverNow - Date.now());
  const [now, setNow] = useState(serverNow);
  useEffect(() => {
    const tick = () => setNow(Date.now() + skew);
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, [skew]);
  const left = Math.max(0, endsAt - now);
  useEffect(() => {
    if (left > 0) return;
    const r = setTimeout(() => router.refresh(), 1500);
    return () => clearTimeout(r);
  }, [left, router]);
  const h = Math.floor(left / 3_600_000);
  const m = Math.floor((left % 3_600_000) / 60_000);
  const s = Math.floor((left % 60_000) / 1000);
  return (
    <div className="so-clock" role="timer" aria-label={`${label} ${h} ساعة و${m} دقيقة`}>
      <span className="so-clock-l">⏳ {label}</span>
      <span className="so-clock-n" dir="ltr">
        <b>{two(h)}</b><i>:</i><b>{two(m)}</b><i>:</i><b>{two(s)}</b>
      </span>
    </div>
  );
}
