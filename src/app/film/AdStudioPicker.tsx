"use client";

// «استوديو الإعلانات» on the new ad (config/film-ad.ts): what kind of ad it is and the product's camera moves — both
// optional. سجاد keeps what was picked as it is and picks the rest from the person's idea.

import { AD_FORMATS, AD_MOTIONS, type AdFormat, type AdMotion } from "@config/film-ad";

const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${on ? "border-[var(--film-blue)] bg-[var(--film-blue)] text-white" : "border-black/15 bg-white"}`;

export default function AdStudioPicker({ format, motions, onFormat, onMotions, disabled }: { format: AdFormat; motions: AdMotion[]; onFormat: (f: AdFormat) => void; onMotions: (m: AdMotion[]) => void; disabled?: boolean }) {
  const toggle = (id: AdMotion) => onMotions(motions.includes(id) ? motions.filter((m) => m !== id) : [...motions, id].slice(0, 6));
  return (
    <section className="card space-y-3 p-4">
      <div>
        <b className="block text-base">🎬 نوع الإعلان</b>
        <p className="text-xs leading-6 text-muted">اختر شكل إعلانك، أو خل سجاد يختار من فكرتك. كل نوع له قواعده: مين يظهر، الكلام، الكاميرا، وكيف يبدأ وينتهي.</p>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {AD_FORMATS.map((f) => (
          <button key={f.id} type="button" className={`kind-card${format === f.id ? " on" : ""}`} aria-pressed={format === f.id} disabled={disabled} onClick={() => onFormat(f.id)}>
            <span className="kind-icon" aria-hidden>{f.icon}</span>
            <b>{f.ar}</b>
            <small>{f.hint}</small>
          </button>
        ))}
      </div>
      <details className="rounded-2xl border border-line p-3" open={format === "hypermotion" || format === "inside" || motions.length > 0}>
        <summary className="cursor-pointer text-sm font-black">🎥 حركات المنتج <span className="text-xs text-muted">(اختياري — {motions.length}/6)</span></summary>
        <p className="mt-1 text-xs leading-6 text-muted">حركات كاميرا جاهزة للمنتج يكتبها المخرج في لقطاتها. ما تختار شي في الهايبر موشن؟ سجاد يختار الأنسب.</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {AD_MOTIONS.map((m) => (
            <button key={m.id} type="button" className={chip(motions.includes(m.id))} aria-pressed={motions.includes(m.id)} disabled={disabled || (!motions.includes(m.id) && motions.length >= 6)} onClick={() => toggle(m.id)}>
              {m.ar}
            </button>
          ))}
        </div>
      </details>
    </section>
  );
}
