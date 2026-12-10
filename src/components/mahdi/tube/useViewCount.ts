"use client";

// «عدد المشاهدات»: a project is counted once a part of it has really played for 3 seconds — once per project while this
// screen is open (the server counts a person once a day). Seeking does not count: only small steps forward add up.

import { useCallback, useRef } from "react";
import { VIEW_AFTER_SEC } from "@/lib/mahdi/tube/open";
import { useTube } from "./TubeProvider";

export function useViewCount() {
  const { countView } = useTube();
  const sent = useRef(new Set<string>());
  const run = useRef<{ id: string; last: number; played: number } | null>(null);
  /** Call with the playing second of the source, a few times a second. */
  return useCallback(
    (projectId: string, sec: number) => {
      if (sent.current.has(projectId)) return;
      const r = run.current;
      if (!r || r.id !== projectId) {
        run.current = { id: projectId, last: sec, played: 0 };
        return;
      }
      const step = sec - r.last;
      r.last = sec;
      if (step > 0 && step < 2) r.played += step;
      if (r.played >= VIEW_AFTER_SEC) {
        sent.current.add(projectId);
        countView(projectId);
      }
    },
    [countView],
  );
}
