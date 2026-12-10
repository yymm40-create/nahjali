"use client";

// My place in the part being played (the watch screen and the swipe viewer share it): saved every ten seconds while it
// plays, on pause and on leaving the screen. The first time I pass 95% of a part it becomes «شاهدته» — once, so watching
// it again never counts twice — and the habit tied to «المهدي تيوب» gets one for today.

import { useCallback, useEffect, useRef } from "react";
import { reachedEnd } from "@/lib/mahdi/tube/list";
import type { TubePart } from "@/lib/mahdi/tube/types";
import { useTube } from "./TubeProvider";
import { useTubeHabit } from "./useTubeHabit";

const EVERY_MS = 10_000;

export function usePlace(part: TubePart, done: boolean) {
  const { mark } = useTube();
  const { count } = useTubeHabit();
  // the player calls these between renders, so they read the newest values from here
  const live = useRef({ part, done, at: part.startSec, playing: false, moved: false, savedAt: 0 });
  const tools = useRef({ mark, count });
  useEffect(() => {
    live.current.part = part;
    live.current.done = live.current.done || done;
    tools.current = { mark, count };
  });

  const save = useCallback((how: "now" | "leaving" = "now") => {
    const s = live.current;
    if (!s.moved) return;
    const finished = !s.done && reachedEnd(s.part, s.at);
    s.savedAt = Date.now();
    s.moved = false;
    tools.current.mark(s.part.id, { positionSec: Math.floor(Math.min(Math.max(s.at, s.part.startSec), s.part.endSec)), ...(finished ? { done: true } : {}) }, how);
    if (finished) {
      s.done = true;
      tools.current.count();
    }
  }, []);

  /** The second the player is at. */
  const onTime = useCallback(
    (at: number) => {
      const s = live.current;
      s.at = at;
      if (!s.playing) return;
      s.moved = true;
      if (Date.now() - s.savedAt >= EVERY_MS || (!s.done && reachedEnd(s.part, at))) save();
    },
    [save],
  );
  const onPlaying = useCallback(
    (playing: boolean) => {
      live.current.playing = playing;
      if (!playing) save();
    },
    [save],
  );
  /** The part's end was reached. */
  const onEnd = useCallback(() => {
    const s = live.current;
    s.at = s.part.endSec;
    s.moved = true;
    save();
  }, [save]);
  /** Another part of the same project opens in the same player: its own clean place. */
  const open = useCallback((to: TubePart, toDone: boolean) => {
    live.current = { part: to, done: toDone, at: to.startSec, playing: live.current.playing, moved: false, savedAt: Date.now() };
  }, []);
  const at = useCallback(() => live.current.at, []);

  // leaving the screen: my place goes with me
  useEffect(() => () => save("leaving"), [save]);

  return { onTime, onPlaying, onEnd, save, open, at };
}
