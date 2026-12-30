"use client";

import { useEffect, useState } from "react";
import { localClock } from "@/lib/mahdi/engine";

/** The minute of the clock now in the person's time zone, kept right while the screen is open. */
export function useNowMinute(timeZone: string): number {
  const read = () => localClock(timeZone, Date.now()).minute;
  const [minute, setMinute] = useState(read);
  useEffect(() => {
    const tick = () => setMinute(localClock(timeZone, Date.now()).minute);
    tick();
    const id = setInterval(tick, 10_000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [timeZone]);
  return minute;
}
