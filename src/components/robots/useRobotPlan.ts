"use client";

// «الاشتراكات» in a robot's chat: what the person's running robots plan makes free here — the minds, today's replies left and the free
// slow lane — so the model picker can say «مجاني باشتراكك» (or that a mind is not covered and comes off the wallet) instead of only a
// price. `scope`: the part of the site the chat is in («content» = صانع المحتوى): a plan that works only in one part counts only there.
// Asked again when `again` changes (after a reply). The server decides every reply again; this only tells the person.

import { useEffect, useState } from "react";
import type { ClaudeModelKey } from "@config/claude-models";

export interface RobotPlan {
  /** the minds the plan's replies are free on */
  models: ClaudeModelKey[];
  /** about how many replies of today's share are left */
  repliesLeft: number;
  /** the replies are counted by number (the film plans): said without «حوالي» */
  exact?: boolean;
  /** free replies left with «الخفيف» after the share */
  slowLeft: number;
}

interface Sub {
  live: boolean;
  only?: string;
  robots?: { repliesLeft: number; exact?: boolean; slowLeft: number; models?: ClaudeModelKey[] };
}

export function useRobotPlan(scope?: string, again?: unknown): RobotPlan | null {
  const [plan, setPlan] = useState<RobotPlan | null>(null);
  useEffect(() => {
    let live = true;
    fetch("/api/jawad/subscriptions", { cache: "no-store" })
      .then((r) => (r.ok ? (r.json() as Promise<{ subs?: Sub[] }>) : { subs: [] }))
      .then((j) => {
        const mine = (j.subs ?? []).filter((s) => s.live && s.robots && (!s.only || s.only === scope));
        if (!live) return;
        setPlan(
          mine.length
            ? {
                models: [...new Set(mine.flatMap((s) => s.robots?.models ?? []))],
                repliesLeft: mine.reduce((n, s) => n + (s.robots?.repliesLeft ?? 0), 0),
                exact: mine.every((s) => s.robots?.exact),
                // the film maker's replies have no free lane after the share: they are paid as usual (FILM_TERMS)
                slowLeft: scope === "film" ? 0 : mine.reduce((n, s) => n + (s.robots?.slowLeft ?? 0), 0),
              }
            : null,
        );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
  }, [scope, again]);
  return plan;
}

/** How a mind goes for this person: free on the plan, answered free with «الخفيف» (share used), or paid from the wallet. */
export function planStatus(plan: RobotPlan | null, key: ClaudeModelKey): "free" | "slow" | "paid" {
  if (!plan) return "paid";
  if (plan.models.includes(key)) return plan.repliesLeft > 0 ? "free" : plan.slowLeft > 0 ? "slow" : "paid";
  return key === "haiku" && plan.slowLeft > 0 ? "free" : "paid";
}
