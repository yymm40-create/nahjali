"use client";

// «🎬 استوديو الإعلانات» on the new ad: two quick ways to give the brand — «🔗 رابط المنتج» (the product's page is read:
// its name, price, description and up to 4 pictures, which become the product's pictures) and «🎨 من هويتي» (the person's
// saved brand kit: its logo becomes the logo picture, its colours and voice go to سجاد).

import { useState } from "react";
import { api, postJson } from "@/lib/fetch";
import { AD_BRAND_ROLES } from "@config/film-ad";
import type { BrandPick } from "./BrandPictures";
import type { ProductPage } from "@/lib/film/product-link";

interface Kit {
  colors: string[];
  voice: string;
  logo: { id: string; url: string } | null;
}

export default function AdBrandSources({ brand, onBrand, page, onPage, useKit, onUseKit, disabled }: { brand: BrandPick[]; onBrand: (v: BrandPick[]) => void; page: ProductPage | null; onPage: (p: ProductPage | null) => void; useKit: boolean; onUseKit: (v: boolean) => void; disabled?: boolean }) {
  const [url, setUrl] = useState("");
  const [busy, setBusy] = useState<"" | "link" | "kit">("");
  const [error, setError] = useState("");
  const [kit, setKit] = useState<Kit | null>(null);
  const productMax = AD_BRAND_ROLES.find((r) => r.id === "product")!.max;

  async function readLink() {
    setBusy("link");
    setError("");
    try {
      const r = await postJson<{ page: ProductPage; pictures: { fileId: string; url: string; name: string }[] }>("/api/film/product-link", { url: url.trim() });
      onPage(r.page);
      const room = productMax - brand.filter((b) => b.role === "product").length;
      const added = r.pictures.slice(0, Math.max(0, room)).map((p) => ({ fileId: p.fileId, role: "product" as const, name: p.name, url: p.url }));
      if (added.length) onBrand([...brand, ...added]);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  async function bringKit() {
    setBusy("kit");
    setError("");
    try {
      const r = await api<{ brand?: Kit }>("/api/jawad/taste");
      const k = r.brand ?? null;
      if (!k || (!k.logo && !k.colors.length && !k.voice)) throw new Error("ما عندك «هويتي» محفوظة. سوّها من «الاستوديو الإبداعي» ← هويتي، أو ارفع شعارك وألوانك هنا.");
      setKit(k);
      onUseKit(true);
      if (k.logo && !brand.some((b) => b.fileId === k.logo!.id) && brand.filter((b) => b.role === "logo").length < AD_BRAND_ROLES.find((x) => x.id === "logo")!.max) {
        onBrand([...brand, { fileId: k.logo.id, role: "logo", name: "شعار هويتي", url: k.logo.url }]);
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy("");
    }
  }

  return (
    <section className="card space-y-3 p-4">
      <div>
        <b className="block text-base">⚡ أسرع طريق لبراندك <span className="text-sm text-muted">(اختياري)</span></b>
        <p className="text-xs leading-6 text-muted">حط رابط صفحة منتجك ونسحب اسمه وسعره ووصفه وصوره، أو جيب «هويتي» المحفوظة (الشعار والألوان والنبرة).</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <input className="field min-w-0 flex-1 text-sm" dir="ltr" inputMode="url" placeholder="https://… رابط صفحة المنتج" value={url} disabled={disabled || Boolean(busy)} onChange={(e) => setUrl(e.target.value)} />
        <button type="button" className="btn btn-ghost min-h-10 px-3 text-sm" disabled={disabled || Boolean(busy) || !/^https?:\/\/\S+\.\S+/i.test(url.trim())} onClick={() => void readLink()}>
          {busy === "link" ? "نقرا الصفحة…" : "🔗 اسحب المنتج"}
        </button>
      </div>
      {page && (
        <div className="rounded-xl bg-[var(--film-soft)] p-3 text-xs font-bold leading-6">
          <p>📦 {page.name || "المنتج"}{page.price ? ` · ${page.price}` : ""}{page.brand ? ` · ${page.brand}` : ""}</p>
          {page.description && <p className="line-clamp-3 text-muted">{page.description}</p>}
          <button type="button" className="mt-1 text-[11px] underline" disabled={disabled} onClick={() => onPage(null)}>شيل معلومات الصفحة</button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className="btn btn-ghost min-h-10 px-3 text-sm" aria-pressed={useKit} disabled={disabled || Boolean(busy)} onClick={() => (useKit ? onUseKit(false) : void bringKit())}>
          {busy === "kit" ? "نجيب هويتك…" : useKit ? "✓ هويتي مضافة (اضغط تشيلها)" : "🎨 من هويتي"}
        </button>
        {useKit && kit && kit.colors.length > 0 && (
          <span className="flex gap-1" aria-label="ألوان البراند">
            {kit.colors.map((c) => <span key={c} className="size-6 rounded-full border border-black/10" style={{ background: c }} title={c} />)}
          </span>
        )}
      </div>
      {error && <p className="text-xs font-bold text-red-600">{error}</p>}
    </section>
  );
}
