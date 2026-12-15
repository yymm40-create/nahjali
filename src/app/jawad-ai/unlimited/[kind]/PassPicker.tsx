"use client";

// «لامحدود»: the generators of one kind as cards (the best one marked); a tap opens a sheet with the quality (video), the length
// (12 hours, a day, 3 days, a week), the price against what the same use costs normally, the short terms with the limit of every
// 12 hours, and the buy button (our checkout page).

import Riyal from "@/components/Riyal";
import { useEffect, useState } from "react";

export interface PickerOption {
  key: string;
  quality: string | null;
  price24: number;
  /** the price of each length it is sold for (hours → riyals) */
  prices: Record<number, number>;
  /** what one generation (a 15-second video, one picture) usually costs, in halalas */
  usual: number | null;
  running: boolean;
  /** the longest video the pass covers (seconds) */
  maxSec?: number;
}
export interface PickerGroup {
  name: string;
  line: string;
  best: boolean;
  kind: "video" | "image";
  options: PickerOption[];
}

/** the lengths on sale: 12 hours, a day, 3 days, a week */
export interface PickerLength {
  hours: number;
  label: string;
  /** one 12-hour cycle: its fast balance and its whole limit (seconds or pictures) */
  fast: number;
  limit: number;
}
const price = (o: PickerOption, hours: number) => o.prices[hours] ?? null;
const ar = (n: number) => Math.round(n).toLocaleString("ar-SA");

export default function PassPicker({ groups, login, open, lengths, maxVideoSec }: { groups: PickerGroup[]; login: string | null; open: boolean; lengths: Record<"video" | "image", PickerLength[]>; maxVideoSec: number }) {
  const [sel, setSel] = useState<PickerGroup | null>(null);
  return (
    <>
      <ul className="ul-cards">
        {groups.map((g) => {
          const from = Math.min(...g.options.map((o) => o.price24));
          return (
            <li key={g.name}>
              <button type="button" className={`ul-card${g.best ? " ul-card-best" : ""}`} onClick={() => setSel(g)}>
                {g.best && <span className="ul-best">⭐ الأفضل</span>}
                <b dir="ltr" className="ul-card-n">{g.name}</b>
                <span className="ul-card-l">{g.line}</span>
                <span className="ul-card-p">
                  يوم كامل من <Riyal halalas={from * 100} size={18} className="ul-card-pn" />
                </span>
                {g.options.some((o) => o.running) && <span className="ul-card-on">✓ شغّال عندك</span>}
                <span className="ul-card-go">اختر ←</span>
              </button>
            </li>
          );
        })}
      </ul>
      {sel && <Sheet g={sel} login={login} open={open} lengths={lengths[sel.kind]} maxVideoSec={maxVideoSec} onClose={() => setSel(null)} />}
    </>
  );
}

