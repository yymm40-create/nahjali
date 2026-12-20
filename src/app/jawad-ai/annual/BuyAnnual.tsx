"use client";

// «الخطة السنوية»: the one button — signed in, it opens our checkout page for the plan; signed out, the sign-in first.

import { useState } from "react";

export default function BuyAnnual({ login, label }: { login: string | null; label: string }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  async function buy() {
    if (login) return window.location.assign(login);
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/jawad/annual", { method: "POST" });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error || "ما قدرنا نفتح صفحة الدفع، جرّب مرة ثانية.");
      window.location.assign(j.url);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "صار خطأ، جرّب مرة ثانية.");
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2">
      <button type="button" className="w-full rounded-full bg-[var(--u-accent)] px-6 py-3 text-base font-extrabold text-white disabled:opacity-60" disabled={busy} onClick={buy}>
        {busy ? "لحظة…" : label}
      </button>
      {err && <p className="ul-err">{err}</p>}
    </div>
  );
}
