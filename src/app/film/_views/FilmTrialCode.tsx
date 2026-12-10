"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";

/**
 * «🎁 عندك كود؟»: a trial code («ali14») opens one full free attempt in the film maker for this account. A code in the
 * page's link (?code=ali14, the course's link) is entered by itself, once.
 */
export default function FilmTrialCode({ initialCode = "", startHref }: { initialCode?: string; startHref: string }) {
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<string[] | null>(null);
  const [error, setError] = useState("");
  // the name and WhatsApp number, asked before the code opens when the account has none
  const [askContact, setAskContact] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    if (!code.trim() || busy) return;
    setBusy(true);
    setError("");
    try {
      const r = await fetch("/api/film/code", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(askContact ? { code, name, phone } : { code }) });
      const j = (await r.json().catch(() => ({}))) as { lines?: string[]; error?: string; needContact?: boolean; name?: string; phone?: string };
      if (j.needContact) {
        setAskContact(true);
        if (!name) setName(j.name ?? "");
        if (!phone) setPhone((j.phone ?? "").startsWith("+966") ? `0${(j.phone ?? "").slice(4)}` : (j.phone ?? ""));
        return;
      }
      if (!r.ok) throw new Error(j.error || "ما قدرنا نفعّل الكود، جرّب مرة ثانية.");
      setLines(j.lines ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "ما قدرنا نفعّل الكود، جرّب مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  // the code from the link: entered once, as soon as the page opens
  const auto = useRef(false);
  useEffect(() => {
    if (auto.current || !initialCode.trim()) return;
    auto.current = true;
    void send();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (lines) {
    return (
      <section className="card mx-auto max-w-xl space-y-2 p-5" aria-live="polite">
        {lines.map((l, i) => (
          <p key={i} className={i === 0 ? "text-lg font-extrabold" : "font-bold text-muted"}>{l}</p>
        ))}
        <Link href={startHref} className="btn btn-primary">ابدأ فيلمك الحين ←</Link>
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
      {askContact && (
        <div className="w-full space-y-2">
          <p className="text-sm font-bold">قبل ما نفعّل الكود: اكتب اسمك ورقم جوالك (واتساب)، عشان نوصل لك لو احتجت مساعدة في فيلمك.</p>
          <input value={name} onChange={(e) => setName(e.target.value)} placeholder="الاسم الكامل" autoComplete="name" maxLength={80} className="input w-full" required />
          <input value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="05xxxxxxxx" dir="ltr" inputMode="tel" autoComplete="tel" maxLength={20} className="input w-full" required />
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy || !code.trim() || (askContact && (name.trim().length < 2 || phone.trim().length < 8))}>{busy ? "لحظة…" : "فعّل"}</button>
      {error && <p className="w-full text-sm font-bold text-red-600">{error}</p>}
    </form>
  );
}
