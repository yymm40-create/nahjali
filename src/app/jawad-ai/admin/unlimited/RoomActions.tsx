"use client";

// «متابعة اللامحدود»: the owner's actions on a person — add minutes to a purchase, open it again for a few hours later, give riyals back — each confirmed on the page
// (a second tap), never with a browser dialog.

import { useRouter } from "next/navigation";
import { useState } from "react";

async function post(body: Record<string, unknown>) {
  const r = await fetch("/api/jawad/admin/unlimited", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const j = (await r.json().catch(() => ({}))) as { error?: string };
  if (!r.ok) throw new Error(j.error || "ما زبطت، جرّب مرة ثانية.");
  return j;
}

export function AddMinutes({ userId, paymentId }: { userId: string; paymentId: string }) {
  const router = useRouter();
  const [min, setMin] = useState("15");
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState("");
  const n = Math.round(Number(min));
  return (
    <span className="inline-flex flex-wrap items-center gap-1.5">
      <input className="w-16 rounded-md border border-jw-line bg-jw-surface-2 px-2 py-1 text-center text-xs" dir="ltr" inputMode="numeric" value={min} onChange={(e) => { setMin(e.target.value.replace(/[^\d-]/g, "")); setSure(false); }} aria-label="دقايق" />
      <button
        type="button"
        className={`rounded-md px-2 py-1 text-xs font-bold ${sure ? "bg-amber-500 text-black" : "bg-jw-accent text-white"}`}
        disabled={!n}
        onClick={async () => {
          if (!sure) return setSure(true);
          setSure(false);
          try {
            const r = (await post({ action: "minutes", userId, paymentId, minutes: n })) as { bonusMin?: number };
            setMsg(`✓ صار المضاف ${r.bonusMin} د`);
            router.refresh();
          } catch (e) {
            setMsg(e instanceof Error ? e.message : "خطأ");
          }
        }}
      >
        {sure ? `أكّد ${n > 0 ? "+" : ""}${n} د` : "⏱️ زيد دقايق"}
      </button>
      {msg && <span className="text-[11px] text-jw-muted">{msg}</span>}
    </span>
  );
}

export function Refund({ userId, suggest }: { userId: string; suggest: number }) {
  const router = useRouter();
  const [sar, setSar] = useState(suggest > 0 ? String(suggest) : "");
  const [note, setNote] = useState("تعويض: انخصم وأنت مشترك في لامحدود");
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState("");
  const n = Number(sar);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      <input className="w-20 rounded-md border border-jw-line bg-jw-surface-2 px-2 py-1 text-center text-xs" dir="ltr" inputMode="decimal" value={sar} onChange={(e) => { setSar(e.target.value.replace(/[^\d.]/g, "")); setSure(false); }} aria-label="المبلغ بالريال" />
      <input className="min-w-0 flex-1 rounded-md border border-jw-line bg-jw-surface-2 px-2 py-1 text-xs" value={note} onChange={(e) => { setNote(e.target.value); setSure(false); }} aria-label="الملاحظة" />
      <button
        type="button"
        className={`rounded-md px-2 py-1 text-xs font-bold ${sure ? "bg-amber-500 text-black" : "bg-emerald-600 text-white"}`}
        disabled={!(n > 0)}
        onClick={async () => {
          if (!sure) return setSure(true);
          setSure(false);
          try {
            await post({ action: "refund", userId, sar: n, note });
            setMsg(`✓ رجعنا ${n} ريال`);
            router.refresh();
          } catch (e) {
            setMsg(e instanceof Error ? e.message : "خطأ");
          }
        }}
      >
        {sure ? `أكّد إرجاع ${n} ريال` : "💸 رجّع لرصيده"}
      </button>
      {msg && <span className="text-[11px] text-jw-muted">{msg}</span>}
    </span>
  );
}

/** Riyadh's wall time «YYYY-MM-DDTHH:mm» → an instant (Riyadh is UTC+3 all year). */
const riyadh = (local: string) => new Date(`${local}:00+03:00`).toISOString();

/** Opens a purchase again later for some hours: it goes on where it stopped (what was left of the fast balance, then slow). */
export function OpenWindow({ userId, paymentId, windows }: { userId: string; paymentId: string; windows: { from: string; to: string }[] }) {
  const router = useRouter();
  const [from, setFrom] = useState("");
  const [hours, setHours] = useState("4");
  const [sure, setSure] = useState(false);
  const [msg, setMsg] = useState("");
  const h = Number(hours);
  const fmt = (iso: string) => new Date(iso).toLocaleString("ar", { timeZone: "Asia/Riyadh", weekday: "long", day: "numeric", month: "long", hour: "numeric", minute: "2-digit" });
  return (
    <span className="flex w-full flex-wrap items-center gap-1.5">
      {windows.map((w) => (
        <span key={w.from} className="jw-chip text-amber-500">
          🗓️ يفتح {fmt(w.from)} ← {fmt(w.to)}
          <button
            type="button"
            className="ms-1 text-jw-danger"
            aria-label="شيل الفترة"
            onClick={async () => {
              try {
                await post({ action: "unwindow", userId, paymentId, from: w.from });
                router.refresh();
              } catch (e) {
                setMsg(e instanceof Error ? e.message : "خطأ");
              }
            }}
          >
            ✕
          </button>
        </span>
      ))}
      <input type="datetime-local" className="rounded-md border border-jw-line bg-jw-surface-2 px-2 py-1 text-xs" dir="ltr" value={from} onChange={(e) => { setFrom(e.target.value); setSure(false); }} aria-label="يبدأ (بتوقيت الرياض)" />
      <input className="w-12 rounded-md border border-jw-line bg-jw-surface-2 px-2 py-1 text-center text-xs" dir="ltr" inputMode="decimal" value={hours} onChange={(e) => { setHours(e.target.value.replace(/[^\d.]/g, "")); setSure(false); }} aria-label="كم ساعة" />
      <button
        type="button"
        className={`rounded-md px-2 py-1 text-xs font-bold ${sure ? "bg-amber-500 text-black" : "bg-jw-accent text-white"}`}
        disabled={!from || !(h > 0)}
        onClick={async () => {
          if (!sure) return setSure(true);
          setSure(false);
          try {
            await post({ action: "window", userId, paymentId, from: riyadh(from), hours: h });
            setMsg("✓ انجدول");
            router.refresh();
          } catch (e) {
            setMsg(e instanceof Error ? e.message : "خطأ");
          }
        }}
      >
        {sure ? `أكّد فتحه ${h} ساعة` : "🗓️ افتحه مرة ثانية"}
      </button>
      {msg && <span className="text-[11px] text-jw-muted">{msg}</span>}
    </span>
  );
}
