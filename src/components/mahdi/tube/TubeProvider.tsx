"use client";

// «المهدي تيوب»: one load for all its screens (the list, the watch screen, the swipe viewer), kept while the person
// moves between them, and my place in each part: changed on the screen at once and sent to the server quietly.

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { mahdiFetch } from "@/lib/mahdi/client/fetch";
import type { TubeData, TubeProgress } from "@/lib/mahdi/tube/types";

type ProgressPatch = { positionSec: number; done?: boolean; saved?: boolean };

interface Ctx {
  /** null while the first load is on its way */
  data: TubeData | null;
  error: string;
  reload: () => Promise<void>;
  /**
   * Notes my place in a part: the screen changes at once; the server hears it now (`now`), or at most every few seconds.
   * `leaving` sends it in a way that survives closing the page.
   */
  mark: (videoId: string, patch: ProgressPatch, how?: "now" | "soon" | "leaving") => void;
  /** Something changed on the server (a project was deleted): the list reads again the next time it opens. */
  stale: () => void;
  /** The list calls this when it opens. */
  freshen: () => void;
  /** A part of this project really played: one view (the server counts it once a day), and the new count on screen. */
  countView: (projectId: string) => void;
}

const TubeContext = createContext<Ctx | null>(null);

export function useTube() {
  const ctx = useContext(TubeContext);
  if (!ctx) throw new Error("useTube outside TubeProvider");
  return ctx;
}

const API = "/api/mahdi/tube";

export default function TubeProvider({ children }: { children: React.ReactNode }) {
  const [data, setData] = useState<TubeData | null>(null);
  const [error, setError] = useState("");
  // what the server has not heard yet, by part
  const waiting = useRef(new Map<string, ProgressPatch>());
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const old = useRef(false);
  const reload = useCallback(async () => {
    old.current = false;
    try {
      setData(await mahdiFetch<TubeData>(API));
      setError("");
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  useEffect(() => {
    let live = true;
    mahdiFetch<TubeData>(API)
      .then((d) => live && setData(d))
      .catch((e) => live && setError((e as Error).message));
    return () => {
      live = false;
    };
  }, []);

  const send = useCallback((leaving: boolean) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    const list = [...waiting.current];
    waiting.current.clear();
    for (const [videoId, patch] of list) {
      const body = JSON.stringify({ videoId, ...patch });
      // a place in a video is a bonus: a failed save is not worth a message, the next one carries the newer place
      void fetch(`${API}/progress`, { method: "PUT", keepalive: leaving, headers: { "Content-Type": "application/json" }, body }).catch(() => null);
    }
  }, []);

  const mark = useCallback<Ctx["mark"]>(
    (videoId, patch, how = "soon") => {
      setData((d) => {
        if (!d?.ready) return d;
        const old = d.progress[videoId];
        const next: TubeProgress = {
          positionSec: patch.positionSec,
          done: Boolean(old?.done) || patch.done === true,
          saved: patch.saved ?? Boolean(old?.saved),
          updatedAt: new Date().toISOString(),
        };
        return { ...d, progress: { ...d.progress, [videoId]: next } };
      });
      const before = waiting.current.get(videoId);
      waiting.current.set(videoId, { ...before, ...patch, done: before?.done || patch.done || undefined });
      if (how !== "soon") send(how === "leaving");
      else if (!timer.current) timer.current = setTimeout(() => send(false), 4000);
    },
    [send],
  );

  // closing the tab or switching away: what is waiting goes now
  useEffect(() => {
    const flush = () => send(true);
    const hidden = () => document.visibilityState === "hidden" && flush();
    window.addEventListener("pagehide", flush);
    document.addEventListener("visibilitychange", hidden);
    return () => {
      window.removeEventListener("pagehide", flush);
      document.removeEventListener("visibilitychange", hidden);
      flush();
    };
  }, [send]);

  const stale = useCallback(() => {
    old.current = true;
  }, []);
  const freshen = useCallback(() => {
    if (old.current) void reload();
  }, [reload]);

  const countView = useCallback((projectId: string) => {
    // a view is a bonus: a failed count is not worth a message
    void mahdiFetch<{ ready: boolean; views: number | null }>(`${API}/view`, { method: "POST", json: { projectId } })
      .then((r) => {
        const views = r.views;
        if (!r.ready || typeof views !== "number") return;
        setData((d) => (d ? { ...d, projects: d.projects.map((p) => (p.id === projectId ? { ...p, views } : p)) } : d));
      })
      .catch(() => null);
  }, []);

  const value = useMemo(() => ({ data, error, reload, mark, stale, freshen, countView }), [data, error, reload, mark, stale, freshen, countView]);
  return <TubeContext.Provider value={value}>{children}</TubeContext.Provider>;
}
