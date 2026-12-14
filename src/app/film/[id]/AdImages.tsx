"use client";

// «🖼️ صور إعلانية» on an ad (config/film-ad.ts AD_IMAGE_TYPES): still ads in one click — pick the kinds and the size, and
// each is drawn by GPT Image with the brand's own product and logo as references, with the plan's words on it (or none).

import { useEffect, useState } from "react";
import { api, postJson } from "@/lib/fetch";
import { AD_IMAGE_RATIOS, AD_IMAGE_TYPES, AD_IMAGES_AT_ONCE, adImageType, type AdImageRatio, type AdImageType } from "@config/film-ad";

interface Shot {
  id: string;
  status: string;
  type: string;
  ratio: string;
  url: string;
  error: string;
}

const chip = (on: boolean) => `rounded-full border px-3 py-1 text-xs font-bold ${on ? "border-[var(--film-blue)] bg-[var(--film-blue)] text-white" : "border-black/15 bg-white"}`;

export default function AdImages({ projectId }: { projectId: string }) {
  const [types, setTypes] = useState<AdImageType[]>(["hero", "offer", "features"]);
  const [ratio, setRatio] = useState<AdImageRatio>("4:5");
  const [text, setText] = useState(true);
  const [shots, setShots] = useState<Shot[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const drawing = shots.some((s) => s.status === "generating");

  useEffect(() => {
    let live = true;
    const load = () => api<{ images: Shot[] }>(`/api/film/projects/${projectId}/ad/images`).then((r) => live && setShots(r.images)).catch(() => {});
    void load();
    const t = drawing ? setInterval(load, 8000) : null;
    return () => {
      live = false;
      if (t) clearInterval(t);
    };
  }, [projectId, drawing]);

  const toggle = (id: AdImageType) => setTypes((now) => (now.includes(id) ? now.filter((t) => t !== id) : [...now, id].slice(0, AD_IMAGES_AT_ONCE)));

  async function start() {
    setBusy(true);
    setError("");
    try {
      await postJson(`/api/film/projects/${projectId}/ad/images`, { types, ratio, text });
      const r = await api<{ images: Shot[] }>(`/api/film/projects/${projectId}/ad/images`);
      setShots(r.images);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-2 rounded-2xl border border-line p-3">
      <b className="block text-sm">🖼️ صور إعلانية</b>
      <p className="text-xs leading-6 text-muted">إعلانات صور ثابتة بمنتجك نفسه (من «صور براندك»): اختر الأنواع والمقاس. كل صورة تنحسب لحالها.</p>
      <div className="flex flex-wrap gap-1.5">
        {AD_IMAGE_TYPES.map((t) => (
          <button key={t.id} type="button" className={chip(types.includes(t.id))} aria-pressed={types.includes(t.id)} disabled={busy || (!types.includes(t.id) && types.length >= AD_IMAGES_AT_ONCE)} onClick={() => toggle(t.id)}>
            {t.icon} {t.ar}
          </button>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-1.5">
        {AD_IMAGE_RATIOS.map((r) => (
          <button key={r.id} type="button" className={chip(ratio === r.id)} aria-pressed={ratio === r.id} disabled={busy} onClick={() => setRatio(r.id)}>
            {r.ar}
          </button>
        ))}
        <label className="ms-auto flex items-center gap-1 text-xs font-bold">
          <input type="checkbox" checked={text} disabled={busy} onChange={(e) => setText(e.target.checked)} />
          اكتب العنوان والسعر على الصورة
        </label>
      </div>
      <button type="button" className="btn btn-primary w-full min-h-10 text-sm" disabled={busy || !types.length} onClick={() => void start()}>
        {busy ? "نبدأ…" : `ارسم ${types.length} ${types.length === 1 ? "صورة" : "صور"}`}
      </button>
      {error && <p className="error-box">{error}</p>}
      {shots.length > 0 && (
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          {shots.map((s) => {
            const t = adImageType(s.type);
            return (
              <figure key={s.id} className="space-y-1 rounded-xl bg-[var(--film-soft)] p-1.5 text-[11px] font-bold">
                {s.url ? (
                  <a href={s.url} target="_blank" rel="noreferrer" download>
                    {/* eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL */}
                    <img src={s.url} alt={t?.ar ?? s.type} className="w-full rounded-lg object-cover" />
                  </a>
                ) : (
                  <div className="grid aspect-[4/5] place-items-center rounded-lg bg-white/70 text-center">{s.status === "failed" ? `ما انرسمت: ${s.error || "جرّب مرة ثانية"}` : "ترسم الحين…"}</div>
                )}
                <figcaption>{t ? `${t.icon} ${t.ar}` : s.type} · {s.ratio}</figcaption>
              </figure>
            );
          })}
        </div>
      )}
    </div>
  );
}
