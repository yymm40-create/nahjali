"use client";

// «انتهى رجب: أرشف عاداته» — after the season, one card archives the habits made from it (except the one that continues).

import { useState } from "react";
import { useMahdi } from "@/components/mahdi/Provider";
import { CONTINUES } from "@/lib/mahdi/months/plan";
import { useMonths } from "./MonthsProvider";

export default function FinishCard() {
  const { store, toast } = useMahdi();
  const { moment, plan, season, save, habitOf } = useMonths();
  const [busy, setBusy] = useState(false);
  const live = Object.keys(plan.links).filter((k) => k !== CONTINUES && habitOf(k)?.versions.at(-1)?.state !== "archived" && habitOf(k));
  if (moment.phase !== "after" || !live.length) return null;
  const run = async () => {
    setBusy(true);
    try {
      const r = await store.mutate<{ archived: number }>("/api/mahdi/months/finish", "POST", { season: season.id, links: plan.links, adjust: plan.adjust });
      toast(`انأرشفت ${r.archived} عادة. تاريخها محفوظ.`);
      save((p) => ({ ...p }));
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="mo-big-card space-y-2">
      <p className="text-lg font-extrabold">انتهى رجب: أرشف عاداته</p>
      <p className="m-muted text-sm">عادات رجب ({live.length}) تنأرشف ويبقى تاريخها. «عمل كل يوم وليلة في الأشهر الثلاثة» يكمل معك.</p>
      <button type="button" className="m-btn m-btn-primary" disabled={busy} onClick={run}>
        {busy ? "لحظة…" : "أرشفها"}
      </button>
    </section>
  );
}
