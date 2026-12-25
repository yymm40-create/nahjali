"use client";

import { useEffect, useState } from "react";
import { countdown } from "@config/course";

/** The time left until a moment, ticking (empty until the browser takes over, so the server and the page agree). */
export default function ContestCountdown({ to, label }: { to: string; label: string }) {
  const [now, setNow] = useState<number | null>(null);
  useEffect(() => {
    const tick = () => setNow(Date.now());
    const first = setTimeout(tick, 0);
    const t = setInterval(tick, 1000);
    return () => {
      clearTimeout(first);
      clearInterval(t);
    };
  }, []);
  const left = now == null ? null : Math.max(0, Date.parse(to) - now);
  return (
    <span className="font-bold">
      {label} <span dir="ltr" className="tabular-nums" role="timer">{left == null ? "…" : countdown(left)}</span>
    </span>
  );
}
