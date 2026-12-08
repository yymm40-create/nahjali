"use client";

import { useState } from "react";

/** «🎁 عندك كود؟»: a trial code («ali14») opens one full free attempt in the film maker for this account. */
export default function FilmTrialCode() {
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<string[] | null>(null);
  const [error, setError] = useState("");

  async function send(e: React.FormEvent) {
    e.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/film/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ code }) });
      const j = (await r.json().catch(() => ({}))) as { lines?: string[]; error?: string };
      if (!r.ok) throw new Error(j.error || "ما قدرنا نفعّل الكود، جرّب مرة ثانية.");
      setLines(j.lines ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ما قدرنا نفعّل الكود، جرّب مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  if (lines) {
    return (
      <section className="card mx-auto max-w-xl space-y-2 p-5" aria-live="polite">
        {lines.map((l, i) => (
          <p key={i} className={i === 0 ? "text-lg font-extrabold" : "font-bold text-muted"}>{l}</p>
        ))}
      </section>
    );
  }

  return (
    <form onSubmit={send} className="card mx-auto flex max-w-xl flex-wrap items-center gap-2 p-4" aria-label="كود التجربة المجانية">
      <span className="text-lg font-extrabold">🎁 عندك كود؟</span>
      <input
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder="اكتب الكود هنا"
        dir="ltr"
        autoCapitalize="none"
        autoCorrect="off"
        className="input min-w-0 flex-1"
        maxLength={32}
      />
      <button type="submit" className="btn btn-primary" disabled={busy || !code.trim()}>{busy ? "لحظة…" : "فعّل"}</button>
      {error && <p className="w-full text-sm font-bold text-red-600">{error}</p>}
    </form>
  );
}
