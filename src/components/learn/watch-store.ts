"use client";

import { useMemo, useSyncExternalStore } from "react";
import { mergeMarks, readMark, type WatchMark, type WatchMarks } from "@config/learn";

// Where the person stopped, on this device: the pages show it at once (going back from an episode, or with no network), and the
// account's own copy (sent with the player's «أنا موجود») brings the other devices' marks with the page.

const EVENT = "jw-watch";
const keyOf = (who: string) => `jw-watch:${who}`;

const raw = (who: string) => {
  try {
    return window.localStorage.getItem(keyOf(who)) ?? "";
  } catch {
    return "";
  }
};
function parse(text: string): WatchMarks {
  const out: WatchMarks = {};
  try {
    for (const [id, v] of Object.entries(JSON.parse(text || "{}") as Record<string, unknown>)) {
      const m = readMark(v);
      if (m) out[id] = m;
    }
  } catch {}
  return out;
}

export function keepMark(who: string, lessonId: string, m: WatchMark) {
  try {
    window.localStorage.setItem(keyOf(who), JSON.stringify(mergeMarks(parse(raw(who)), { [lessonId]: m })));
    window.dispatchEvent(new Event(EVENT));
  } catch {}
}

const subscribe = (cb: () => void) => {
  window.addEventListener(EVENT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVENT, cb);
    window.removeEventListener("storage", cb);
  };
};

/** The account's marks with this device's newer ones over them. */
export function useMarks(who: string, saved: WatchMarks): WatchMarks {
  const text = useSyncExternalStore(subscribe, () => raw(who), () => "");
  return useMemo(() => mergeMarks(saved, parse(text)), [saved, text]);
}
