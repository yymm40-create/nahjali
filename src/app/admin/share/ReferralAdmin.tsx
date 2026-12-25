"use client";

import { useEffect, useState } from "react";
import { api, postJson } from "@/lib/fetch";
import { REFERRAL, type ReferralSettings } from "@config/referral";

interface Row { by: string; name: string; email: string; joined: number; paid: number; earned: number }
interface Data { settings: ReferralSettings; total: number; rows: Row[] }

const URL = "/api/referral/admin";
const err = (e: unknown, d: string) => ({ t: e instanceof Error ? e.message : d, bad: true });

/** The owner's «ادعُ واربح»: on/off, the percent, the window, and who brought whom. */
export default function ReferralAdmin() {
  const [d, setD] = useState<Data | null>(null);
  const [percent, setPercent] = useState("");
  const [days, setDays] = useState("");
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);

  useEffect(() => {
    let on = true;
    api<Data>(URL)
      .then((r) => {
        if (!on) return;
        setD(r);
        setPercent(String(r.settings.percent));
        setDays(String(r.settings.windowDays));
      })
      .catch((e) => on && setMsg(err(e, "تعذّر التحميل.")));
    return () => {
      on = false;
    };
  }, []);

  const save = async (patch: Partial<Record<keyof ReferralSettings, unknown>>) => {
    setMsg(null);
    try {
      const { settings } = await postJson<{ settings: ReferralSettings }>(URL, patch);
      setD((x) => x && { ...x, settings });
      setMsg({ t: "انحفظ ✓" });
    } catch (e) {
      setMsg(err(e, "تعذّر الحفظ."));
    }
  };

  if (!d) return <p className="text-sm font-bold text-muted">{msg?.t ?? "جاري التحميل…"}</p>;
  const s = d.settings;
  return (
    <section className="card space-y-4 p-4">
      <h2 className="text-xl font-extrabold">🤝 {REFERRAL.name}</h2>
      <p className="text-sm font-bold text-muted">كل واحد له رابط في <a className="underline" href={REFERRAL.path}>صفحة الدعوة</a>. اللي يسجّل حساب جديد من الرابط ويدفع بالبطاقة، ينضاف لصاحب الرابط نسبة من المبلغ كرصيد (مو كاش)، ويوصلك خبرها في تيليجرام.</p>
      {msg && <p role="status" className={`text-sm font-bold ${msg.bad ? "text-red-600" : "text-teal"}`}>{msg.t}</p>}
      <div className="flex flex-wrap items-end gap-2">
        <button className={`rounded-full border px-4 py-2 text-sm font-bold ${s.on ? "border-teal bg-teal/15 text-teal" : "border-line text-muted"}`} aria-pressed={s.on} onClick={() => void save({ on: !s.on })}>
          {s.on ? "✓ شغّال" : "متوقف"}
        </button>
        <label className="space-y-1 text-xs font-bold text-muted">النسبة ٪ (٠ إلى {REFERRAL.maxPercent})
          <input className="field w-28" inputMode="numeric" value={percent} onChange={(e) => setPercent(e.target.value.replace(/\D/g, ""))} />
        </label>
        <label className="space-y-1 text-xs font-bold text-muted">المدة بعد التسجيل (يوم)
          <input className="field w-28" inputMode="numeric" value={days} onChange={(e) => setDays(e.target.value.replace(/\D/g, ""))} />
        </label>
        <button className="btn btn-primary" onClick={() => void save({ percent, windowDays: days })}>احفظ</button>
      </div>

      <h3 className="font-extrabold">أصحاب الروابط ({d.total})</h3>
      {d.rows.length ? (
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs text-muted">
                <th className="p-2 text-start">الشخص</th>
                <th className="p-2 text-start">سجّلوا</th>
                <th className="p-2 text-start">دفعوا</th>
                <th className="p-2 text-start">كسب (ريال)</th>
              </tr>
            </thead>
            <tbody>
              {d.rows.map((r) => (
                <tr key={r.by} className="border-t border-line">
                  <td className="p-2"><b>{r.name}</b><span className="block text-xs text-muted" dir="ltr">{r.email}</span></td>
                  <td className="p-2 tabular-nums">{r.joined}</td>
                  <td className="p-2 tabular-nums">{r.paid}</td>
                  <td className="p-2 tabular-nums">{r.earned / 100}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p className="text-sm text-muted">ما أحد سجّل برابط للحين.</p>
      )}
    </section>
  );
}
