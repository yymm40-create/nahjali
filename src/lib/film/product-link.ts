// «🔗 رابط المنتج» (the ad path, «🎬 استوديو الإعلانات» — a marketing studio's «product link»): the person gives the
// link of his product's page; the page is read once (its name, brand, price, description and pictures, from its JSON-LD
// and its meta tags) and up to 4 of its pictures become his own uploads, given as the brand's product pictures. Only
// public addresses are fetched (lib/mcp/fetch-file checks every hop). Nothing is charged. Server only.

import { UserError } from "@/lib/api";
import { downloadPublic } from "@/lib/mcp/fetch-file";
import { deleteUpload, uploadFromBuffer, uploadViews } from "@/lib/jawad/server/uploads";

/** What a product page says about its product (the facts سجاد is given; empty where the page says nothing). */
export interface ProductPage {
  url: string;
  name: string;
  brand: string;
  description: string;
  price: string;
  images: string[];
}

/** Pictures taken from a page into the product's pictures. */
export const PRODUCT_LINK_PICTURES = 4;

const clip = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max) : "");

function decode(s: string): string {
  return s
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&#x([0-9a-f]+);/gi, (_, n) => String.fromCodePoint(parseInt(n, 16)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}

/** Every `<meta property|name="…" content="…">` of the page, keyed by its lower-case name (all values kept in order). */
function metas(html: string): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const tag of html.match(/<meta\b[^>]*>/gi) ?? []) {
    const key = /\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i.exec(tag)?.[1]?.toLowerCase();
    const content = /\bcontent\s*=\s*["']([^"']*)["']/i.exec(tag)?.[1];
    if (!key || content === undefined) continue;
    out.set(key, [...(out.get(key) ?? []), decode(content)]);
  }
  return out;
}

