"use client";

// «مجاني» on the buttons outside the studio: the person's running passes and plans («لامحدود», «الاشتراكات») and their GPT Image
// pick, asked once per tab and shared — a button whose generation they cover says «مجاني» (the server decides it again).

import { useSyncExternalStore } from "react";
import { passCovers, unlimitedPass } from "@config/jawad/unlimited";
import { gptImageGenerator, isGptImagePick, type GptImagePick } from "@config/jawad/gpt-image";

interface State {
  passes: { pass: string; fastLeft: number }[];
  pick: GptImagePick;
}
const NONE: State = { passes: [], pick: "2" };
let value: State = NONE;
let started = false;
const subs = new Set<() => void>();

function start() {
  if (started || typeof window === "undefined") return;
  started = true;
  Promise.all([
    fetch("/api/jawad/unlimited", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<{ passes?: { pass: string; fastLeft: number }[] }>) : {})),
    fetch("/api/jawad/gpt-image", { cache: "no-store" }).then((r) => (r.ok ? (r.json() as Promise<{ pick?: unknown }>) : {})),
  ])
    .then(([u, g]) => {
      const passes = (u as { passes?: { pass: string; fastLeft: number }[] }).passes;
      const pick = (g as { pick?: unknown }).pick;
      value = { passes: Array.isArray(passes) ? passes : [], pick: isGptImagePick(pick) ? pick : "2" };
      subs.forEach((f) => f());
    })
    .catch(() => {});
}

function useState(): State {
  return useSyncExternalStore(
    (cb) => {
      subs.add(cb);
      start();
      return () => void subs.delete(cb);
    },
    () => value,
    () => NONE,
  );
}

/** Whether a generation on this generator with these settings is free for the person (a running pass or plan covers it). */
export function usePlanFree(generatorId: string, settings: Record<string, unknown>): boolean {
  const s = useState();
  return s.passes.some((p) => {
    const d = unlimitedPass(p.pass);
    return !!d && passCovers(d, generatorId, settings);
  });
}

/** The same for a picture painted with the person's GPT Image pick (the film maker, the student…). */
export function useGptImageFree(settings: Record<string, unknown>): boolean {
  const s = useState();
  const gen = gptImageGenerator(s.pick);
  return s.passes.some((p) => {
    const d = unlimitedPass(p.pass);
    return !!d && passCovers(d, gen, settings);
  });
}
