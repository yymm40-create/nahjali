"use client";

import { useState } from "react";
import { postJson } from "@/lib/fetch";
import { ANIME_GIFT, GIFT_FILM_MAX_USD, giftUntil, offerOpen, type GiftOffer } from "@config/anime-gift";

/** «🎁 هدية ستوديو الأنمي»: the owner opens the reel's offer when he posts it; it closes by itself after 24 hours. */
export default function AnimeGiftSwitch({ initial, taken: initialTaken }: { initial: GiftOffer | null; taken: number }) {
  const [offer, setOffer] = useState(initial);
  const [taken, setTaken] = useState(initialTaken);
  const [open, setOpen] = useState(() => offerOpen(initial));
  const [films, setFilms] = useState(String(ANIME_GIFT.films));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const n = Math.round(Number(films)) || 0;
  async function flip(on: boolean) {
    if (!window.confirm(on ? `تبدأ العرض الحين لمدة ${ANIME_GIFT.hours} ساعة، لين ${n} فيلم مجاني؟` : "توقف العرض الحين؟ اللي ما ولّد فيلمه ما يقدر يولده مجانًا بعدها.")) return;
    setBusy(true);
    setErr("");
    try {
      const r = await postJson<{ offer: GiftOffer | null; open: boolean; taken: number }>("/api/admin/anime-gift", { on, films: n });
      setOffer(r.offer);
      setOpen(r.open);
      setTaken(r.taken);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <section className={`card space-y-2 p-4 ${open ? "border-emerald-500/60" : ""}`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="space-y-1">
          <h2 className="text-xl font-extrabold">🎁 هدية ستوديو الأنمي</h2>
          <p className="text-sm font-bold text-muted">فيلم واحد مجاني لكل شخص: ٤ شخصيات، ١٥ ثانية، HappyWan بجودة 480p.</p>
          {open && offer ? (
            <p className="text-sm font-bold">✅ العرض شغال لين {giftUntil(offer.end)}. انأخذ {taken} من {offer.films} فيلم.</p>
          ) : (
            <p className="text-sm font-bold text-muted">🔒 مقفل. اضغط «ابدأ» وقت ما تنزّل الريل، ويقفل بروحه بعد ٢٤ ساعة.{offer ? ` آخر عرض انأخذ فيه ${taken} فيلم.` : ""}</p>
          )}
        </div>
        {open ? (
          <button type="button" className="btn btn-ghost min-h-11 px-5" disabled={busy} onClick={() => void flip(false)}>{busy ? "…" : "وقّف العرض"}</button>
        ) : (
          <div className="flex flex-wrap items-end gap-2">
            <label className="text-xs font-bold">عدد الأفلام المجانية
              <input type="number" min={1} max={ANIME_GIFT.maxFilms} value={films} onChange={(e) => setFilms(e.target.value)} className="block w-28 rounded-xl border border-black/10 p-2 text-sm font-bold" />
            </label>
            <button type="button" className="btn btn-primary min-h-11 px-5" disabled={busy || n < 1 || n > ANIME_GIFT.maxFilms} onClick={() => void flip(true)}>{busy ? "…" : "🎁 ابدأ ٢٤ ساعة"}</button>
          </div>
        )}
      </div>
      {!open && n > 0 && <p className="text-xs font-bold text-muted">أعلى تكلفة عليك لو انأخذت كلها واستهلك كل واحد حده كامل: {Math.ceil(n * GIFT_FILM_MAX_USD).toLocaleString("en")} دولار تقريبًا.</p>}
      {err && <p className="text-sm font-bold text-red-500">{err}</p>}
    </section>
  );
}