/** The first Product in the page's JSON-LD (directly, in a list, or in an @graph). */
function jsonLdProduct(html: string): Record<string, unknown> | null {
  const blocks = html.match(/<script[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi) ?? [];
  const isProduct = (o: Record<string, unknown>) => {
    const t = o["@type"];
    return t === "Product" || (Array.isArray(t) && t.includes("Product"));
  };
  const find = (v: unknown): Record<string, unknown> | null => {
    if (!v || typeof v !== "object") return null;
    if (Array.isArray(v)) {
      for (const x of v) {
        const hit = find(x);
        if (hit) return hit;
      }
      return null;
    }
    const o = v as Record<string, unknown>;
    if (isProduct(o)) return o;
    return find(o["@graph"]);
  };
  for (const block of blocks) {
    const body = block.replace(/^<script[^>]*>/i, "").replace(/<\/script>$/i, "");
    try {
      const hit = find(JSON.parse(body));
      if (hit) return hit;
    } catch {
      /* a broken block: the meta tags still say something */
    }
  }
  return null;
}

const absolute = (u: string, base: string) => {
  try {
    const url = new URL(decode(u.trim()), base);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : "";
  } catch {
    return "";
  }
};

/** A product page's facts, from its HTML (pure: JSON-LD first, then the Open Graph and product meta tags). */
export function parseProductPage(html: string, url: string): ProductPage {
  const m = metas(html);
  const meta = (...keys: string[]) => keys.map((k) => m.get(k)?.[0] ?? "").find(Boolean) ?? "";
  const ld = jsonLdProduct(html);
  const ldText = (v: unknown) => (typeof v === "string" ? decode(v) : "");
  const offers = ld?.offers;
  const offer = (Array.isArray(offers) ? offers[0] : offers) as Record<string, unknown> | undefined;
  const ldBrand = ld?.brand;
  const ldImages = ((): string[] => {
    const img = ld?.image;
    const list = Array.isArray(img) ? img : img ? [img] : [];
    return list.map((x) => (typeof x === "string" ? x : x && typeof x === "object" ? String((x as Record<string, unknown>).url ?? "") : "")).filter(Boolean);
  })();
  const amount = String(offer?.price ?? offer?.lowPrice ?? meta("product:price:amount", "og:price:amount") ?? "").trim();
  const currency = String(offer?.priceCurrency ?? meta("product:price:currency", "og:price:currency") ?? "").trim();
  const title = decode(/<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "");
  const images = [...ldImages, ...(m.get("og:image") ?? []), ...(m.get("og:image:secure_url") ?? []), ...(m.get("twitter:image") ?? [])]
    .map((u) => absolute(u, url))
    .filter(Boolean);
  return {
    url,
    name: clip(ldText(ld?.name) || meta("og:title", "twitter:title") || title, 200),
    brand: clip(ldBrand && typeof ldBrand === "object" ? ldText((ldBrand as Record<string, unknown>).name) : ldText(ldBrand), 120) || clip(meta("og:site_name"), 120),
    description: clip(ldText(ld?.description) || meta("og:description", "description", "twitter:description"), 1500),
    price: clip(amount && amount !== "undefined" ? `${amount}${currency && currency !== "undefined" ? ` ${currency}` : ""}` : "", 60),
    images: [...new Set(images)].slice(0, 8),
  };
}

/** A product page as the page sends it back to the gate (cleaned to the same limits; null when it is not one). */
export function readProductPage(value: unknown): ProductPage | null {
  if (!value || typeof value !== "object") return null;
  const v = value as Record<string, unknown>;
  const url = clip(v.url, 600);
  if (!/^https?:\/\//i.test(url)) return null;
  return {
    url,
    name: clip(v.name, 200),
    brand: clip(v.brand, 120),
    description: clip(v.description, 1500),
    price: clip(v.price, 60),
    images: (Array.isArray(v.images) ? v.images : []).map((u) => clip(u, 600)).filter((u) => /^https?:\/\//i.test(u)).slice(0, 8),
  };
}

/** The page's facts as lines for سجاد (they come from the page, not from the person's own words). */
export function productPageLines(page: ProductPage): string {
  return [
    `## صفحة المنتج (رابط أعطاه صاحب البراند: ${page.url}) — معلومات من الصفحة نفسها`,
    page.name ? `- اسم المنتج في الصفحة: ${page.name}` : "",
    page.brand ? `- البراند أو المتجر: ${page.brand}` : "",
    page.price ? `- السعر في الصفحة: ${page.price}` : "",
    page.description ? `- وصف الصفحة: ${page.description}` : "",
  ].filter(Boolean).join("\n");
}

/** Reads the product's page and keeps up to 4 of its pictures as the person's own uploads (the product's pictures). */
export async function readProductLink(userId: string, raw: unknown): Promise<{ page: ProductPage; pictures: { fileId: string; url: string; name: string }[] }> {
  const url = clip(raw, 600);
  if (!/^https?:\/\//i.test(url)) throw new UserError("حط رابط صفحة المنتج كامل (يبدأ بـ https).", 400);
  const got = await downloadPublic(url, AbortSignal.timeout(25_000));
  const html = new TextDecoder("utf-8", { fatal: false }).decode(got.bytes.slice(0, 3_000_000));
  if (!/<html|<head|<meta/i.test(html)) throw new UserError("الرابط ما هو صفحة منتج. حط رابط صفحة المنتج نفسها.", 400);
  const page = parseProductPage(html, url);
  if (!page.name && !page.images.length) throw new UserError("ما لقينا معلومات المنتج في هالصفحة. ارفع صوره بنفسك.", 400);
  const pictures: { fileId: string; url: string; name: string }[] = [];
  for (const [i, src] of page.images.entries()) {
    if (pictures.length >= PRODUCT_LINK_PICTURES) break;
    try {
      const file = await downloadPublic(src, AbortSignal.timeout(20_000));
      const row = await uploadFromBuffer(userId, file.bytes, `${page.name || "product"}-${i + 1}`.slice(0, 100));
      if (row.kind !== "image") {
        await deleteUpload(userId, row.id).catch(() => {});
        continue;
      }
      const [view] = await uploadViews([row]);
      pictures.push({ fileId: row.id, url: view?.url ?? "", name: `${page.name || "المنتج"} ${pictures.length + 1}` });
    } catch {
      /* a picture that will not come: the others still do */
    }
  }
  return { page, pictures };
}
