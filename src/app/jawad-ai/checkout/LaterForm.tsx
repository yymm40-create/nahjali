"use client";

import { useRef, useState } from "react";

type Way = "tabby" | "tamara";
const WAY: Record<Way, { title: string; mark: string; line: (a: number) => string }> = {
  // Tabby's own words for its name and line; in Saudi Arabia the monthly part carries its 1.5% service fee
  tabby: { title: "ادفع لاحقًا مع تابي", mark: "tabby", line: (a) => `4 دفعات بقيمة ${((a * 1.015) / 4 / 100).toFixed(2)} شهريًا أو حتى 12 شهرًا` },
  tamara: { title: "قسّمها مع تمارا", mark: "tamara", line: () => "قسّم مشترياتك على دفعات، وتختار خطتك في صفحة تمارا" },
};

/** «أو قسّمها»: تابي and تمارا under the card form. The buyer's details go to the one they pick, then its own page opens. */
export default function LaterForm(p: { ticket: string; amount: number; ways: Way[]; name: string; phone: string; email: string; note: string }) {
  const [way, setWay] = useState<Way | null>(null);
  const [f, setF] = useState({ name: p.name, phone: p.phone, email: p.email });
  const [no, setNo] = useState<Partial<Record<Way, string>>>({});
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const asked = useRef("");

  const send = async (w: Way, check: boolean) => {
    const res = await fetch("/api/checkout/bnpl", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ t: p.ticket, provider: w, ...f, check }) });
    return { ok: res.ok, body: (await res.json().catch(() => ({}))) as { url?: string; ok?: boolean; message?: string; error?: string } };
  };

  // may this buyer use it? asked quietly once the number and the email are there; a failed question never blocks the way
  const ask = (w: Way) => {
    const key = `${w}|${f.phone}|${f.email}`;
    if (f.phone.replace(/\D/g, "").length < 9 || !f.email.includes("@") || asked.current === key) return;
    asked.current = key;
    void send(w, true)
      .then((r) => asked.current === key && setNo((n) => ({ ...n, [w]: r.ok && r.body.ok === false ? r.body.message : undefined })))
      .catch(() => {});
  };

  const pay = async () => {
    if (!way || busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await send(way, false);
      if (r.ok && r.body.url) {
        location.href = r.body.url;
        return;
      }
      setErr(r.body.error ?? "ما ضبطت؛ جرّب مرة ثانية.");
    } catch {
      setErr("انقطع الاتصال؛ جرّب مرة ثانية.");
    }
    setBusy(false);
  };

  const field = (k: keyof typeof f, label: string, props: React.InputHTMLAttributes<HTMLInputElement>) => (
    <label className="co-field">
      <span>{label}</span>
      <input
        className="pl-note"
        value={f[k]}
        onChange={(e) => {
          setF({ ...f, [k]: e.target.value });
          setNo({});
        }}
        onBlur={() => way && ask(way)}
        {...props}
      />
    </label>
  );

  return (
    <section className="co-later" aria-label="الدفع بالتقسيط">
      <p className="pl-lab">أو قسّمها على دفعات</p>
      {p.note && <p className="pl-err" role="status">{p.note}</p>}
      {p.ways.map((w) => (
        <button
          key={w}
          type="button"
          className={`co-way ${way === w ? "on" : ""}`}
          aria-pressed={way === w}
          onClick={() => {
            setWay(w);
            setErr("");
            ask(w);
          }}
        >
          <span className={`co-mark ${w}`} dir="ltr">{WAY[w].mark}</span>
          <span className="co-way-t">
            <b>{WAY[w].title}</b>
            <small>{WAY[w].line(p.amount)}</small>
          </span>
        </button>
      ))}
      {way && (
        <>
          {field("name", "الاسم الأول والعائلة", { autoComplete: "name", maxLength: 80 })}
          {field("phone", "رقم الجوال السعودي", { type: "tel", inputMode: "tel", autoComplete: "tel", dir: "ltr", placeholder: "05xxxxxxxx", maxLength: 20 })}
          {field("email", "البريد الإلكتروني", { type: "email", autoComplete: "email", dir: "ltr", maxLength: 128 })}
          {(err || no[way]) && <p className="pl-err" role="alert">{err || no[way]}</p>}
          <button type="button" className="ld-cta pl-go" disabled={busy || !!no[way]} onClick={() => void pay()}>
            {busy ? "لحظة، نفتح الصفحة…" : `كمّل مع ${way === "tabby" ? "تابي" : "تمارا"}`}
          </button>
          <p className="ld-note pl-safe">نرسل لهم اسمك ورقمك وبريدك وتفاصيل الطلب عشان يدرسون طلبك، والدفع يكمل في صفحتهم.</p>
        </>
      )}
    </section>
  );
}