function Sheet({ g, login, open, lengths, maxVideoSec, onClose }: { g: PickerGroup; login: string | null; open: boolean; lengths: PickerLength[]; maxVideoSec: number; onClose: () => void }) {
  const first = g.options.find((o) => !o.running) ?? g.options[0];
  const secOf = (o: PickerOption) => o.maxSec ?? maxVideoSec;
  const [quality, setQuality] = useState(first.quality);
  const [wantSec, setWantSec] = useState(secOf(first));
  const [hours, setHours] = useState<number>(24);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    document.documentElement.style.overflow = "hidden";
    return () => {
      window.removeEventListener("keydown", onKey);
      document.documentElement.style.overflow = "";
    };
  }, [onClose]);

  const video = g.kind === "video";
  // the qualities, and for one the longest video the person picks (15 seconds, and 30 or 45 where the generator makes more):
  // each is its own pass, with a limit and a price in proportion
  const qualities = [...new Set(g.options.map((o) => o.quality))];
  const secs = [...new Set(g.options.filter((o) => o.quality === quality).map(secOf))].sort((a, b) => a - b);
  const maxSec = secs.includes(wantSec) ? wantSec : secs[0];
  const opt = g.options.find((o) => o.quality === quality && secOf(o) === maxSec) ?? first;
  const scale = maxSec / maxVideoSec;
  // the lengths this quality is sold for (a quality not sold for the picked length falls back to a day)
  const mine = lengths.filter((l) => price(opt, l.hours) != null);
  const len = mine.find((l) => l.hours === hours) ?? mine.find((l) => l.hours === 24) ?? mine[0];
  const p = price(opt, len.hours) ?? opt.price24;
  // this pass's limit and fast balance: the 15-second pass's, in proportion to its longest video
  const fast = Math.round(len.fast * scale);
  const limitAll = Math.round(len.limit * scale);
  // the fast balance of the whole pass: one per 12-hour cycle
  const fastAll = fast * (len.hours / 12);
  const perUnit = opt.usual == null ? null : video ? opt.usual / maxSec : opt.usual;
  const fastWorth = perUnit == null ? null : (perUnit * fastAll) / 100;
  const breakEven = opt.usual == null ? null : Math.max(1, Math.ceil((p * 100) / opt.usual));
  const unit = video ? "فيديو" : "صورة";

  async function buy() {
    if (login) return window.location.assign(login);
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      const r = await fetch("/api/jawad/unlimited", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ pass: opt.key, hours: len.hours }) });
      const j = (await r.json().catch(() => ({}))) as { url?: string; error?: string };
      if (!r.ok || !j.url) throw new Error(j.error || "ما قدرنا نفتح صفحة الدفع، جرّب مرة ثانية.");
      window.location.assign(j.url);
    } catch (x) {
      setErr(x instanceof Error ? x.message : "صار خطأ، جرّب مرة ثانية.");
      setBusy(false);
    }
  }

  return (
    <div className="ul-sheet-wrap" role="dialog" aria-modal="true" aria-label={`لامحدود ${g.name}`} onClick={onClose}>
      <div className="ul-sheet" onClick={(e) => e.stopPropagation()}>
        <button type="button" className="ul-x" aria-label="إغلاق" onClick={onClose}>✕</button>
        <span className="ul-sheet-k" dir="ltr">⚡ UNLIMITED</span>
        <h3 dir="ltr" className="ul-sheet-n">{g.name}</h3>

        {qualities.length > 1 && (
          <div className="ul-seg" role="radiogroup" aria-label="الدقة">
            {qualities.map((q) => (
              <button key={q ?? "q"} type="button" role="radio" aria-checked={q === quality} className={q === quality ? "on" : ""} onClick={() => setQuality(q)} dir="ltr">
                {q}
              </button>
            ))}
          </div>
        )}
        {video && secs.length > 1 && (
          <div className="ul-seg" role="radiogroup" aria-label="أقصى مدة للفيديو">
            {secs.map((n) => (
              <button key={n} type="button" role="radio" aria-checked={n === maxSec} className={n === maxSec ? "on" : ""} onClick={() => setWantSec(n)}>
                فيديو لين {ar(n)} ثانية
              </button>
            ))}
          </div>
        )}
        <div className="ul-seg ul-seg-wrap" role="radiogroup" aria-label="المدة">
          {mine.map((l) => (
            <button key={l.hours} type="button" role="radio" aria-checked={l.hours === len.hours} className={l.hours === len.hours ? "on" : ""} onClick={() => setHours(l.hours)}>
              {l.label}
            </button>
          ))}
        </div>

        <div className="ul-price">
          {fastWorth != null && fastWorth > p && (
            <span className="ul-was">
              قيمة السريع وحده <s><Riyal halalas={Math.round(fastWorth * 100)} size={14} /></s>
            </span>
          )}
          <span className="ul-now">
            <Riyal halalas={p * 100} size={40} className="ul-now-n" />
          </span>
          <span className="ul-per">لامحدود {len.label}{opt.quality ? ` · ${opt.quality}` : ""}{len.hours > 24 ? ` · ${ar(p / (len.hours / 24))} باليوم` : ""}</span>
        </div>
        {breakEven != null && (
          <p className="ul-hook">
            ال{unit} الواحد{video ? ` (${ar(maxVideoSec)} ثانية)` : "ة"} عادةً بـ <Riyal halalas={opt.usual!} size={14} className="ul-hook-n" />.
            <br />
            من {video ? "الفيديو" : "الصورة"} رقم <b>{ar(breakEven)}</b> وطالع، كل شي عليك ببلاش.
          </p>
        )}

        <ul className="ul-terms" aria-label="الشروط باختصار">
          <li>لمولّد واحد{opt.quality ? ` بدقة ${opt.quality}` : ""}، من لحظة الدفع لمدة {len.label}.</li>
          <li>
            كل ١٢ ساعة لك لين <b>{video ? `${ar(limitAll)} ثانية فيديو` : `${ar(limitAll)} صورة`}</b>: أول {video ? `${ar(fast)} ثانية` : `${ar(fast)} صورة`} <b>سريعة</b>
            {limitAll > fast ? <>، والباقي <b>بطيء</b> وحدة ورا وحدة</> : ""}. وبعدها يتجدد كل شي من أوله.
          </li>
          {video && <li>كل فيديو لين {ar(maxSec)} ثانية، والأطول ينحسب من رصيدك عادي.</li>}
          {g.name.includes("وجه واقعي") && <li>يحتاج صورة وجهك مرجع.</li>}
          <li>التوليد اللي يفشل ما ينحسب. للاستخدام الشخصي.</li>
          <li>دفعة وحدة بدون تجديد، وما فيه استرداد بعد الشراء.</li>
        </ul>

        {opt.running ? (
          <p className="ul-ok ul-ok-s">✓ هذا شغّال عندك الحين.</p>
        ) : open ? (
          <button type="button" className="ul-btn" onClick={buy} disabled={busy}>
            {busy ? "لحظة…" : <>{login ? "سجّل دخول واشترك بـ" : "⚡ اشترك الحين بـ"} <Riyal halalas={p * 100} size={18} /></>}
          </button>
        ) : (
          <p className="ul-over">العرض مقفل الحين.</p>
        )}
        <p className="ul-pay">مدى · فيزا · ماستركارد · Apple Pay</p>
        {err && <p className="ul-err ul-err-s">{err}</p>}
      </div>
    </div>
  );
}
