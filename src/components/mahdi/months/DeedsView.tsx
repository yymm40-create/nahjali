"use client";

// «الأعمال»: the whole of Rajab in Mafatih's order, grouped, with a filter that stays on top and a search by title.

import Link from "next/link";
import { useMemo } from "react";
import Icon from "@/components/mahdi/Icon";
import { GROUPS, KIND_LABEL, groupOf, whenOf, type Group, type IndexItem } from "@/lib/mahdi/months/catalog";
import { COUNTER_IDS, HABITS } from "@/lib/mahdi/months/plan";
import { readHref } from "@/lib/mahdi/months/route";
import { arNum } from "@/lib/mahdi/months/season";
import { useView } from "@/components/mahdi/health/useView";
import { KindIcon } from "./bits";
import { useMonths } from "./MonthsProvider";

const norm = (s: string) => s.replace(/[ً-ْٰـ]/g, "").replace(/[أإآ]/g, "ا").replace(/ة/g, "ه").replace(/ى/g, "ي");

export default function DeedsView({ index }: { index: IndexItem[] }) {
  const { plan, habitOf } = useMonths();
  const view = useView();
  const raw = view.get("g");
  const g: Group | null = GROUPS.some((x) => x.id === raw) ? (raw as Group) : null;
  const q = view.get("q") ?? "";
  const inPlan = useMemo(() => new Set(plan.picks.map((p) => HABITS[p]?.itemId ?? p)), [plan.picks]);
  // a picked deed with a habit in «عاداتي» says so
  const inHabits = useMemo(() => new Set(plan.picks.filter((p) => habitOf(p)).map((p) => HABITS[p]?.itemId ?? p)), [plan.picks, habitOf]);
  const list = useMemo(() => {
    const nq = norm(q.trim());
    return index
      .filter((i) => i.scope !== "dated" || i.kind !== "info" || i.day !== null)
      .filter((i) => !g || groupOf(i, COUNTER_IDS) === g)
      .filter((i) => !nq || norm(`${i.title} ${i.occasion ?? ""}`).includes(nq));
  }, [index, g, q]);
  // the dated ones under their day
  const sections = useMemo(() => {
    const out: { key: string; title: string; items: IndexItem[] }[] = [];
    for (const i of list) {
      const grp = groupOf(i, COUNTER_IDS);
      const key = grp === "dated" ? `day-${i.lastDay ? "last" : (i.day ?? 0)}` : grp;
      const title = grp === "dated" ? (i.lastDay ? "آخر الشهر" : i.day ? `${arNum(i.day)} رجب` : "الليالي والأيام") : GROUPS.find((x) => x.id === grp)!.label;
      const last = out[out.length - 1];
      if (last?.key === key) last.items.push(i);
      else {
        const found = out.find((s) => s.key === key);
        if (found) found.items.push(i);
        else out.push({ key, title, items: [i] });
      }
    }
    return out;
  }, [list]);

  return (
    <div className="space-y-3">
      <div className="mo-sticky space-y-2">
        <label className="relative block">
          <span className="sr-only">ابحث في الأعمال</span>
          <input type="search" className="m-field w-full pe-10" placeholder="ابحث: دعاء، صلاة، زيارة…" value={q} onChange={(e) => view.set({ q: e.target.value })} />
          <span className="pointer-events-none absolute inset-y-0 end-3 grid place-items-center m-muted"><Icon name="search" size={18} /></span>
        </label>
        <div className="mo-chips" role="tablist" aria-label="تصفية الأعمال">
          <button type="button" role="tab" aria-selected={!g} className={`m-chip shrink-0 ${!g ? "m-chip-gold" : ""}`} onClick={() => view.set({ g: null })}>الكل</button>
          {GROUPS.map((x) => (
            <button key={x.id} type="button" role="tab" aria-selected={g === x.id} className={`m-chip shrink-0 ${g === x.id ? "m-chip-gold" : ""}`} onClick={() => view.set({ g: x.id })}>
              {x.label}
            </button>
          ))}
        </div>
      </div>

      {sections.length === 0 && <p className="m-muted text-center text-sm">ما لقينا شي بهالكلمة.</p>}
      {sections.map((s) => (
        <section key={s.key} className="space-y-2" aria-label={s.title}>
          <h2 className="mo-section-title">{s.title}</h2>
          <div className="mo-rows">
            {s.items.map((i) => (
              <Link key={i.id} href={readHref(i.id)} className="mo-row">
                <KindIcon kind={i.kind} />
                <span className="mo-row-main">
                  <span className="block font-semibold">{i.title}</span>
                  <span className="mo-row-sub">{[KIND_LABEL[i.kind], whenOf(i, arNum)].filter(Boolean).join(" · ")}</span>
                </span>
                {inPlan.has(i.id) && <span className="m-chip m-chip-success shrink-0 text-xs">{inHabits.has(i.id) ? "في عاداتك ✓" : "في خطتك"}</span>}
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
