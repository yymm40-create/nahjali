"use client";

// The owner's settings of the contest, on the judging page: its text, its time and its two conditions, then «افتح المسابقة».

import { useState } from "react";
import { useRouter } from "next/navigation";
import { postJson } from "@/lib/fetch";
import { fromRiyadhInput, toRiyadhInput, type ContestPhase, type ContestSettings } from "@config/contest";

const STATE: Record<ContestPhase, string> = {
  legacy: "مقفلة (ما انفتحت من قبل): الصفحة برابطها بس وبدون شروط",
  closed: "مقفلة: ما أحد يقدر يضيف",
  soon: "مفتوحة وتنتظر وقت البداية",
  running: "شغّالة الحين",
  ended: "انتهى وقتها",
};

export default function ContestAdmin({ settings, phase }: { settings: ContestSettings; phase: ContestPhase }) {
  const router = useRouter();
  const [f, setF] = useState({ title: settings.title, prize: settings.prize, startsAt: toRiyadhInput(settings.startsAt), endsAt: toRiyadhInput(settings.endsAt), needPay: settings.needPay, minSar: String(settings.minSar), needLink: settings.needLink });
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ t: string; bad?: boolean } | null>(null);
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }));

  const save = async (open: boolean) => {
    setBusy(true);
    setMsg(null);
    try {
      await postJson("/api/contest", { action: "settings", ...f, minSar: Number(f.minSar), startsAt: fromRiyadhInput(f.startsAt), endsAt: fromRiyadhInput(f.endsAt), open });
      setMsg({ t: "انحفظ ✓" });
      router.refresh();
    } catch (e) {
      setMsg({ t: e instanceof Error ? e.message : "تعذّر الحفظ.", bad: true });
    } finally {
      setBusy(false);
    }
  };

  const label = "block space-y-1 text-sm font-bold";
  return (
    <section className="space-y-3 rounded-2xl border border-jw-line p-3">
      <h2 className="m-0 text-xl font-bold">⚙️ إعدادات المسابقة</h2>
      <p className="m-0 text-sm text-jw-muted">الحالة: <b>{STATE[phase]}</b></p>
      <label className={label}>العنوان
        <input className="jw-input w-full" maxLength={80} value={f.title} onChange={(e) => set({ title: e.target.value })} />
      </label>
      <label className={label}>الجائزة (تكتبها أنت، وتطلع للناس مثل ما هي)
        <input className="jw-input w-full" maxLength={200} value={f.prize} onChange={(e) => set({ prize: e.target.value })} />
      </label>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className={label}>البداية (بتوقيت السعودية)
          <input type="datetime-local" className="jw-input w-full" value={f.startsAt} onChange={(e) => set({ startsAt: e.target.value })} />
        </label>
        <label className={label}>النهاية (بتوقيت السعودية)
          <input type="datetime-local" className="jw-input w-full" value={f.endsAt} onChange={(e) => set({ endsAt: e.target.value })} />
        </label>
      </div>
      <fieldset className="m-0 space-y-2 border-0 p-0">
        <legend className="p-0 text-sm font-bold">شروط المشاركة</legend>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={f.needPay} onChange={(e) => set({ needPay: e.target.checked })} />
          شحن خلال فترة المسابقة (دفعة وحدة بالبطاقة)
        </label>
        {f.needPay && (
          <label className={label}>أقل مبلغ بالريال
            <input className="jw-input w-28" inputMode="decimal" value={f.minSar} onChange={(e) => set({ minSar: e.target.value.replace(/[^\d.]/g, "") })} />
          </label>
        )}
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={f.needLink} onChange={(e) => set({ needLink: e.target.checked })} />
          رابط النشر (انستغرام، تيك توك، إكس، أو يوتيوب)
        </label>
      </fieldset>
      {msg && <p role="status" className={`m-0 text-sm font-bold ${msg.bad ? "text-jw-danger" : "text-jw-ok"}`}>{msg.t}</p>}
      <div className="flex flex-wrap gap-2">
        <button type="button" className="jw-btn !min-h-11" disabled={busy} onClick={() => void save(settings.open)}>احفظ</button>
        <button type="button" className={`jw-btn !min-h-11 ${settings.open ? "" : "jw-btn-primary"}`} disabled={busy} onClick={() => void save(!settings.open)}>
          {settings.open ? "🔒 اقفل المسابقة" : "🏆 احفظ وافتح المسابقة"}
        </button>
      </div>
    </section>
  );
}
